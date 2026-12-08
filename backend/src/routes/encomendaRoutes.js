const { verificarToken } = require('../middleware/auth');
const controller = require('../modules/encomendas/encomendaController');

function registrarRotasEncomendas(app) {
  app.get('/encomendas', verificarToken, controller.listar);
  app.get('/encomendas/moradores', verificarToken, controller.listarMoradores);
  app.get('/encomendas/:id', verificarToken, controller.buscarPorId);
  app.post('/encomendas', verificarToken, controller.criar);
  app.patch('/encomendas/:id/retirada', verificarToken, controller.retirar);
}

module.exports = registrarRotasEncomendas;
