const connection = require('../../repositories/database');

function executar(query, parametros = []) {
  return new Promise((resolve, reject) => {
    connection.query(query, parametros, (erro, resultados) => {
      if (erro) return reject(erro);
      resolve(resultados);
    });
  });
}

function montarFiltros(filtros, parametros) {
  const clausulas = [];
  if (filtros.id_condominio != null) {
    clausulas.push('e.id_condominio = ?');
    parametros.push(filtros.id_condominio);
  }
  if (filtros.id_morador != null) {
    clausulas.push('e.id_morador = ?');
    parametros.push(filtros.id_morador);
  }
  if (filtros.status) {
    clausulas.push('e.status = ?');
    parametros.push(filtros.status);
  }
  if (filtros.morador) {
    clausulas.push('u.nome LIKE ?');
    parametros.push(`%${filtros.morador}%`);
  }
  if (filtros.gestorId != null) {
    clausulas.push(`EXISTS (
      SELECT 1 FROM gestores_condominios gc
      WHERE gc.usuario_id = ? AND gc.condominio_id = e.id_condominio
        AND (gc.bloco_id IS NULL OR gc.bloco_id = u.id_bloco)
    )`);
    parametros.push(filtros.gestorId);
  }
  if (filtros.escoposCondominio) {
    if (filtros.escoposCondominio.length === 0) {
      clausulas.push('1 = 0');
    } else {
      const escopos = filtros.escoposCondominio.map((escopo) => {
        if (!escopo.todosBlocos && escopo.blocoIds.length === 0) return '(1 = 0)';
        const condicoes = ['e.id_condominio = ?'];
        parametros.push(escopo.id_condominio);
        if (!escopo.todosBlocos) {
          condicoes.push(`u.id_bloco IN (${escopo.blocoIds.map(() => '?').join(', ')})`);
          parametros.push(...escopo.blocoIds);
        }
        return `(${condicoes.join(' AND ')})`;
      });
      clausulas.push(`(${escopos.join(' OR ')})`);
    }
  }
  return clausulas.length ? `WHERE ${clausulas.join(' AND ')}` : '';
}

const encomendaRepository = {
  async listar(filtros) {
    const parametros = [];
    const where = montarFiltros(filtros, parametros);
    return executar(
      `SELECT e.*, u.nome AS morador_nome, u.unidade, u.bloco, u.id_bloco,
              r.nome AS registrado_por_nome
       FROM encomendas e
       JOIN usuarios u ON u.id = e.id_morador
       LEFT JOIN usuarios r ON r.id = e.registrado_por
       ${where}
       ORDER BY e.recebida_em DESC, e.id DESC`,
      parametros
    );
  },

  async resumir(filtros) {
    const parametros = [];
    const where = montarFiltros({ ...filtros, status: undefined, morador: undefined }, parametros);
    const [resumo] = await executar(
      `SELECT COUNT(*) AS total,
              SUM(status = 'AGUARDANDO_RETIRADA') AS aguardando,
              SUM(status = 'RETIRADA') AS retiradas
       FROM encomendas e
       JOIN usuarios u ON u.id = e.id_morador
       ${where}`,
      parametros
    );
    return {
      total: Number(resumo?.total || 0),
      aguardando: Number(resumo?.aguardando || 0),
      retiradas: Number(resumo?.retiradas || 0)
    };
  },

  async listarMoradores(idCondominio, nome = '') {
    const parametros = [idCondominio];
    let busca = '';
    if (nome) {
      busca = ' AND nome LIKE ?';
      parametros.push(`%${nome}%`);
    }
    return executar(
      `SELECT id, nome, id_bloco, bloco, unidade FROM usuarios
       WHERE id_condominio = ? AND perfil = 'MORADOR' AND status_cadastro = 'APROVADO'${busca}
       ORDER BY nome`,
      parametros
    );
  },

  async listarGerenciamentosSindico(usuarioId) {
    return executar(
      `SELECT g.condominio_id, c.nome AS condominio_nome,
              g.bloco_id, b.nome AS bloco_nome
       FROM gestores_condominios g
       JOIN condominios c ON c.id = g.condominio_id
       LEFT JOIN blocos b ON b.id = g.bloco_id
       WHERE g.usuario_id = ?
       ORDER BY c.nome, b.nome`,
      [usuarioId]
    );
  },

  async listarMoradoresGerenciados(idCondominio, nome = '', gestorId, escopo) {
    const parametros = [idCondominio, gestorId];
    const filtros = [
      'id_condominio = ?',
      "perfil = 'MORADOR'",
      "status_cadastro = 'APROVADO'",
      `EXISTS (
        SELECT 1 FROM gestores_condominios gc
        WHERE gc.usuario_id = ? AND gc.condominio_id = usuarios.id_condominio
          AND (gc.bloco_id IS NULL OR gc.bloco_id = usuarios.id_bloco)
      )`
    ];
    if (!escopo.todosBlocos) {
      if (escopo.blocoIds.length === 0) return [];
      filtros.push(`id_bloco IN (${escopo.blocoIds.map(() => '?').join(', ')})`);
      parametros.push(...escopo.blocoIds);
    }
    if (nome) {
      filtros.push('nome LIKE ?');
      parametros.push(`%${nome}%`);
    }
    return executar(
      `SELECT id, nome, id_bloco, bloco, unidade FROM usuarios
       WHERE ${filtros.join(' AND ')} ORDER BY nome`,
      parametros
    );
  },

  async buscarMoradorAprovado(idMorador, idCondominio) {
    const linhas = await executar(
      `SELECT id, nome, id_condominio, id_bloco FROM usuarios
       WHERE id = ? AND id_condominio = ? AND perfil = 'MORADOR' AND status_cadastro = 'APROVADO'
       LIMIT 1`,
      [idMorador, idCondominio]
    );
    return linhas[0] || null;
  },

  async buscarPorId(id) {
    const linhas = await executar(
      `SELECT e.*, u.nome AS morador_nome, u.unidade, u.bloco, u.id_bloco,
              r.nome AS registrado_por_nome
       FROM encomendas e
       JOIN usuarios u ON u.id = e.id_morador
       LEFT JOIN usuarios r ON r.id = e.registrado_por
       WHERE e.id = ? LIMIT 1`,
      [id]
    );
    return linhas[0] || null;
  },

  async buscarPorIdMorador(id, moradorId, idCondominio) {
    const linhas = await executar(
      `SELECT e.*, u.nome AS morador_nome, u.unidade, u.bloco, u.id_bloco,
              r.nome AS registrado_por_nome
       FROM encomendas e
       JOIN usuarios u ON u.id = e.id_morador
       LEFT JOIN usuarios r ON r.id = e.registrado_por
       WHERE e.id = ? AND e.id_morador = ? AND e.id_condominio = ?
       LIMIT 1`,
      [id, moradorId, idCondominio]
    );
    return linhas[0] || null;
  },

  async buscarPorIdSindico(id, gestorId) {
    const linhas = await executar(
      `SELECT e.*, u.nome AS morador_nome, u.unidade, u.bloco, u.id_bloco,
              r.nome AS registrado_por_nome
       FROM encomendas e
       JOIN usuarios u ON u.id = e.id_morador
       LEFT JOIN usuarios r ON r.id = e.registrado_por
       WHERE e.id = ? AND EXISTS (
         SELECT 1 FROM gestores_condominios gc
         WHERE gc.usuario_id = ? AND gc.condominio_id = e.id_condominio
           AND (gc.bloco_id IS NULL OR gc.bloco_id = u.id_bloco)
       )
       LIMIT 1`,
      [id, gestorId]
    );
    return linhas[0] || null;
  },

  async criar(dados) {
    const resultado = await executar(
      `INSERT INTO encomendas
         (id_condominio, id_morador, transportadora, codigo_rastreio, descricao, recebida_em, registrado_por)
       SELECT ?, u.id, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP), ?
       FROM usuarios u
       WHERE u.id = ? AND u.id_condominio = ? AND u.perfil = 'MORADOR'
         AND u.status_cadastro = 'APROVADO'`,
      [dados.id_condominio, dados.transportadora, dados.codigo_rastreio, dados.descricao,
        dados.recebida_em, dados.registrado_por, dados.id_morador, dados.id_condominio]
    );
    return resultado.affectedRows > 0 ? resultado.insertId : null;
  },

  async criarComoSindico(dados, gestorId) {
    const resultado = await executar(
      `INSERT INTO encomendas
         (id_condominio, id_morador, transportadora, codigo_rastreio, descricao, recebida_em, registrado_por)
       SELECT ?, u.id, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP), ?
       FROM usuarios u
       WHERE u.id = ? AND u.id_condominio = ? AND u.perfil = 'MORADOR'
         AND u.status_cadastro = 'APROVADO'
         AND EXISTS (
           SELECT 1 FROM gestores_condominios gc
           WHERE gc.usuario_id = ? AND gc.condominio_id = u.id_condominio
             AND (gc.bloco_id IS NULL OR gc.bloco_id = u.id_bloco)
         )`,
      [dados.id_condominio, dados.transportadora, dados.codigo_rastreio, dados.descricao,
        dados.recebida_em, dados.registrado_por, dados.id_morador, dados.id_condominio, gestorId]
    );
    return resultado.affectedRows > 0 ? resultado.insertId : null;
  },

  async retirar(id, idCondominio, retiradaPor) {
    const resultado = await executar(
      `UPDATE encomendas
       SET status = 'RETIRADA', retirada_por = ?, retirada_em = CURRENT_TIMESTAMP
       WHERE id = ? AND id_condominio = ? AND status = 'AGUARDANDO_RETIRADA'`,
      [retiradaPor, id, idCondominio]
    );
    return resultado.affectedRows > 0;
  },

  async retirarComoMorador(id, idMorador, idCondominio, retiradaPor) {
    const resultado = await executar(
      `UPDATE encomendas
       SET status = 'RETIRADA', retirada_por = ?, retirada_em = CURRENT_TIMESTAMP
       WHERE id = ? AND id_morador = ? AND id_condominio = ? AND status = 'AGUARDANDO_RETIRADA'`,
      [retiradaPor, id, idMorador, idCondominio]
    );
    return resultado.affectedRows > 0;
  },

  async retirarComoSindico(id, idCondominio, retiradaPor, gestorId) {
    const resultado = await executar(
      `UPDATE encomendas e
       JOIN usuarios u ON u.id = e.id_morador
       SET e.status = 'RETIRADA', e.retirada_por = ?, e.retirada_em = CURRENT_TIMESTAMP
       WHERE e.id = ? AND e.id_condominio = ? AND e.status = 'AGUARDANDO_RETIRADA'
         AND EXISTS (
           SELECT 1 FROM gestores_condominios gc
           WHERE gc.usuario_id = ? AND gc.condominio_id = e.id_condominio
             AND (gc.bloco_id IS NULL OR gc.bloco_id = u.id_bloco)
         )`,
      [retiradaPor, id, idCondominio, gestorId]
    );
    return resultado.affectedRows > 0;
  }
};

module.exports = encomendaRepository;
