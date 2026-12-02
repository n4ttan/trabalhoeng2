const petRepository = require('./petRepository');

class PetService {

    async cadastrarPet(usuarioId, pet) {

        if (!pet.nome || !pet.especie || !pet.porte) {
            throw new Error(
                'Nome, espécie e porte são obrigatórios.'
            );
        }

        const id = await petRepository.criar(
            usuarioId,
            pet
        );

        return id;
    }

    async listarMeusPets(usuarioId) {

        const pets = await petRepository.buscarPorUsuario(
            usuarioId
        );

        return pets;
    }

    async removerPet(id, usuarioId) {

        const removido = await petRepository.deletar(
            id,
            usuarioId
        );

        if (!removido) {
            throw new Error(
                'Pet não encontrado ou não pertence a você.'
            );
        }

        return true;
    }
}

module.exports = new PetService();