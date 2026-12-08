const REQUIRED_BASE_COLUMNS = {
  condominios: ['id', 'nome', 'numero_moradores', 'sindico_responsavel'],
  blocos: ['id', 'nome', 'id_condominio'],
  usuarios: [
    'id', 'nome', 'email', 'perfil', 'id_condominio', 'id_bloco', 'bloco',
    'unidade', 'status_cadastro', 'tentativas_validacao'
  ],
  gestores_condominios: ['id', 'usuario_id', 'condominio_id', 'bloco_id'],
  pedidos_sindico: ['id', 'usuario_id', 'condominio_id', 'deferido']
};

const REQUIRED_ENCOMENDA_COLUMNS = {
  encomendas: [
    'id', 'id_condominio', 'id_morador', 'transportadora', 'codigo_rastreio',
    'descricao', 'recebida_em', 'status', 'retirada_por', 'retirada_em',
    'registrado_por', 'criado_em'
  ]
};

const REQUIRED_INT_COLUMNS = [
  'condominios.id', 'condominios.numero_moradores', 'condominios.sindico_responsavel',
  'blocos.id', 'blocos.id_condominio',
  'usuarios.id', 'usuarios.id_condominio', 'usuarios.id_bloco', 'usuarios.tentativas_validacao',
  'gestores_condominios.id', 'gestores_condominios.usuario_id', 'gestores_condominios.condominio_id', 'gestores_condominios.bloco_id',
  'pedidos_sindico.id', 'pedidos_sindico.usuario_id', 'pedidos_sindico.condominio_id',
  'encomendas.id', 'encomendas.id_condominio', 'encomendas.id_morador', 'encomendas.registrado_por'
];

const REQUIRED_BASE_FKS = [
  ['blocos', 'id_condominio', 'condominios', 'id'],
  ['usuarios', 'id_condominio', 'condominios', 'id'],
  ['usuarios', 'id_bloco', 'blocos', 'id'],
  ['gestores_condominios', 'usuario_id', 'usuarios', 'id'],
  ['gestores_condominios', 'condominio_id', 'condominios', 'id'],
  ['pedidos_sindico', 'usuario_id', 'usuarios', 'id'],
  ['pedidos_sindico', 'condominio_id', 'condominios', 'id']
];

const REQUIRED_BASE_DELETE_RULES = [
  ['blocos', 'fk_bloco_condominio', 'RESTRICT'],
  ['usuarios', 'fk_usuario_condominio', 'RESTRICT'],
  ['usuarios', 'fk_usuario_bloco_condominio', 'RESTRICT'],
  ['gestores_condominios', 'fk_gestor_usuario', 'CASCADE'],
  ['gestores_condominios', 'fk_gestor_condominio', 'RESTRICT'],
  ['gestores_condominios', 'fk_gestor_bloco_condominio', 'RESTRICT'],
  ['pedidos_sindico', 'fk_pedido_condominio', 'RESTRICT']
];

const REQUIRED_ENCOMENDA_DELETE_RULES = [
  ['encomendas', 'fk_encomenda_condominio', 'RESTRICT'],
  ['encomendas', 'fk_encomenda_morador', 'RESTRICT'],
  ['encomendas', 'fk_encomenda_registrador', 'SET NULL'],
  ['encomendas', 'fk_encomenda_morador_condominio', 'RESTRICT']
];

const REQUIRED_BLOCK_CONSISTENCY_FKS = [
  { name: 'fk_usuario_bloco_condominio', table: 'usuarios', pairs: [['id_bloco', 'blocos', 'id'], ['id_condominio', 'blocos', 'id_condominio']] },
  { name: 'fk_gestor_bloco_condominio', table: 'gestores_condominios', pairs: [['bloco_id', 'blocos', 'id'], ['condominio_id', 'blocos', 'id_condominio']] }
];

const REQUIRED_ENCOMENDA_FKS = [
  ['encomendas', 'id_condominio', 'condominios', 'id'],
  ['encomendas', 'id_morador', 'usuarios', 'id'],
  ['encomendas', 'registrado_por', 'usuarios', 'id']
];
const REQUIRED_ENCOMENDA_COMPOSITE_FK = 'fk_encomenda_morador_condominio';

const EXPECTED_PROFILES = ['ADMIN_PLATAFORMA', 'USUARIO', 'CANDIDATO', 'SINDICO', 'MORADOR', 'ADMIN'];

const TEST_USERS = [
  { email: 'sindico.flores@morada.com', nomeCondominio: 'Residencial Solar das Flores', perfil: 'SINDICO' },
  { email: 'mariana.flores@morada.com', nomeCondominio: 'Residencial Solar das Flores', perfil: 'MORADOR', bloco: 'Bloco A', unidade: '101' },
  { email: 'rodrigo.flores@morada.com', nomeCondominio: 'Residencial Solar das Flores', perfil: 'MORADOR', bloco: 'Bloco B', unidade: '202' },
  { email: 'sindica.vale@morada.com', nomeCondominio: 'Residencial Vista do Vale', perfil: 'SINDICO' },
  { email: 'lucas.vale@morada.com', nomeCondominio: 'Residencial Vista do Vale', perfil: 'MORADOR', bloco: 'Bloco 1', unidade: '301' },
  { email: 'camila.vale@morada.com', nomeCondominio: 'Residencial Vista do Vale', perfil: 'MORADOR', bloco: 'Bloco 2', unidade: '402' }
];

function analyzeSchema({ tables = [], columns = [], foreignKeys = [], profiles = [], testUsers = [], dataConflicts = [], compositeEncomendaFk = false } = {}) {
  const tableNames = new Set(tables.map((row) => row.TABLE_NAME || row.table_name || row));
  const columnNames = new Set(columns.map((row) => `${row.TABLE_NAME || row.table_name}.${row.COLUMN_NAME || row.column_name}`));
  const columnTypes = new Map(columns.map((row) => [
    `${row.TABLE_NAME || row.table_name}.${row.COLUMN_NAME || row.column_name}`,
    String(row.COLUMN_TYPE || row.column_type || '').toLowerCase()
  ]));
  const foreignKeySet = new Set(foreignKeys.map((row) => [
    row.TABLE_NAME || row.table_name,
    row.COLUMN_NAME || row.column_name,
    row.REFERENCED_TABLE_NAME || row.referenced_table_name,
    row.REFERENCED_COLUMN_NAME || row.referenced_column_name
  ].join('.')));
  const namedForeignKeys = new Map();
  const foreignKeyRules = new Map();
  for (const row of foreignKeys) {
    const table = row.TABLE_NAME || row.table_name;
    const name = row.CONSTRAINT_NAME || row.constraint_name;
    if (!table || !name) continue;
    const key = `${table}.${name}`;
    const set = namedForeignKeys.get(key) || new Set();
    set.add([row.COLUMN_NAME || row.column_name, row.REFERENCED_TABLE_NAME || row.referenced_table_name, row.REFERENCED_COLUMN_NAME || row.referenced_column_name].join('.'));
    namedForeignKeys.set(key, set);
    const deleteRule = row.DELETE_RULE || row.delete_rule;
    if (deleteRule) {
      const rules = foreignKeyRules.get(key) || new Set();
      rules.add(deleteRule.toUpperCase());
      foreignKeyRules.set(key, rules);
    }
  }

  const missingBaseTables = Object.keys(REQUIRED_BASE_COLUMNS).filter((table) => !tableNames.has(table));
  const missingBaseColumns = Object.entries(REQUIRED_BASE_COLUMNS).flatMap(([table, names]) =>
    names.filter((name) => tableNames.has(table) && !columnNames.has(`${table}.${name}`)).map((name) => `${table}.${name}`)
  );
  const missingEncomendaTable = !tableNames.has('encomendas');
  const missingEncomendaColumns = Object.entries(REQUIRED_ENCOMENDA_COLUMNS).flatMap(([table, names]) =>
    names.filter((name) => tableNames.has(table) && !columnNames.has(`${table}.${name}`)).map((name) => `${table}.${name}`)
  );
  const mismatchedIntColumns = REQUIRED_INT_COLUMNS.filter((column) => {
    if (!columnTypes.has(column) || !columnTypes.get(column)) return false;
    return !/^int(?:\(\d+\))?(?:\s+signed)?$/.test(columnTypes.get(column));
  });
  const missingBaseForeignKeys = REQUIRED_BASE_FKS.filter((fk) => !foreignKeySet.has(fk.join('.'))).map((fk) => fk.join('.'));
  const missingBaseDeleteRules = REQUIRED_BASE_DELETE_RULES.filter(([table, name, expected]) => {
    const actual = foreignKeyRules.get(`${table}.${name}`) || new Set();
    return actual.size !== 1 || !actual.has(expected);
  }).map(([, name, expected]) => `${name}:${expected}`);
  const missingEncomendaDeleteRules = REQUIRED_ENCOMENDA_DELETE_RULES.filter(([table, name, expected]) => {
    const actual = foreignKeyRules.get(`${table}.${name}`) || new Set();
    return actual.size !== 1 || !actual.has(expected);
  }).map(([, name, expected]) => `${name}:${expected}`);
  const missingBlockConsistencyFks = REQUIRED_BLOCK_CONSISTENCY_FKS.filter(({ name, table, pairs }) => {
    const actual = namedForeignKeys.get(`${table}.${name}`) || new Set();
    return pairs.some(([column, referencedTable, referencedColumn]) => !actual.has(`${column}.${referencedTable}.${referencedColumn}`));
  }).map(({ name }) => name);
  const missingEncomendaForeignKeys = REQUIRED_ENCOMENDA_FKS.filter((fk) => !foreignKeySet.has(fk.join('.'))).map((fk) => fk.join('.'));
  const missingEncomendaCompositeFk = !compositeEncomendaFk;
  const missingProfiles = EXPECTED_PROFILES.filter((profile) => !profiles.includes(profile));
  const unexpectedProfiles = profiles.filter((profile) => !EXPECTED_PROFILES.includes(profile));

  const usersByEmail = new Map(testUsers.map((user) => [user.email, user]));
  const missingTestUsers = TEST_USERS.filter((expected) => !usersByEmail.has(expected.email)).map((user) => user.email);
  const conflictingTestUsers = TEST_USERS.flatMap((expected) => {
    const actual = usersByEmail.get(expected.email);
    if (!actual) return [];
    const conflicts = [];
    if (actual.perfil !== expected.perfil) conflicts.push(`${expected.email}:perfil`);
    if (actual.condominio_nome && actual.condominio_nome !== expected.nomeCondominio) conflicts.push(`${expected.email}:condominio`);
    if (expected.bloco && actual.bloco_nome && actual.bloco_nome !== expected.bloco) conflicts.push(`${expected.email}:bloco`);
    if (expected.unidade && actual.unidade != null && String(actual.unidade) !== expected.unidade) conflicts.push(`${expected.email}:unidade`);
    return conflicts;
  });

  const baseReady = missingBaseTables.length === 0 && missingBaseColumns.length === 0 &&
    mismatchedIntColumns.filter((column) => !column.startsWith('encomendas.')).length === 0 &&
    missingBaseForeignKeys.length === 0 && missingBaseDeleteRules.length === 0 && missingBlockConsistencyFks.length === 0 && missingProfiles.length === 0 && unexpectedProfiles.length === 0 &&
    dataConflicts.length === 0;
  const encomendasReady = baseReady && !missingEncomendaTable && missingEncomendaColumns.length === 0 &&
    mismatchedIntColumns.filter((column) => column.startsWith('encomendas.')).length === 0 &&
    missingEncomendaForeignKeys.length === 0 && missingEncomendaDeleteRules.length === 0 && !missingEncomendaCompositeFk;

  return {
    baseReady,
    encomendasReady,
    missingBaseTables,
    missingBaseColumns,
    missingBaseForeignKeys,
    missingBaseDeleteRules,
    missingBlockConsistencyFks,
    missingProfiles,
    unexpectedProfiles,
    missingEncomendaTable,
    missingEncomendaColumns,
    mismatchedIntColumns,
    missingEncomendaForeignKeys,
    missingEncomendaDeleteRules,
    missingEncomendaCompositeFk,
    missingTestUsers,
    conflictingTestUsers,
    dataConflicts
  };
}

module.exports = {
  analyzeSchema,
  REQUIRED_BASE_COLUMNS,
  REQUIRED_ENCOMENDA_COLUMNS,
  REQUIRED_INT_COLUMNS,
  REQUIRED_BLOCK_CONSISTENCY_FKS,
  REQUIRED_BASE_DELETE_RULES,
  REQUIRED_ENCOMENDA_DELETE_RULES,
  TEST_USERS,
  REQUIRED_ENCOMENDA_COMPOSITE_FK
};
