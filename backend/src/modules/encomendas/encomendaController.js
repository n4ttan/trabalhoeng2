const service = require('./encomendaService');

function responderErro(res, erro) {
  const status = erro.status || 500;
  if (status === 500) console.error('Erro no módulo de encomendas:', erro);
  return res.status(status).json({ erro: status === 500 ? 'Erro interno ao processar encomendas.' : erro.message });
}

const encomendaController = {
  async listar(req, res) {
    try { return res.json(await service.listar(req.usuario, req.query)); }
    catch (erro) { return responderErro(res, erro); }
  },

  async listarMoradores(req, res) {
    try { return res.json(await service.listarMoradores(req.usuario, req.query)); }
    catch (erro) { return responderErro(res, erro); }
  },

  async buscarPorId(req, res) {
    try { return res.json(await service.buscarPorId(req.usuario, req.params.id)); }
    catch (erro) { return responderErro(res, erro); }
  },

  async criar(req, res) {
    try { return res.status(201).json(await service.criar(req.usuario, req.body)); }
    catch (erro) { return responderErro(res, erro); }
  },

  async retirar(req, res) {
    try { return res.json(await service.retirar(req.usuario, req.params.id, req.body)); }
    catch (erro) { return responderErro(res, erro); }
  }
};

module.exports = encomendaController;
