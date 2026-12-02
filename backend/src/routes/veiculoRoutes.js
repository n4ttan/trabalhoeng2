const express = require('express');
const router = express.Router();
const veiculoController = require('../controllers/veiculoController');
const { verificarToken } = require('../middleware/auth');

// Rotas protegidas (exigem login)
router.post('/', verificarToken, veiculoController.cadastrar);
router.get('/', verificarToken, veiculoController.listar);
router.delete('/:id', verificarToken, veiculoController.deletar);

module.exports = router;