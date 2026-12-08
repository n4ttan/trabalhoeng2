const fs = require('fs');
const path = require('path');
const { spawnSync } = require('node:child_process');

const sqlFile = (file) => path.join(__dirname, '../../database', file);
const migration001 = sqlFile('migrations/001_reconciliar_base_condominios.sql');
const migration002 = sqlFile('migrations/002_tabelas_areas_existentes.sql');
const migration011 = sqlFile('migrations/011_encomendas_fk_condominio.sql');
const encomendasSql = sqlFile('10_encomendas.sql');
const { seed } = require('../scripts/seed_encomendas_dev');

describe('SQL incremental e compatibilidade de Encomendas (análise estática)', () => {
  test.each([migration001, migration011, encomendasSql])('%s não seleciona banco nem contém DDL destrutivo explícito', (file) => {
    const sql = fs.readFileSync(file, 'utf8');
    expect(sql).not.toMatch(/\b(DROP\s+(DATABASE|TABLE)|TRUNCATE)\b/i);
    expect(sql).not.toMatch(/\bDELETE\s+FROM\b/i);
    expect(sql).not.toMatch(/^\s*USE\s+/im);
  });

  test('001 não associa nem cria dados para usuários existentes', () => {
    const sql = fs.readFileSync(migration001, 'utf8');
    expect(sql.indexOf('PREPARE preflight')).toBeLessThan(sql.indexOf('CREATE TABLE IF NOT EXISTS condominios'));
    expect(sql).toMatch(/missing_base_table/);
    expect(sql).toMatch(/missing_legacy_column/);
    expect(sql).toMatch(/incompatible_legacy_column/);
    expect(sql).toMatch(/__morada_incompatible_legacy_column__/);
    expect(sql).toMatch(/ADD COLUMN id_condominio INT NULL/i);
    expect(sql).toMatch(/ADD COLUMN id_bloco INT NULL/i);
    expect(sql).toMatch(/ADD COLUMN condominio_id INT NULL/i);
    expect(sql).not.toMatch(/INSERT\s+INTO\s+(usuarios|gestores_condominios)\b/i);
    expect(sql).not.toMatch(/INSERT\s+INTO\s+(condominios|blocos)\b/i);
    expect(sql).toMatch(/fk_usuario_bloco_condominio/);
    expect(sql).toMatch(/fk_gestor_bloco_condominio/);
    expect(sql).toMatch(/ON DELETE RESTRICT/i);
  });

  test('tabela de encomendas preserva histórico ao impedir exclusão do condomínio ou destinatário', () => {
    const sql = fs.readFileSync(encomendasSql, 'utf8');
    expect(sql).toMatch(/fk_encomenda_condominio[\s\S]*?ON DELETE RESTRICT/i);
    expect(sql).toMatch(/fk_encomenda_morador[\s\S]*?ON DELETE RESTRICT/i);
    expect(sql).toMatch(/fk_encomenda_registrador[\s\S]*?ON DELETE SET NULL/i);
    expect(sql).toMatch(/id_condominio INT NOT NULL/);
    expect(sql).toMatch(/id_morador INT NOT NULL/);
  });

  test('011 exige coincidência entre destinatário e condomínio sem cascata de exclusão', () => {
    const sql = fs.readFileSync(migration011, 'utf8');
    expect(sql.indexOf('SET @wrong_delete_rule')).toBeLessThan(sql.indexOf('ALTER TABLE encomendas'));
    expect(sql).toMatch(/FOREIGN KEY \(id_morador, id_condominio\) REFERENCES usuarios\(id, id_condominio\) ON DELETE RESTRICT/i);
  });

  test('002 é somente analisada e permanece fora da ordem de implantação de Encomendas', () => {
    const sql = fs.readFileSync(migration002, 'utf8');
    expect(sql).not.toMatch(/\b(DROP\s+(DATABASE|TABLE)|TRUNCATE|DELETE\s+FROM)\b/i);
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS reservas_churrasqueira/i);
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS reunioes/i);
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS reservas_salao/i);
  });

  test('seed não executável recusa chamada sem contexto do runner antes de consultar o banco', async () => {
    const connection = { query: jest.fn(), execute: jest.fn() };
    await expect(seed(connection)).rejects.toThrow('só pode ser chamado pelo runner isolado');
    expect(connection.query).not.toHaveBeenCalled();
    expect(connection.execute).not.toHaveBeenCalled();
  });

  test.each([
    path.join(__dirname, '../scripts/seed_encomendas_dev.js'),
    path.join(__dirname, '../scripts/criar_usuario_teste_morada.js'),
    path.join(__dirname, '../scripts/criar_usuarios_vista_vale.js')
  ])('%s recusa execução direta contra o banco configurado', (script) => {
    const resultado = spawnSync(process.execPath, [script], {
      cwd: path.join(__dirname, '..'),
      encoding: 'utf8',
      env: { ...process.env, DB_NAME: 'condominio', MORADA_ISOLATED_DB: '0' }
    });
    expect(resultado.status).toBe(1);
    expect(`${resultado.stdout}\n${resultado.stderr}`).toMatch(/Recusado|não é executável diretamente|nao e executavel diretamente/i);
  });
});
