const db = require('../repositories/database');

class VeiculoService {

    async cadastrarVeiculo(usuarioId, dados) {

        const { marca, modelo, cor, placa } = dados;

        if (!marca || !modelo || !cor || !placa) {
            throw new Error(
                'Todos os campos são obrigatórios.'
            );
        }

        const [resultado] = await db.promise().execute(
            `INSERT INTO veiculos
            (usuario_id, marca, modelo, cor, placa)
            VALUES (?, ?, ?, ?, ?)`,
            [
                usuarioId,
                marca,
                modelo,
                cor,
                placa
            ]
        );

        return resultado.insertId;
    }

    async listarMeusVeiculos(usuarioId) {

        const [veiculos] = await db.promise().execute(
            `SELECT *
             FROM veiculos
             WHERE usuario_id = ?
             ORDER BY id DESC`,
            [usuarioId]
        );

        return veiculos;
    }

    async removerVeiculo(veiculoId, usuarioId) {

        const [resultado] = await db.promise().execute(
            `DELETE FROM veiculos
             WHERE id = ?
             AND usuario_id = ?`,
            [
                veiculoId,
                usuarioId
            ]
        );

        if (resultado.affectedRows === 0) {
            throw new Error(
                'Veículo não encontrado ou não pertence a você.'
            );
        }

        return true;
    }
}

module.exports = new VeiculoService();