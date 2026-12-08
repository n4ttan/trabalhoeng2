// Verificação somente de leitura. Não executa DDL nem altera linhas.
// Uso: node scripts/verificar_estrutura_encomendas.js (a partir de backend/)
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mysql = require('mysql2/promise');
const { analyzeSchema, TEST_USERS, REQUIRED_ENCOMENDA_COMPOSITE_FK } = require('../src/modules/encomendas/schemaDiagnostics');

async function verificar() {
  const conexao = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'condominio'
  });

  try {
    const [databaseRows] = await conexao.query('SELECT DATABASE() AS database_name');
    const [tables] = await conexao.execute(
      `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()`
    );
    const [columns] = await conexao.execute(
      `SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()`
    );
    const [foreignKeys] = await conexao.execute(
      `SELECT k.TABLE_NAME, k.COLUMN_NAME, k.REFERENCED_TABLE_NAME, k.REFERENCED_COLUMN_NAME,
              k.CONSTRAINT_NAME, r.DELETE_RULE
       FROM information_schema.KEY_COLUMN_USAGE k
       JOIN information_schema.REFERENTIAL_CONSTRAINTS r
         ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
       WHERE k.CONSTRAINT_SCHEMA = DATABASE() AND k.REFERENCED_TABLE_NAME IS NOT NULL`
    );
    const columnNames = new Set(columns.map((column) => `${column.TABLE_NAME}.${column.COLUMN_NAME}`));

    const profileColumn = columns.find((column) => column.TABLE_NAME === 'usuarios' && column.COLUMN_NAME === 'perfil');
    const profiles = profileColumn
      ? [...profileColumn.COLUMN_TYPE.matchAll(/'([^']+)'/g)].map((match) => match[1])
      : [];

    const userColumns = new Set(columns.filter((column) => column.TABLE_NAME === 'usuarios').map((column) => column.COLUMN_NAME));
    const selectedFields = ['id', 'nome', 'email', 'perfil', 'id_condominio', 'id_bloco', 'bloco', 'unidade']
      .filter((field) => userColumns.has(field));
    let testUsers = [];
    if (userColumns.has('email') && selectedFields.length > 0) {
      const placeholders = TEST_USERS.map(() => '?').join(', ');
      const select = selectedFields.map((field) => 'u.`' + field + '`').join(', ');
      const joinCondominio = userColumns.has('id_condominio') &&
        columnNames.has('condominios.id') && columnNames.has('condominios.nome')
        ? ' LEFT JOIN condominios c ON c.id = u.id_condominio'
        : '';
      const joinBloco = userColumns.has('id_bloco') &&
        columnNames.has('blocos.id') && columnNames.has('blocos.nome')
        ? ' LEFT JOIN blocos b ON b.id = u.id_bloco'
        : '';
      const extra = [
        joinCondominio ? 'c.nome AS condominio_nome' : 'NULL AS condominio_nome',
        joinBloco ? 'b.nome AS bloco_nome' : 'NULL AS bloco_nome'
      ].join(', ');
      const [rows] = await conexao.execute(
        `SELECT ${select}, ${extra} FROM usuarios u${joinCondominio}${joinBloco}
         WHERE u.email IN (${placeholders})`,
        TEST_USERS.map((user) => user.email)
      );
      testUsers = rows;
    }

    const dataConflicts = [];
    const compositeFkRows = foreignKeys.filter((fk) => fk.TABLE_NAME === 'encomendas' && fk.CONSTRAINT_NAME === REQUIRED_ENCOMENDA_COMPOSITE_FK);
    const compositeEncomendaFk = compositeFkRows.some((fk) => fk.COLUMN_NAME === 'id_morador' && fk.REFERENCED_TABLE_NAME === 'usuarios' && fk.REFERENCED_COLUMN_NAME === 'id') &&
      compositeFkRows.some((fk) => fk.COLUMN_NAME === 'id_condominio' && fk.REFERENCED_TABLE_NAME === 'usuarios' && fk.REFERENCED_COLUMN_NAME === 'id_condominio');
    if (columnNames.has('condominios.nome')) {
      const [duplicates] = await conexao.execute(
        `SELECT nome FROM condominios GROUP BY nome HAVING COUNT(*) > 1`
      );
      duplicates.forEach((row) => dataConflicts.push(`condominios:nome-duplicado:${row.nome}`));
    }
    if (columnNames.has('blocos.id_condominio') && columnNames.has('blocos.nome')) {
      const [duplicates] = await conexao.execute(
        `SELECT id_condominio, nome FROM blocos GROUP BY id_condominio, nome HAVING COUNT(*) > 1`
      );
      duplicates.forEach((row) => dataConflicts.push(`blocos:duplicado:${row.id_condominio}:${row.nome}`));
    }
    if (userColumns.has('id_condominio') && columnNames.has('condominios.id')) {
      const [orfaos] = await conexao.execute(
        `SELECT u.id FROM usuarios u
         LEFT JOIN condominios c ON c.id = u.id_condominio
         WHERE u.id_condominio IS NOT NULL AND c.id IS NULL`
      );
      orfaos.forEach((row) => dataConflicts.push(`usuarios.id_condominio-sem-condominio:${row.id}`));
    }
    if (userColumns.has('id_bloco') && userColumns.has('id_condominio') &&
        columnNames.has('blocos.id') && columnNames.has('blocos.id_condominio')) {
      const [inconsistentes] = await conexao.execute(
        `SELECT u.id FROM usuarios u
         LEFT JOIN blocos b ON b.id = u.id_bloco
         WHERE u.id_bloco IS NOT NULL
           AND (b.id IS NULL OR b.id_condominio <> u.id_condominio)`
      );
      inconsistentes.forEach((row) => dataConflicts.push(`usuarios.bloco-fora-do-condominio:${row.id}`));
    }
    if (columnNames.has('encomendas.id_morador') && columnNames.has('encomendas.id_condominio') &&
        userColumns.has('id_condominio')) {
      const [destinatariosInconsistentes] = await conexao.execute(
        `SELECT e.id FROM encomendas e
         JOIN usuarios u ON u.id = e.id_morador
         WHERE u.id_condominio IS NULL OR u.id_condominio <> e.id_condominio`
      );
      destinatariosInconsistentes.forEach((row) => dataConflicts.push(`encomendas.destinatario-fora-do-condominio:${row.id}`));
    }

    const diagnostico = analyzeSchema({ tables, columns, foreignKeys, profiles, testUsers, dataConflicts, compositeEncomendaFk });
    const resultado = {
      banco: databaseRows[0]?.database_name,
      tabelas: tables.map((table) => table.TABLE_NAME),
      diagnostico
    };
    console.log(JSON.stringify(resultado, null, 2));
    if (!diagnostico.baseReady || !diagnostico.encomendasReady || diagnostico.conflictingTestUsers.length) {
      process.exitCode = 1;
    }
  } finally {
    await conexao.end();
  }
}

if (require.main === module) {
  verificar().catch((erro) => {
    console.error(`Verificação somente de leitura falhou: ${erro.message}`);
    process.exitCode = 1;
  });
}

module.exports = { verificar };
