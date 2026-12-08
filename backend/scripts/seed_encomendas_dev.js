// Fixture de desenvolvimento; só pode ser chamada pelo runner isolado.
// Não altera credenciais nem associações já existentes; divergências interrompem o seed.
const bcrypt = require('bcrypt');

const TEST_PASSWORD = 'Senha@123';
const ISOLATED_SEED_TOKEN = Symbol('isolated-encomendas-seed');
const EXPECTED_DB = /^morada_dev_encomendas_[a-z0-9_]+$/;
const CONDOS = {
  flores: 'Residencial Solar das Flores',
  vale: 'Residencial Vista do Vale'
};

const USERS = [
  { email: 'sindico.flores@morada.com', nome: 'Síndico Flores', perfil: 'SINDICO', condo: 'flores' },
  { email: 'mariana.flores@morada.com', nome: 'Mariana Flores', perfil: 'MORADOR', condo: 'flores', bloco: 'Bloco A', unidade: '101' },
  { email: 'rodrigo.flores@morada.com', nome: 'Rodrigo Flores', perfil: 'MORADOR', condo: 'flores', bloco: 'Bloco B', unidade: '202' },
  { email: 'sindica.vale@morada.com', nome: 'Beatriz Síndica Vale', perfil: 'SINDICO', condo: 'vale' },
  { email: 'lucas.vale@morada.com', nome: 'Lucas Morador', perfil: 'MORADOR', condo: 'vale', bloco: 'Bloco 1', unidade: '301' },
  { email: 'camila.vale@morada.com', nome: 'Camila Moradora', perfil: 'MORADOR', condo: 'vale', bloco: 'Bloco 2', unidade: '402' },
  { email: 'admin.encomendas@morada.test', nome: 'ADMIN Teste Encomendas', perfil: 'ADMIN' },
  { email: 'plataforma.encomendas@morada.test', nome: 'ADMIN Plataforma Teste', perfil: 'ADMIN_PLATAFORMA' },
  { email: 'sindico.multicondominio@morada.test', nome: 'Síndico Multi Condomínio', perfil: 'SINDICO' },
  { email: 'sindico.bloco.vale@morada.test', nome: 'Síndico Bloco Vale', perfil: 'SINDICO' }
];

function assertIsolatedTarget(token, forbiddenDatabase) {
  const dbName = process.env.DB_NAME || '';
  const host = process.env.DB_HOST || 'localhost';
  if (token !== ISOLATED_SEED_TOKEN || process.env.MORADA_ISOLATED_DB !== '1' ||
      !EXPECTED_DB.test(dbName) || dbName === forbiddenDatabase ||
      !['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error('Recusado: o seed só pode ser chamado pelo runner isolado em schema local morada_dev_encomendas_* novo.');
  }
}

function erroConflito(email, campo) {
  return new Error(`Conta de teste existente com divergência (${email}: ${campo}); nenhum dado foi alterado.`);
}

async function seed(connection, token, forbiddenDatabase) {
  assertIsolatedTarget(token, forbiddenDatabase);
  const [databaseRows] = await connection.query('SELECT DATABASE() AS db');
  if (databaseRows[0]?.db !== process.env.DB_NAME || databaseRows[0]?.db === forbiddenDatabase) {
    throw new Error('Recusado: conexão do seed não corresponde ao schema isolado validado.');
  }
  const schemaChecks = ['usuarios', 'condominios', 'blocos', 'gestores_condominios'].map(async (table) => {
    const [rows] = await connection.execute(
      'SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [table]
    );
    if (!rows.length) throw new Error(`Tabela obrigatória ausente no banco isolado: ${table}`);
  });
  await Promise.all(schemaChecks);

  const condos = {};
  for (const [key, nome] of Object.entries(CONDOS)) {
    await connection.execute(
      `INSERT INTO condominios (nome, numero_moradores)
       SELECT ?, 0 WHERE NOT EXISTS (SELECT 1 FROM condominios WHERE nome = ?)`, [nome, nome]
    );
    const [rows] = await connection.execute('SELECT id FROM condominios WHERE nome = ?', [nome]);
    if (rows.length !== 1) throw new Error(`Nome de condomínio de teste duplicado: ${nome}`);
    condos[key] = Number(rows[0].id);
  }

  const blocks = {};
  for (const [condoKey, nomes] of Object.entries({
    flores: ['Bloco A', 'Bloco B'],
    vale: ['Bloco 1', 'Bloco 2']
  })) {
    for (const nome of nomes) {
      await connection.execute(
        `INSERT INTO blocos (nome, id_condominio)
         SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM blocos WHERE nome = ? AND id_condominio = ?)`,
        [nome, condos[condoKey], nome, condos[condoKey]]
      );
      const [rows] = await connection.execute(
        'SELECT id FROM blocos WHERE nome = ? AND id_condominio = ?', [nome, condos[condoKey]]
      );
      if (rows.length !== 1) throw new Error(`Bloco de teste duplicado: ${nome} / ${condoKey}`);
      blocks[`${condoKey}:${nome}`] = Number(rows[0].id);
    }
  }

  const ids = {};
  for (const user of USERS) {
    const condoId = user.condo ? condos[user.condo] : null;
    const blockId = user.bloco ? blocks[`${user.condo}:${user.bloco}`] : null;
    const [found] = await connection.execute(
      'SELECT id, perfil, id_condominio, id_bloco, unidade, bloco, status_cadastro FROM usuarios WHERE email = ?',
      [user.email]
    );
    if (found.length > 1) throw erroConflito(user.email, 'duplicidade');
    if (found.length === 1) {
      const row = found[0];
      const checks = [
        ['perfil', row.perfil === user.perfil],
        ['condominio', (row.id_condominio == null ? null : Number(row.id_condominio)) === condoId],
        ['bloco', (row.id_bloco == null ? null : Number(row.id_bloco)) === blockId],
        ['unidade', (row.unidade || null) === (user.unidade || null)],
        ['nome do bloco', (row.bloco || null) === (user.bloco || null)],
        ['status', row.status_cadastro === 'APROVADO']
      ];
      const mismatch = checks.find(([, ok]) => !ok);
      if (mismatch) throw erroConflito(user.email, mismatch[0]);
      ids[user.email] = Number(row.id); // senha e registro permanecem intocados.
      continue;
    }

    const passwordHash = await bcrypt.hash(TEST_PASSWORD, 12);
    const [result] = await connection.execute(
      `INSERT INTO usuarios
         (nome, email, senha, perfil, unidade, id_condominio, bloco, id_bloco, status_cadastro)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'APROVADO')`,
      [user.nome, user.email, passwordHash, user.perfil, user.unidade || null, condoId, user.bloco || null, blockId]
    );
    ids[user.email] = Number(result.insertId);
  }

  const gestoes = [
    ['sindico.flores@morada.com', condos.flores, null],
    ['sindica.vale@morada.com', condos.vale, null],
    ['sindico.multicondominio@morada.test', condos.flores, null],
    ['sindico.multicondominio@morada.test', condos.vale, null],
    ['sindico.bloco.vale@morada.test', condos.vale, blocks['vale:Bloco 1']]
  ];
  for (const [email, condoId, blockId] of gestoes) {
    const userId = ids[email];
    const [found] = await connection.execute(
      'SELECT id FROM gestores_condominios WHERE usuario_id = ? AND condominio_id = ? AND bloco_id <=> ?',
      [userId, condoId, blockId]
    );
    if (!found.length) {
      await connection.execute(
        'INSERT INTO gestores_condominios (usuario_id, condominio_id, bloco_id) VALUES (?, ?, ?)',
        [userId, condoId, blockId]
      );
    }
  }

  return { condos, blocks, ids, users: USERS.map(({ email, perfil }) => ({ email, perfil })), password: TEST_PASSWORD };
}

if (require.main === module) {
  console.error('Este módulo não é executável diretamente; use npm run test:encomendas:isolated.');
  process.exitCode = 1;
}

module.exports = { seed, USERS, TEST_PASSWORD, ISOLATED_SEED_TOKEN };
