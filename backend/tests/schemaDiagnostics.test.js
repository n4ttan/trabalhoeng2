const { analyzeSchema } = require('../src/modules/encomendas/schemaDiagnostics');

const tables = ['condominios', 'blocos', 'usuarios', 'gestores_condominios', 'pedidos_sindico', 'encomendas']
  .map((TABLE_NAME) => ({ TABLE_NAME }));
const columns = Object.entries({
  condominios: ['id', 'nome', 'numero_moradores', 'sindico_responsavel'],
  blocos: ['id', 'nome', 'id_condominio'],
  usuarios: ['id', 'nome', 'email', 'perfil', 'id_condominio', 'id_bloco', 'bloco', 'unidade', 'status_cadastro', 'tentativas_validacao'],
  gestores_condominios: ['id', 'usuario_id', 'condominio_id', 'bloco_id'],
  pedidos_sindico: ['id', 'usuario_id', 'condominio_id', 'deferido'],
  encomendas: ['id', 'id_condominio', 'id_morador', 'transportadora', 'codigo_rastreio', 'descricao', 'recebida_em', 'status', 'retirada_por', 'retirada_em', 'registrado_por', 'criado_em']
}).flatMap(([TABLE_NAME, names]) => names.map((COLUMN_NAME) => ({
  TABLE_NAME,
  COLUMN_NAME,
  COLUMN_TYPE: ['id', 'id_condominio', 'id_bloco', 'id_morador', 'registrado_por', 'usuario_id', 'condominio_id', 'bloco_id', 'numero_moradores', 'sindico_responsavel', 'tentativas_validacao'].includes(COLUMN_NAME)
    ? 'int'
    : 'varchar(255)'
})));
const foreignKeys = [
  ['blocos', 'id_condominio', 'condominios', 'id'],
  ['usuarios', 'id_condominio', 'condominios', 'id'],
  ['usuarios', 'id_bloco', 'blocos', 'id'],
  ['usuarios', 'id_condominio', 'blocos', 'id_condominio'],
  ['gestores_condominios', 'usuario_id', 'usuarios', 'id'],
  ['gestores_condominios', 'condominio_id', 'condominios', 'id'],
  ['gestores_condominios', 'bloco_id', 'blocos', 'id'],
  ['gestores_condominios', 'condominio_id', 'blocos', 'id_condominio'],
  ['pedidos_sindico', 'usuario_id', 'usuarios', 'id'],
  ['pedidos_sindico', 'condominio_id', 'condominios', 'id'],
  ['encomendas', 'id_condominio', 'condominios', 'id'],
  ['encomendas', 'id_morador', 'usuarios', 'id'],
  ['encomendas', 'registrado_por', 'usuarios', 'id'],
  ['encomendas', 'id_morador', 'usuarios', 'id_condominio']
].map(([TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME]) => {
  const signature = `${TABLE_NAME}.${COLUMN_NAME}.${REFERENCED_TABLE_NAME}.${REFERENCED_COLUMN_NAME}`;
  const names = {
    'blocos.id_condominio.condominios.id': 'fk_bloco_condominio',
    'usuarios.id_condominio.condominios.id': 'fk_usuario_condominio',
    'usuarios.id_bloco.blocos.id': 'fk_usuario_bloco_condominio',
    'usuarios.id_condominio.blocos.id_condominio': 'fk_usuario_bloco_condominio',
    'gestores_condominios.usuario_id.usuarios.id': 'fk_gestor_usuario',
    'gestores_condominios.condominio_id.condominios.id': 'fk_gestor_condominio',
    'gestores_condominios.bloco_id.blocos.id': 'fk_gestor_bloco_condominio',
    'gestores_condominios.condominio_id.blocos.id_condominio': 'fk_gestor_bloco_condominio',
    'pedidos_sindico.usuario_id.usuarios.id': 'fk_pedido_usuario',
    'pedidos_sindico.condominio_id.condominios.id': 'fk_pedido_condominio',
    'encomendas.id_condominio.condominios.id': 'fk_encomenda_condominio',
    'encomendas.id_morador.usuarios.id': 'fk_encomenda_morador',
    'encomendas.registrado_por.usuarios.id': 'fk_encomenda_registrador',
    'encomendas.id_morador.usuarios.id_condominio': 'fk_encomenda_morador_condominio',
    'encomendas.id_condominio.usuarios.id_condominio': 'fk_encomenda_morador_condominio'
  };
  const CONSTRAINT_NAME = names[signature] || `${TABLE_NAME}_${COLUMN_NAME}`;
  const rules = {
    fk_bloco_condominio: 'RESTRICT',
    fk_usuario_condominio: 'RESTRICT',
    fk_usuario_bloco_condominio: 'RESTRICT',
    fk_gestor_usuario: 'CASCADE',
    fk_gestor_condominio: 'RESTRICT',
    fk_gestor_bloco_condominio: 'RESTRICT',
    fk_pedido_condominio: 'RESTRICT',
    fk_encomenda_condominio: 'RESTRICT',
    fk_encomenda_morador: 'RESTRICT',
    fk_encomenda_registrador: 'SET NULL',
    fk_encomenda_morador_condominio: 'RESTRICT'
  };
  return { TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME, CONSTRAINT_NAME, DELETE_RULE: rules[CONSTRAINT_NAME] || 'CASCADE' };
});
const profiles = ['ADMIN_PLATAFORMA', 'USUARIO', 'CANDIDATO', 'SINDICO', 'MORADOR', 'ADMIN'];

describe('diagnóstico do esquema de encomendas', () => {
  test('considera o esquema pronto quando tabelas, campos, perfis e FKs existem', () => {
    const resultado = analyzeSchema({ tables, columns, foreignKeys, profiles, compositeEncomendaFk: true });
    expect(resultado.baseReady).toBe(true);
    expect(resultado.encomendasReady).toBe(true);
  });

  test('indica as estruturas ausentes no esquema atualmente configurado', () => {
    const resultado = analyzeSchema({
      tables: [{ TABLE_NAME: 'usuarios' }, { TABLE_NAME: 'pedidos_sindico' }],
      columns: [
        { TABLE_NAME: 'usuarios', COLUMN_NAME: 'id' },
        { TABLE_NAME: 'usuarios', COLUMN_NAME: 'perfil' },
        { TABLE_NAME: 'pedidos_sindico', COLUMN_NAME: 'usuario_id' }
      ],
      profiles: ['ADMIN_PLATAFORMA', 'CANDIDATO', 'SINDICO', 'MORADOR']
    });
    expect(resultado.missingBaseTables).toContain('condominios');
    expect(resultado.missingBaseColumns).toContain('usuarios.id_condominio');
    expect(resultado.missingProfiles).toEqual(['USUARIO', 'ADMIN']);
    expect(resultado.baseReady).toBe(false);
  });

  test('detecta usuário de teste com vínculo incompatível sem sugerir alterá-lo', () => {
    const resultado = analyzeSchema({ tables, columns, foreignKeys, profiles, compositeEncomendaFk: true, testUsers: [{
      email: 'lucas.vale@morada.com',
      perfil: 'MORADOR',
      condominio_nome: 'Residencial Solar das Flores',
      bloco_nome: 'Bloco 1',
      unidade: '301'
    }] });
    expect(resultado.conflictingTestUsers).toContain('lucas.vale@morada.com:condominio');
    expect(resultado.conflictingTestUsers).not.toEqual(expect.arrayContaining(['lucas.vale@morada.com:perfil']));
  });

  test('registra como ausentes as contas de teste sem tratá-las como erro de esquema', () => {
    const resultado = analyzeSchema({ tables, columns, foreignKeys, profiles, compositeEncomendaFk: true });
    expect(resultado.missingTestUsers).toContain('sindica.vale@morada.com');
    expect(resultado.baseReady).toBe(true);
  });

  test('bloqueia a prontidão quando há perfil desconhecido ou associação inconsistente', () => {
    const resultado = analyzeSchema({
      tables,
      columns,
      foreignKeys,
      profiles: [...profiles, 'PERFIL_DESCONHECIDO'],
      compositeEncomendaFk: true,
      dataConflicts: ['usuarios.id=4:bloco-fora-do-condominio']
    });
    expect(resultado.unexpectedProfiles).toEqual(['PERFIL_DESCONHECIDO']);
    expect(resultado.baseReady).toBe(false);
  });

  test('não considera encomendas isoladas sem a chave estrangeira composta', () => {
    const resultado = analyzeSchema({ tables, columns, foreignKeys, profiles });
    expect(resultado.missingEncomendaCompositeFk).toBe(true);
    expect(resultado.encomendasReady).toBe(false);
  });

  test('exige vínculo composto que impeça usuário ou gestor com bloco de outro condomínio', () => {
    const semComposto = foreignKeys.filter((fk) => !['fk_usuario_bloco_condominio', 'fk_gestor_bloco_condominio'].includes(fk.CONSTRAINT_NAME));
    const resultado = analyzeSchema({ tables, columns, foreignKeys: semComposto, profiles, compositeEncomendaFk: true });
    expect(resultado.missingBlockConsistencyFks).toEqual(['fk_usuario_bloco_condominio', 'fk_gestor_bloco_condominio']);
    expect(resultado.baseReady).toBe(false);
  });

  test('detecta regras ON DELETE permissivas em FKs existentes', () => {
    const comCascadeIndevido = foreignKeys.map((fk) =>
      fk.CONSTRAINT_NAME === 'fk_gestor_condominio' ? { ...fk, DELETE_RULE: 'CASCADE' } : fk
    );
    const resultado = analyzeSchema({ tables, columns, foreignKeys: comCascadeIndevido, profiles, compositeEncomendaFk: true });
    expect(resultado.missingBaseDeleteRules).toContain('fk_gestor_condominio:RESTRICT');
    expect(resultado.baseReady).toBe(false);
  });

  test('rejeita tipos incompatíveis nos campos que participam das FKs', () => {
    const tipoIncompativel = columns.map((column) =>
      column.TABLE_NAME === 'usuarios' && column.COLUMN_NAME === 'id_condominio'
        ? { ...column, COLUMN_TYPE: 'varchar(20)' }
        : column
    );
    const resultado = analyzeSchema({ tables, columns: tipoIncompativel, foreignKeys, profiles, compositeEncomendaFk: true });
    expect(resultado.mismatchedIntColumns).toContain('usuarios.id_condominio');
    expect(resultado.baseReady).toBe(false);
  });
});
