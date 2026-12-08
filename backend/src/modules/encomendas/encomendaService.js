const repository = require('./encomendaRepository');
const { getIO } = require('../../socket');
const {
  STATUS_ENCOMENDA,
  erroValidacao,
  idPositivo,
  validarCriacao,
  validarFiltros,
  validarRetirada
} = require('./encomendaValidacao');

function exigirPerfil(usuario, perfis) {
  if (!usuario || !perfis.includes(usuario.perfil)) {
    throw erroValidacao('Acesso negado para esta opera\u00e7\u00e3o.', 403);
  }
}

function idCondominioDoToken(usuario) {
  const id = Number(usuario?.id_condominio);
  if (!Number.isInteger(id) || id <= 0) {
    throw erroValidacao('O usu\u00e1rio n\u00e3o est\u00e1 associado a um condom\u00ednio.', 403);
  }
  return id;
}

async function escoposSindico(usuarioId) {
  const associacoes = await repository.listarGerenciamentosSindico(Number(usuarioId));
  const porCondominio = new Map();

  for (const associacao of associacoes) {
    const id_condominio = Number(associacao.condominio_id);
    if (!Number.isInteger(id_condominio) || id_condominio <= 0) continue;
    const atual = porCondominio.get(id_condominio) || { id_condominio, todosBlocos: false, blocoIds: [] };
    if (associacao.bloco_id == null) {
      atual.todosBlocos = true;
      atual.blocoIds = [];
    } else if (!atual.todosBlocos) {
      const blocoId = Number(associacao.bloco_id);
      if (Number.isInteger(blocoId) && blocoId > 0 && !atual.blocoIds.includes(blocoId)) atual.blocoIds.push(blocoId);
    }
    porCondominio.set(id_condominio, atual);
  }

  const escopos = [...porCondominio.values()].filter((item) => item.todosBlocos || item.blocoIds.length > 0);
  if (!escopos.length) {
    throw erroValidacao('O s\u00edndico n\u00e3o possui condom\u00ednios autorizados para gerenciar encomendas.', 403);
  }
  return escopos;
}

function exigirEscopoCondominio(escopos, idCondominio) {
  const escopo = escopos.find((item) => item.id_condominio === Number(idCondominio));
  if (!escopo) throw erroValidacao('Acesso negado a este condom\u00ednio.', 403);
  return escopo;
}

function moradorDentroDoEscopo(escopo, idBloco) {
  return escopo.todosBlocos || (idBloco != null && escopo.blocoIds.includes(Number(idBloco)));
}

function escopoLeitura(usuario, filtros) {
  if (usuario.perfil === 'MORADOR') {
    return { ...filtros, id_condominio: idCondominioDoToken(usuario), id_morador: usuario.id };
  }
  if (usuario.perfil === 'ADMIN') {
    return { ...filtros, ...(filtros.id_condominio ? { id_condominio: Number(filtros.id_condominio) } : {}) };
  }
  throw erroValidacao('Acesso negado para esta opera\u00e7\u00e3o.', 403);
}

const encomendaService = {
  async listar(usuario, query = {}) {
    const filtros = validarFiltros(query);
    let escopo;
    if (usuario?.perfil === 'SINDICO') {
      const escopos = await escoposSindico(usuario.id);
      const escoposPermitidos = filtros.id_condominio == null
        ? escopos
        : [exigirEscopoCondominio(escopos, filtros.id_condominio)];
      escopo = { ...filtros, gestorId: Number(usuario.id), escoposCondominio: escoposPermitidos };
    } else {
      escopo = escopoLeitura(usuario, filtros);
    }

    const [encomendas, resumo] = await Promise.all([
      repository.listar(escopo),
      repository.resumir(escopo)
    ]);
    return { encomendas, resumo };
  },

  async listarMoradores(usuario, query = {}) {
    exigirPerfil(usuario, ['SINDICO', 'ADMIN']);
    const idCondominio = Number(query.idCondominio);
    if (!Number.isInteger(idCondominio) || idCondominio <= 0) {
      throw erroValidacao('Informe um condom\u00ednio v\u00e1lido.', 400);
    }
    const nome = query.nome ? validarFiltros({ morador: query.nome }).morador : '';

    if (usuario.perfil === 'SINDICO') {
      const escopo = exigirEscopoCondominio(await escoposSindico(usuario.id), idCondominio);
      return repository.listarMoradoresGerenciados(idCondominio, nome, Number(usuario.id), escopo);
    }
    return repository.listarMoradores(idCondominio, nome);
  },

  async buscarPorId(usuario, id) {
    exigirPerfil(usuario, ['MORADOR', 'SINDICO', 'ADMIN']);
    const idEncomenda = idPositivo(id, 'Encomenda');
    let encomenda;
    if (usuario.perfil === 'MORADOR') {
      encomenda = await repository.buscarPorIdMorador(idEncomenda, Number(usuario.id), idCondominioDoToken(usuario));
    } else if (usuario.perfil === 'SINDICO') {
      await escoposSindico(usuario.id);
      encomenda = await repository.buscarPorIdSindico(idEncomenda, Number(usuario.id));
    } else {
      encomenda = await repository.buscarPorId(idEncomenda);
    }
    if (!encomenda) throw erroValidacao('Encomenda n\u00e3o encontrada.', 404);
    return encomenda;
  },

  async criar(usuario, dados = {}) {
    exigirPerfil(usuario, ['SINDICO', 'ADMIN']);
    const validos = validarCriacao(dados);
    const escopo = usuario.perfil === 'SINDICO'
      ? exigirEscopoCondominio(await escoposSindico(usuario.id), validos.id_condominio)
      : null;
    const morador = await repository.buscarMoradorAprovado(validos.id_morador, validos.id_condominio);
    if (!morador) {
      throw erroValidacao('O destinat\u00e1rio n\u00e3o \u00e9 um morador aprovado deste condom\u00ednio.', 400);
    }
    if (escopo && !moradorDentroDoEscopo(escopo, morador.id_bloco)) {
      throw erroValidacao('Acesso negado a moradores de outro bloco.', 403);
    }
    const dadosEncomenda = { ...validos, registrado_por: Number(usuario.id) };
    const id = escopo
      ? await repository.criarComoSindico(dadosEncomenda, Number(usuario.id))
      : await repository.criar(dadosEncomenda);
    if (!id) {
      if (escopo) throw erroValidacao('A associa\u00e7\u00e3o de gerenciamento mudou; atualize a p\u00e1gina e tente novamente.', 403);
      throw erroValidacao('O destinat\u00e1rio deixou de ser um morador aprovado deste condom\u00ednio.', 409);
    }
    try {
      const io = getIO();
      io?.to(`usuario:${morador.id}`).emit('nova_notificacao', {
        id: `encomenda-${id}`,
        titulo: 'Correspond\u00eancia recebida',
        mensagem: `Uma encomenda da ${validos.transportadora} foi registrada para voc\u00ea.`,
        tipo: 'ENCOMENDA',
        escopo: 'CONDOMINIO',
        condominio_id: validos.id_condominio,
        criado_por: Number(usuario.id),
        criado_em: validos.recebida_em || new Date(),
        lida: false,
        destinatario_id: Number(morador.id),
        encomenda_id: id
      });
    } catch (erro) {
      console.error('N\u00e3o foi poss\u00edvel emitir o aviso em tempo real da encomenda:', erro.message);
    }
    return { id, status: STATUS_ENCOMENDA.AGUARDANDO };
  },

  async retirar(usuario, id, dados = {}) {
    exigirPerfil(usuario, ['MORADOR', 'SINDICO', 'ADMIN']);
    const idEncomenda = idPositivo(id, 'Encomenda');
    let encomenda;
    if (usuario.perfil === 'MORADOR') {
      encomenda = await repository.buscarPorIdMorador(
        idEncomenda, Number(usuario.id), idCondominioDoToken(usuario)
      );
    } else if (usuario.perfil === 'SINDICO') {
      await escoposSindico(usuario.id);
      encomenda = await repository.buscarPorIdSindico(idEncomenda, Number(usuario.id));
    } else {
      encomenda = await repository.buscarPorId(idEncomenda);
    }
    if (!encomenda) throw erroValidacao('Encomenda n\u00e3o encontrada.', 404);
    if (encomenda.status !== STATUS_ENCOMENDA.AGUARDANDO) {
      throw erroValidacao('Esta encomenda j\u00e1 foi retirada.', 409);
    }
    const retirada_por = usuario.perfil === 'MORADOR'
      ? encomenda.morador_nome
      : validarRetirada(dados).retirada_por;
    const atualizada = usuario.perfil === 'MORADOR'
      ? await repository.retirarComoMorador(
        encomenda.id, Number(usuario.id), idCondominioDoToken(usuario), retirada_por
      )
      : usuario.perfil === 'SINDICO'
        ? await repository.retirarComoSindico(encomenda.id, encomenda.id_condominio, retirada_por, Number(usuario.id))
        : await repository.retirar(encomenda.id, encomenda.id_condominio, retirada_por);
    if (!atualizada) throw erroValidacao('Esta encomenda j\u00e1 foi retirada ou o acesso mudou.', 409);
    return { mensagem: 'Retirada registrada com sucesso.' };
  }
};

module.exports = encomendaService;
