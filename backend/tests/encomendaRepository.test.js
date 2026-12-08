jest.mock('../src/repositories/database', () => ({ query: jest.fn() }));

const connection = require('../src/repositories/database');
const repository = require('../src/modules/encomendas/encomendaRepository');

beforeEach(() => jest.resetAllMocks());

describe('encomendaRepository authorization scopes', () => {
  test('loads the authenticated manager associations from gestores_condominios', async () => {
    connection.query.mockImplementation((sql, params, callback) => callback(null, []));

    await repository.listarGerenciamentosSindico(40);

    expect(connection.query.mock.calls[0][0]).toContain('FROM gestores_condominios g');
    expect(connection.query.mock.calls[0][0]).toContain('WHERE g.usuario_id = ?');
    expect(connection.query.mock.calls[0][1]).toEqual([40]);
  });

  test('admin creation rechecks recipient profile, approval, and condo in the INSERT statement', async () => {
    connection.query.mockImplementation((sql, params, callback) => callback(null, { affectedRows: 1, insertId: 92 }));
    const dados = {
      id_condominio: 12, id_morador: 8, transportadora: 'Correios',
      codigo_rastreio: null, descricao: 'Caixa', recebida_em: null, registrado_por: 2
    };

    await expect(repository.criar(dados)).resolves.toBe(92);

    const [sql, params] = connection.query.mock.calls[0];
    expect(sql).toContain('INSERT INTO encomendas');
    expect(sql).toContain("u.perfil = 'MORADOR'");
    expect(sql).toContain("u.status_cadastro = 'APROVADO'");
    expect(sql).toContain('u.id_condominio = ?');
    expect(params).toEqual([12, 'Correios', null, 'Caixa', null, 2, 8, 12]);
  });

  test('filters parcel lists by authorized condos, blocks, and current association', async () => {
    connection.query.mockImplementation((sql, params, callback) => callback(null, []));
    const scope = {
      gestorId: 40,
      escoposCondominio: [
        { id_condominio: 12, todosBlocos: false, blocoIds: [3, 4] },
        { id_condominio: 13, todosBlocos: true, blocoIds: [] }
      ]
    };

    await repository.listar(scope);

    const [sql, params] = connection.query.mock.calls[0];
    expect(sql).toContain('FROM gestores_condominios gc');
    expect(sql).toContain('u.id_bloco IN (?, ?)');
    expect(params).toEqual([40, 12, 3, 4, 13]);
  });

  test('filters residents by current manager association and assigned blocks', async () => {
    connection.query.mockImplementation((sql, params, callback) => callback(null, []));

    await repository.listarMoradoresGerenciados(12, 'Ana', 40, {
      todosBlocos: false,
      blocoIds: [3]
    });

    const [sql, params] = connection.query.mock.calls[0];
    expect(sql).toContain("perfil = 'MORADOR'");
    expect(sql).toContain("status_cadastro = 'APROVADO'");
    expect(sql).toContain('FROM gestores_condominios gc');
    expect(sql).toContain('id_bloco IN (?)');
    expect(params).toEqual([12, 40, 3, '%Ana%']);
  });

  test('scoped detail query does not return an order outside the manager associations', async () => {
    connection.query.mockImplementation((sql, params, callback) => callback(null, []));

    await repository.buscarPorIdSindico(88, 40);

    const [sql, params] = connection.query.mock.calls[0];
    expect(sql).toContain('e.id = ? AND EXISTS');
    expect(sql).toContain('gc.condominio_id = e.id_condominio');
    expect(sql).toContain('gc.bloco_id = u.id_bloco');
    expect(params).toEqual([88, 40]);
  });

  test('resident detail query is constrained by owner and token condominium', async () => {
    connection.query.mockImplementation((sql, params, callback) => callback(null, []));

    await repository.buscarPorIdMorador(88, 25, 12);

    const [sql, params] = connection.query.mock.calls[0];
    expect(sql).toContain('WHERE e.id = ? AND e.id_morador = ? AND e.id_condominio = ?');
    expect(params).toEqual([88, 25, 12]);
  });

  test('scoped creation rechecks recipient approval, condo, and manager block atomically', async () => {
    connection.query.mockImplementation((sql, params, callback) => callback(null, { affectedRows: 1, insertId: 91 }));
    const dados = {
      id_condominio: 12, id_morador: 8, transportadora: 'Correios',
      codigo_rastreio: null, descricao: 'Caixa', recebida_em: null, registrado_por: 40
    };

    await expect(repository.criarComoSindico(dados, 40)).resolves.toBe(91);

    const [sql, params] = connection.query.mock.calls[0];
    expect(sql).toContain('INSERT INTO encomendas');
    expect(sql).toContain("u.status_cadastro = 'APROVADO'");
    expect(sql).toContain('FROM gestores_condominios gc');
    expect(params).toEqual([12, 'Correios', null, 'Caixa', null, 40, 8, 12, 40]);
  });

  test('withdrawal update remains pending-only and checks current condo/block association', async () => {
    connection.query.mockImplementation((sql, params, callback) => callback(null, { affectedRows: 1 }));

    await expect(repository.retirarComoSindico(88, 12, 'Beatriz', 40)).resolves.toBe(true);

    const [sql, params] = connection.query.mock.calls[0];
    expect(sql).toContain("e.status = 'AGUARDANDO_RETIRADA'");
    expect(sql).toContain('FROM gestores_condominios gc');
    expect(sql).toContain('gc.condominio_id = e.id_condominio');
    expect(params).toEqual(['Beatriz', 88, 12, 40]);
  });

  test('resident withdrawal update is owner-scoped and pending-only', async () => {
    connection.query.mockImplementation((sql, params, callback) => callback(null, { affectedRows: 1 }));

    await expect(repository.retirarComoMorador(88, 25, 12, 'Morador')).resolves.toBe(true);

    const [sql, params] = connection.query.mock.calls[0];
    expect(sql).toContain('id_morador = ? AND id_condominio = ?');
    expect(sql).toContain("status = 'AGUARDANDO_RETIRADA'");
    expect(params).toEqual(['Morador', 88, 25, 12]);
  });
});
