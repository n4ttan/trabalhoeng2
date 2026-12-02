const db = require('./database');

class PetRepository {

    async criar(usuarioId, pet) {

        const [resultado] = await db.promise().execute(
            `INSERT INTO pets
            (usuario_id, nome, especie, raca, porte)
            VALUES (?, ?, ?, ?, ?)`,
            [
                usuarioId,
                pet.nome,
                pet.especie,
                pet.raca || null,
                pet.porte
            ]
        );

        return resultado.insertId;
    }

    async buscarPorUsuario(usuarioId) {

        const [pets] = await db.promise().execute(
            `SELECT *
             FROM pets
             WHERE usuario_id = ?
             ORDER BY id DESC`,
            [usuarioId]
        );

        return pets;
    }

    async deletar(id, usuarioId) {

        const [resultado] = await db.promise().execute(
            `DELETE FROM pets
             WHERE id = ?
             AND usuario_id = ?`,
            [id, usuarioId]
        );

        return resultado.affectedRows > 0;
    }
}

module.exports = new PetRepository();