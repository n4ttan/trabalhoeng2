// Restaura uma cópia do dump em um banco LOCAL novo, aplica apenas 001/10/011,
// cria fixtures e exercita login/API/FKs. Nunca conecta para escrita ao banco fonte.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');

const backendDir = path.join(__dirname, '..');
const projectDir = path.join(backendDir, '..');
const dotenvPath = path.join(backendDir, '.env');
const configured = fs.existsSync(dotenvPath) ? dotenv.parse(fs.readFileSync(dotenvPath)) : {};
dotenv.config({ path: dotenvPath });

const dbHost = process.env.DB_HOST || configured.DB_HOST || 'localhost';
const dbPort = Number(process.env.DB_PORT || configured.DB_PORT || 3306);
const dbUser = process.env.DB_USER || configured.DB_USER || 'root';
const dbPassword = process.env.DB_PASSWORD ?? configured.DB_PASSWORD ?? '';
const sourceDb = process.env.DB_NAME || configured.DB_NAME || 'condominio';
const targetDb = process.env.MORADA_TEST_DB || `morada_dev_encomendas_${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}`;
const dbNamePattern = /^morada_dev_encomendas_[a-z0-9_]+$/;
let appConnection;

function validarAlvo() {
  if (!dbNamePattern.test(targetDb) || targetDb === sourceDb || !['localhost', '127.0.0.1', '::1'].includes(dbHost)) {
    throw new Error('Execução recusada: o alvo deve ser um schema novo morada_dev_encomendas_* em MySQL local, diferente do banco configurado.');
  }
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET ausente na configuração local do backend.');
  process.env.DB_HOST = dbHost;
  process.env.DB_PORT = String(dbPort);
  process.env.DB_USER = dbUser;
  process.env.DB_PASSWORD = dbPassword;
  process.env.DB_NAME = targetDb;
  process.env.MORADA_ISOLATED_DB = '1';
}

async function main() {
  validarAlvo();
  const mysql = require('mysql2/promise');
  const admin = await mysql.createConnection({ host: dbHost, port: dbPort, user: dbUser, password: dbPassword, database: 'mysql' });
  let db;
  try {
    const [exists] = await admin.execute('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', [targetDb]);
    if (exists.length) throw new Error(`O schema isolado ${targetDb} já existe; nenhum schema foi alterado.`);
    await admin.query(`CREATE DATABASE \`${targetDb}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
    const migration001 = path.join(projectDir, 'database', 'migrations', '001_reconciliar_base_condominios.sql');
    const cleanProbe = await mysql.createConnection({ host: dbHost, port: dbPort, user: dbUser, password: dbPassword, database: targetDb, multipleStatements: true });
    try {
      const sql = fs.readFileSync(migration001, 'utf8');
      await assert.rejects(cleanProbe.query(sql), (error) => error.code === 'ER_NO_SUCH_TABLE');
    } finally {
      await cleanProbe.end();
    }
    const [cleanSchemaObjects] = await admin.execute(
      'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?', [targetDb]
    );
    assert.equal(cleanSchemaObjects.length, 0, 'o preflight da 001 deixou objetos no banco vazio');

    db = await mysql.createConnection({ host: dbHost, port: dbPort, user: dbUser, password: dbPassword, database: targetDb, multipleStatements: true });

    const dumpPath = path.join(projectDir, 'database', 'backups', 'condominio_completo_pre_migrations_20261208T033640Z.sql');
    const dump = fs.readFileSync(dumpPath, 'utf8');
    assert.ok(dump.length > 1000, 'backup de origem ausente ou inesperadamente pequeno');
    const isolatedDump = dump
      .replace(/^CREATE DATABASE .*?;\s*$/gim, '')
      .replace(/^USE `condominio`;\s*$/gim, '')
      .replace(/^DROP TABLE IF EXISTS `[^`]+`;\s*$/gim, '');
    assert.doesNotMatch(isolatedDump, /^\s*(DROP\s+DATABASE|DROP\s+TABLE)\b/gim);
    await db.query(isolatedDump);
    const baseUsers = await readOriginalUserSnapshot(db);
    const baseCounts = await readBaseCounts(db);

    const migrations = [
      migration001,
      path.join(projectDir, 'database', '10_encomendas.sql'),
      path.join(projectDir, 'database', 'migrations', '011_encomendas_fk_condominio.sql')
    ];
    for (const file of migrations) {
      const sql = fs.readFileSync(file, 'utf8');
      assert.doesNotMatch(sql, /^\s*USE\s+/gim);
      assert.doesNotMatch(sql, /\bDROP\s+(DATABASE|TABLE)\b/i);
      await db.query(sql);
    }
    for (const file of migrations) {
      await db.query(fs.readFileSync(file, 'utf8'));
    }

    await assertSourceRowsPreserved(db, baseUsers, baseCounts);
    await assertForeignKeyRules(db);
    await assertIndexes(db);
    await assertColumnTypes(db);
    const { seed, USERS, TEST_PASSWORD, ISOLATED_SEED_TOKEN } = require('./seed_encomendas_dev');
    const fixture = await seed(db, ISOLATED_SEED_TOKEN, sourceDb);
    await runApiTests(fixture, TEST_PASSWORD);
    await assertReferentialIntegrity(db, fixture);

    console.log(JSON.stringify({
      resultado: 'APROVADO',
      bancoIsolado: targetDb,
      bancoFonte: sourceDb,
      migrationsAplicadasSomenteNoIsolado: migrations.map((file) => path.relative(projectDir, file)),
      contasCriadasOuValidadas: USERS.length,
      senhaDasContasNovasDeTeste: TEST_PASSWORD,
      validações: ['preflight de schema vazio sem DDL', 'migração do snapshot legado', 'reexecução idempotente', 'índices e tipos', 'preservação da cópia do usuário original', 'login bcrypt/JWT', 'perfis', 'rotas autenticadas', 'isolamento condo/bloco', 'moradores próprios', 'cadastro', 'retiradas simultâneas', 'bloqueios', 'FKs e regras de exclusão'],
      observacao: 'O schema isolado foi mantido. O banco fonte não recebeu DDL/DML.'
    }, null, 2));
  } finally {
    if (appConnection && appConnection.state !== 'disconnected') {
      await new Promise((resolve) => appConnection.end(() => resolve()));
    }
    if (db) await db.end();
    await admin.end();
  }
}

async function readOriginalUserSnapshot(db) {
  const [rows] = await db.query('SELECT id, nome, email, senha, perfil, unidade, status_cadastro, token_validacao, token_expira_em FROM usuarios ORDER BY id');
  return rows;
}

async function readBaseCounts(db) {
  const counts = {};
  for (const table of ['mensagens', 'pedidos_sindico', 'usuarios']) {
    const [rows] = await db.query(`SELECT COUNT(*) AS n FROM \`${table}\``);
    counts[table] = Number(rows[0].n);
  }
  return counts;
}

async function assertSourceRowsPreserved(db, beforeUsers, beforeCounts) {
  const afterUsers = await readOriginalUserSnapshot(db);
  const afterCounts = await readBaseCounts(db);
  assert.equal(afterUsers.length, beforeUsers.length, 'a migration alterou a quantidade de usuários copiados');
  for (let index = 0; index < beforeUsers.length; index += 1) {
    for (const field of Object.keys(beforeUsers[index])) {
      const before = beforeUsers[index][field];
      const after = afterUsers[index][field];
      assert.deepEqual(after, before, `registro copiado de usuarios foi alterado em ${field}`);
    }
  }
  assert.deepEqual(afterCounts, beforeCounts, 'as migrations alteraram contagens de tabelas antigas');
}

async function assertForeignKeyRules(db) {
  const [rows] = await db.execute(
    `SELECT CONSTRAINT_NAME, TABLE_NAME, DELETE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = DATABASE()`
  );
  const rule = (name) => rows.find((row) => row.CONSTRAINT_NAME === name)?.DELETE_RULE;
  assert.equal(rule('fk_usuario_bloco_condominio'), 'RESTRICT');
  assert.equal(rule('fk_gestor_bloco_condominio'), 'RESTRICT');
  assert.equal(rule('fk_encomenda_condominio'), 'RESTRICT');
  assert.equal(rule('fk_encomenda_morador'), 'RESTRICT');
  assert.equal(rule('fk_encomenda_morador_condominio'), 'RESTRICT');
  assert.equal(rule('fk_encomenda_registrador'), 'SET NULL');
}

async function assertIndexes(db) {
  const [rows] = await db.execute(
    `SELECT TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX, COLUMN_NAME, NON_UNIQUE
     FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE()`
  );
  const expected = [
    ['blocos', 'uq_blocos_id_condominio', ['id', 'id_condominio'], 0],
    ['usuarios', 'uq_usuarios_id_condominio', ['id', 'id_condominio'], 0],
    ['gestores_condominios', 'idx_gestores_usuario', ['usuario_id'], 1],
    ['gestores_condominios', 'idx_gestores_condominio', ['condominio_id'], 1],
    ['gestores_condominios', 'idx_gestores_bloco_condominio', ['bloco_id', 'condominio_id'], 1],
    ['encomendas', 'idx_encomenda_condominio_status', ['id_condominio', 'status', 'recebida_em'], 1],
    ['encomendas', 'idx_encomenda_morador', ['id_morador', 'recebida_em'], 1],
    ['encomendas', 'idx_encomendas_morador_condominio', ['id_morador', 'id_condominio'], 1]
  ];
  for (const [table, name, columns, nonUnique] of expected) {
    const actual = rows.filter((row) => row.TABLE_NAME === table && row.INDEX_NAME === name)
      .sort((a, b) => a.SEQ_IN_INDEX - b.SEQ_IN_INDEX);
    assert.deepEqual(actual.map((row) => row.COLUMN_NAME), columns, `índice incompatível: ${table}.${name}`);
    assert.ok(actual.every((row) => Number(row.NON_UNIQUE) === nonUnique), `unicidade incompatível: ${table}.${name}`);
  }
}

async function assertColumnTypes(db) {
  const [rows] = await db.execute(
    `SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, COLUMN_TYPE
     FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()`
  );
  const integerColumns = [
    ['condominios', 'id'], ['condominios', 'sindico_responsavel'],
    ['blocos', 'id'], ['blocos', 'id_condominio'],
    ['usuarios', 'id'], ['usuarios', 'id_condominio'], ['usuarios', 'id_bloco'],
    ['gestores_condominios', 'usuario_id'], ['gestores_condominios', 'condominio_id'], ['gestores_condominios', 'bloco_id'],
    ['encomendas', 'id_condominio'], ['encomendas', 'id_morador'], ['encomendas', 'registrado_por']
  ];
  for (const [table, column] of integerColumns) {
    const actual = rows.find((row) => row.TABLE_NAME === table && row.COLUMN_NAME === column);
    assert.equal(actual?.DATA_TYPE, 'int', `tipo incompatível: ${table}.${column}`);
    assert.equal(actual?.COLUMN_TYPE, 'int', `sinal/tipo incompatível: ${table}.${column}`);
  }
}

async function runApiTests(fixture, password) {
  const request = require('supertest');
  const jwt = require('jsonwebtoken');
  appConnection = require('../src/repositories/database');
  const app = require('../src/server');
  const tokens = {};
  const unauthenticatedRoutes = await Promise.all([
    request(app).get('/encomendas'),
    request(app).get(`/encomendas/moradores?idCondominio=${fixture.condos.vale}`),
    request(app).get('/encomendas/1'),
    request(app).post('/encomendas').send({}),
    request(app).patch('/encomendas/1/retirada').send({})
  ]);
  assert.deepEqual(unauthenticatedRoutes.map((response) => response.status), [401, 401, 401, 401, 401],
    'alguma rota de Encomendas não exige autenticação');

  for (const { email, perfil } of fixture.users) {
    const response = await request(app).post('/login').send({ email, senha: password });
    assert.equal(response.status, 200, `login falhou: ${email}`);
    const payload = jwt.verify(response.body.token, process.env.JWT_SECRET);
    assert.equal(payload.perfil, perfil, `perfil/JWT incorreto: ${email}`);
    assert.ok(payload.id, `JWT sem id: ${email}`);
    tokens[email] = response.body.token;
  }

  const api = (email) => request(app).get('/encomendas').set('Authorization', `Bearer ${tokens[email]}`);
  const platform = await api('plataforma.encomendas@morada.test');
  assert.equal(platform.status, 403, 'ADMIN_PLATAFORMA ganhou acesso a Encomendas');

  const adminEmail = 'admin.encomendas@morada.test';
  const cadastro = async (condoId, residentId, email = adminEmail) => request(app).post('/encomendas')
    .set('Authorization', `Bearer ${tokens[email]}`)
    .send({ id_condominio: condoId, id_morador: residentId, transportadora: 'Teste isolado', descricao: 'Fixture de integração' });
  const pkgLucas = await cadastro(fixture.condos.vale, fixture.ids['lucas.vale@morada.com']);
  const pkgCamila = await cadastro(fixture.condos.vale, fixture.ids['camila.vale@morada.com']);
  const pkgMariana = await cadastro(fixture.condos.flores, fixture.ids['mariana.flores@morada.com']);
  const pkgRodrigo = await cadastro(fixture.condos.flores, fixture.ids['rodrigo.flores@morada.com']);
  for (const response of [pkgLucas, pkgCamila, pkgMariana, pkgRodrigo]) assert.equal(response.status, 201);

  const lucasList = await api('lucas.vale@morada.com');
  const camilaList = await api('camila.vale@morada.com');
  assert.equal(lucasList.status, 200);
  assert.deepEqual(lucasList.body.encomendas.map((row) => Number(row.id)), [Number(pkgLucas.body.id)]);
  assert.deepEqual(camilaList.body.encomendas.map((row) => Number(row.id)), [Number(pkgCamila.body.id)]);
  const thirdParty = await request(app).get(`/encomendas/${pkgCamila.body.id}`).set('Authorization', `Bearer ${tokens['lucas.vale@morada.com']}`);
  assert.equal(thirdParty.status, 404, 'morador acessou encomenda de outro morador');

  const floresToken = tokens['sindico.flores@morada.com'];
  const floresList = await request(app).get(`/encomendas?id_condominio=${fixture.condos.flores}`).set('Authorization', `Bearer ${floresToken}`);
  assert.equal(floresList.status, 200);
  assert.equal(floresList.body.encomendas.length, 2);
  const foreignCondoList = await request(app).get(`/encomendas?id_condominio=${fixture.condos.vale}`).set('Authorization', `Bearer ${floresToken}`);
  assert.equal(foreignCondoList.status, 403);
  assert.equal((await cadastro(fixture.condos.vale, fixture.ids['lucas.vale@morada.com'], 'sindico.flores@morada.com')).status, 403);

  const multiList = await api('sindico.multicondominio@morada.test');
  assert.equal(multiList.status, 200);
  assert.equal(multiList.body.encomendas.length, 4, 'síndico associado a dois condomínios não lista ambos');
  const limitedEmail = 'sindico.bloco.vale@morada.test';
  const limitedList = await request(app).get(`/encomendas?id_condominio=${fixture.condos.vale}`).set('Authorization', `Bearer ${tokens[limitedEmail]}`);
  assert.equal(limitedList.status, 200);
  assert.deepEqual(limitedList.body.encomendas.map((row) => Number(row.id)), [Number(pkgLucas.body.id)]);
  assert.equal((await cadastro(fixture.condos.vale, fixture.ids['camila.vale@morada.com'], limitedEmail)).status, 403);
  const managerRegistration = await cadastro(fixture.condos.vale, fixture.ids['lucas.vale@morada.com'], limitedEmail);
  assert.equal(managerRegistration.status, 201,
    'síndico não conseguiu cadastrar para morador de bloco autorizado');
  const concurrentWithdrawals = await Promise.all([1, 2].map(() => request(app)
    .patch(`/encomendas/${managerRegistration.body.id}/retirada`)
    .set('Authorization', `Bearer ${tokens[limitedEmail]}`).send({ retirada_por: 'Teste concorrente' })));
  assert.deepEqual(concurrentWithdrawals.map((response) => response.status).sort(), [200, 409],
    'retiradas simultâneas não foram serializadas por status');
  const crossBlockWithdraw = await request(app).patch(`/encomendas/${pkgCamila.body.id}/retirada`)
    .set('Authorization', `Bearer ${tokens[limitedEmail]}`).send({ retirada_por: 'Teste' });
  assert.equal(crossBlockWithdraw.status, 404);

  const residentWithdraw = await request(app).patch(`/encomendas/${pkgLucas.body.id}/retirada`)
    .set('Authorization', `Bearer ${tokens['lucas.vale@morada.com']}`).send({ retirada_por: 'Teste' });
  assert.equal(residentWithdraw.status, 200, 'morador não conseguiu confirmar a própria retirada');
  const residentHistory = await api('lucas.vale@morada.com');
  assert.notEqual(residentHistory.body.encomendas[0].retirada_por, 'Teste',
    'morador conseguiu escolher o nome registrado na confirmação');
  const allowedWithdraw = await request(app).patch(`/encomendas/${pkgLucas.body.id}/retirada`)
    .set('Authorization', `Bearer ${tokens[limitedEmail]}`).send({ retirada_por: 'Teste' });
  assert.equal(allowedWithdraw.status, 409, 'retirada repetida por síndico não foi bloqueada');
  const repeatedWithdraw = await request(app).patch(`/encomendas/${pkgLucas.body.id}/retirada`)
    .set('Authorization', `Bearer ${tokens[limitedEmail]}`).send({ retirada_por: 'Teste' });
  assert.equal(repeatedWithdraw.status, 409, 'retirada repetida não foi bloqueada');

  const adminAll = await api(adminEmail);
  assert.equal(adminAll.status, 200);
  assert.equal(adminAll.body.encomendas.length, 5, 'ADMIN perdeu o acesso global existente');
}

async function assertReferentialIntegrity(db, fixture) {
  const testInsert = async (query, params, label) => {
    await assert.rejects(db.execute(query, params), (error) => {
      assert.ok(['ER_NO_REFERENCED_ROW_2', 'ER_ROW_IS_REFERENCED_2'].includes(error.code), `${label}: ${error.code}`);
      return true;
    }, label);
  };
  await testInsert(
    `INSERT INTO encomendas (id_condominio, id_morador, transportadora, descricao)
     VALUES (?, ?, 'Teste', 'FK cruzada')`,
    [fixture.condos.vale, fixture.ids['mariana.flores@morada.com']],
    'FK composta aceitou destinatário de outro condomínio'
  );
  await testInsert(
    'UPDATE usuarios SET id_condominio = ? WHERE id = ?',
    [fixture.condos.flores, fixture.ids['lucas.vale@morada.com']],
    'FK composta aceitou bloco de outro condomínio'
  );
  await testInsert(
    'INSERT INTO gestores_condominios (usuario_id, condominio_id, bloco_id) VALUES (?, ?, ?)',
    [fixture.ids['sindico.bloco.vale@morada.test'], fixture.condos.vale, fixture.blocks['flores:Bloco A']],
    'FK composta aceitou gestão de bloco alheio'
  );
  await testInsert(
    'DELETE FROM usuarios WHERE id = ?',
    [fixture.ids['lucas.vale@morada.com']],
    'exclusão de morador apagaria histórico de encomendas'
  );
}

main().catch((error) => {
  console.error(`${error.stack || error.message}\nO banco isolado foi mantido e o banco fonte não foi modificado.`);
  process.exitCode = 1;
});
