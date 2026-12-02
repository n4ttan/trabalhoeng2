const veiculoService = require('../services/veiculoService');

class VeiculoController {
    async cadastrar(req, res) {
        try {
            const id = await veiculoService.cadastrarVeiculo(req.usuario.id, req.body);
            res.status(201).json({ mensagem: 'Veículo cadastrado com sucesso!', id });
        } catch (erro) {
            res.status(400).json({ erro: erro.message });
        }
    }

    async listar(req, res) {
        try {
            const veiculos = await veiculoService.listarMeusVeiculos(req.usuario.id);
            res.json(veiculos);
        } catch (erro) {
            res.status(500).json({ erro: erro.message });
        }
    }

    async deletar(req, res) {
        try {
            await veiculoService.removerVeiculo(req.params.id, req.usuario.id);
            res.json({ mensagem: 'Veículo removido com sucesso!' });
        } catch (erro) {
            res.status(400).json({ erro: erro.message });
        }
    }
}

module.exports = new VeiculoController();