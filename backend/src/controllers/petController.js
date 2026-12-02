const petService = require('../repositories/petService');

class PetController {

    async cadastrar(req, res) {
        try {
            const id = await petService.cadastrarPet(
                req.usuario.id,
                req.body
            );

            return res.status(201).json({
                mensagem: 'Pet cadastrado com sucesso!',
                id
            });

        } catch (erro) {
            console.error('Erro ao cadastrar pet:', erro);

            return res.status(400).json({
                erro: erro.message
            });
        }
    }

    async listar(req, res) {
        try {
            const pets = await petService.listarMeusPets(
                req.usuario.id
            );

            return res.status(200).json(pets);

        } catch (erro) {
            console.error('Erro ao listar pets:', erro);

            return res.status(500).json({
                erro: erro.message
            });
        }
    }

    async deletar(req, res) {
        try {
            await petService.removerPet(
                req.params.id,
                req.usuario.id
            );

            return res.status(200).json({
                mensagem: 'Pet removido com sucesso!'
            });

        } catch (erro) {
            console.error('Erro ao remover pet:', erro);

            return res.status(400).json({
                erro: erro.message
            });
        }
    }
}

module.exports = new PetController();