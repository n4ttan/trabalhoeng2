const STATUS_ENCOMENDA = Object.freeze({
  AGUARDANDO: 'AGUARDANDO_RETIRADA',
  RETIRADA: 'RETIRADA'
});

function erroValidacao(mensagem, status = 400) {
  const erro = new Error(mensagem);
  erro.status = status;
  return erro;
}

function textoObrigatorio(valor, nome, limite) {
  if (typeof valor !== 'string' || !valor.trim()) {
    throw erroValidacao(`${nome} é obrigatório.`);
  }
  const texto = valor.trim();
  if (texto.length > limite) throw erroValidacao(`${nome} deve ter no máximo ${limite} caracteres.`);
  return texto;
}

function idPositivo(valor, nome) {
  const id = Number(valor);
  if (!Number.isInteger(id) || id <= 0) throw erroValidacao(`${nome} inválido.`);
  return id;
}

function validarCriacao(dados = {}) {
  const id_condominio = idPositivo(dados.id_condominio, 'Condomínio');
  const id_morador = idPositivo(dados.id_morador, 'Morador');
  const transportadora = textoObrigatorio(dados.transportadora, 'Transportadora', 120);
  const descricao = textoObrigatorio(dados.descricao, 'Descrição', 255);
  const codigo_rastreio = dados.codigo_rastreio == null || dados.codigo_rastreio === ''
    ? null
    : textoObrigatorio(dados.codigo_rastreio, 'Código de rastreio', 120);

  let recebida_em = null;
  if (dados.recebida_em) {
    const data = new Date(dados.recebida_em);
    if (Number.isNaN(data.getTime())) throw erroValidacao('Data de recebimento inválida.');
    recebida_em = data;
  }

  return { id_condominio, id_morador, transportadora, codigo_rastreio, descricao, recebida_em };
}

function validarRetirada(dados = {}) {
  return { retirada_por: textoObrigatorio(dados.retirada_por, 'Nome de quem retirou', 150) };
}

function validarFiltros(filtros = {}) {
  const resultado = {};
  if (filtros.id_condominio) {
    resultado.id_condominio = idPositivo(filtros.id_condominio, 'Condomínio');
  }
  if (filtros.status) {
    if (!Object.values(STATUS_ENCOMENDA).includes(filtros.status)) {
      throw erroValidacao('Status de encomenda inválido.');
    }
    resultado.status = filtros.status;
  }
  if (filtros.morador) {
    resultado.morador = textoObrigatorio(String(filtros.morador), 'Pesquisa por morador', 120);
  }
  return resultado;
}

module.exports = { STATUS_ENCOMENDA, erroValidacao, idPositivo, validarCriacao, validarRetirada, validarFiltros };
