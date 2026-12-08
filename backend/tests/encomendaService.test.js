jest.mock('../src/modules/encomendas/encomendaRepository', () => ({
  listar: jest.fn(),
  resumir: jest.fn(),
  listarMoradores: jest.fn(),
  listarMoradoresGerenciados: jest.fn(),
  listarGerenciamentosSindico: jest.fn(),
  buscarMoradorAprovado: jest.fn(),
  buscarPorId: jest.fn(),
  buscarPorIdMorador: jest.fn(),
  buscarPorIdSindico: jest.fn(),
  criar: jest.fn(),
  criarComoSindico: jest.fn(),
  retirar: jest.fn(),
  retirarComoMorador: jest.fn(),
  retirarComoSindico: jest.fn()
}));
jest.mock('../src/socket', () => ({ getIO: jest.fn() }));

const repository = require('../src/modules/encomendas/encomendaRepository');
const service = require('../src/modules/encomendas/encomendaService');
const { getIO } = require('../src/socket');

const sindico = { id: 4, perfil: 'SINDICO', id_condominio: 12 };
const morador = { id: 8, perfil: 'MORADOR', id_condominio: 12 };
const encomenda = { id: 33, id_morador: 8, id_condominio: 12, status: 'AGUARDANDO_RETIRADA' };

beforeEach(() => {
  jest.resetAllMocks();
  getIO.mockReturnValue(null);
  repository.listarGerenciamentosSindico.mockResolvedValue([{ condominio_id: 12, bloco_id: null }]);
});

describe('encomendaService', () => {
  test('morador confirma apenas a própria retirada usando nome do cadastro', async () => {
    repository.buscarPorIdMorador.mockResolvedValue({ ...encomenda, morador_nome: 'Lucas Morador' });
    repository.retirarComoMorador.mockResolvedValue(true);

    await expect(service.retirar(morador, 33, { retirada_por: 'Nome adulterado' }))
      .resolves.toEqual({ mensagem: 'Retirada registrada com sucesso.' });
    expect(repository.buscarPorIdMorador).toHaveBeenCalledWith(33, 8, 12);
    expect(repository.retirarComoMorador).toHaveBeenCalledWith(33, 8, 12, 'Lucas Morador');
  });

  test('morador recebe conflito se a encomenda já foi retirada', async () => {
    repository.buscarPorIdMorador.mockResolvedValue({ ...encomenda, status: 'RETIRADA', morador_nome: 'Lucas' });
    await expect(service.retirar(morador, 33)).rejects.toMatchObject({ status: 409 });
    expect(repository.retirarComoMorador).not.toHaveBeenCalled();
  });

  test('cadastra encomenda para morador aprovado do condomínio e grava o usuário responsável', async () => {
    repository.buscarMoradorAprovado.mockResolvedValue({ id: 8 });
    repository.criarComoSindico.mockResolvedValue(33);
    await expect(service.criar(sindico, {
      id_condominio: 12, id_morador: 8, transportadora: 'Correios', descricao: 'Pacote'
    })).resolves.toEqual({ id: 33, status: 'AGUARDANDO_RETIRADA' });
    expect(repository.criarComoSindico).toHaveBeenCalledWith(expect.objectContaining({ id_condominio: 12, id_morador: 8, registrado_por: 4 }), 4);
  });

  test('avisa em tempo real somente o morador destinatário', async () => {
    repository.listarGerenciamentosSindico.mockResolvedValue([{ condominio_id: 12, bloco_id: 9 }]);
    repository.buscarMoradorAprovado.mockResolvedValue({ id: 8, id_bloco: 9 });
    repository.criarComoSindico.mockResolvedValue(71);
    const emit = jest.fn();
    const room = { emit };
    const to = jest.fn(() => room);
    getIO.mockReturnValue({ to });

    await service.criar(sindico, {
      id_condominio: 12, id_morador: 8, transportadora: 'Correios', descricao: 'Pacote'
    });

    expect(to).toHaveBeenCalledWith('usuario:8');
    expect(emit).toHaveBeenCalledWith('nova_notificacao', expect.objectContaining({
      tipo: 'ENCOMENDA', encomenda_id: 71, destinatario_id: 8
    }));
  });

  test('recusa destinatário de outro condomínio', async () => {
    repository.buscarMoradorAprovado.mockResolvedValue(null);
    await expect(service.criar(sindico, {
      id_condominio: 12, id_morador: 99, transportadora: 'Correios', descricao: 'Pacote'
    })).rejects.toMatchObject({ status: 400 });
    expect(repository.criarComoSindico).not.toHaveBeenCalled();
  });

  test('morador consulta somente suas encomendas e seus filtros', async () => {
    repository.listar.mockResolvedValue([]);
    repository.resumir.mockResolvedValue({ total: 0, aguardando: 0, retiradas: 0 });
    await service.listar(morador, { id_condominio: 91, status: 'RETIRADA', morador: 'Lucas' });
    expect(repository.listar).toHaveBeenCalledWith({
      id_condominio: 12, id_morador: 8, status: 'RETIRADA', morador: 'Lucas'
    });
  });

  test('síndico lista somente o condomínio do token e pesquisa/filtros chegam ao repositório', async () => {
    repository.listar.mockResolvedValue([]);
    repository.resumir.mockResolvedValue({ total: 0, aguardando: 0, retiradas: 0 });
    await service.listar(sindico, { id_condominio: 12, status: 'AGUARDANDO_RETIRADA', morador: 'Camila' });
    expect(repository.listar).toHaveBeenCalledWith({
      id_condominio: 12,
      status: 'AGUARDANDO_RETIRADA',
      morador: 'Camila',
      gestorId: 4,
      escoposCondominio: [{ id_condominio: 12, todosBlocos: true, blocoIds: [] }]
    });
    await expect(service.listar(sindico, { id_condominio: 13 })).rejects.toMatchObject({ status: 403 });
  });

  test('morador não consulta encomenda de outra pessoa', async () => {
    repository.buscarPorIdMorador.mockResolvedValue(null);
    await expect(service.buscarPorId(morador, 33)).rejects.toMatchObject({ status: 404 });
    expect(repository.buscarPorIdMorador).toHaveBeenCalledWith(33, 8, 12);
  });

  test('síndico não consulta encomenda de outro condomínio', async () => {
    repository.buscarPorIdSindico.mockResolvedValue(null);
    await expect(service.buscarPorId(sindico, 33)).rejects.toMatchObject({ status: 404 });
  });

  test('síndico não cadastra em outro condomínio', async () => {
    await expect(service.criar(sindico, {
      id_condominio: 13, id_morador: 8, transportadora: 'Correios', descricao: 'Pacote'
    })).rejects.toMatchObject({ status: 403 });
    expect(repository.buscarMoradorAprovado).not.toHaveBeenCalled();
  });

  test('registra retirada uma única vez e recusa duplicidade', async () => {
    repository.buscarPorIdSindico.mockResolvedValue(encomenda);
    repository.retirarComoSindico.mockResolvedValue(true);
    await expect(service.retirar(sindico, 33, { retirada_por: 'João' })).resolves.toMatchObject({ mensagem: expect.any(String) });
    repository.buscarPorIdSindico.mockResolvedValue({ ...encomenda, status: 'RETIRADA' });
    await expect(service.retirar(sindico, 33, { retirada_por: 'João' })).rejects.toMatchObject({ status: 409 });
    expect(repository.retirarComoSindico).toHaveBeenCalledTimes(1);
  });

  test('nega cadastro para morador', async () => {
    await expect(service.criar(morador, {})).rejects.toMatchObject({ status: 403 });
  });

  test('síndico usa dois condomínios associados, mesmo se o token apontar para outro', async () => {
    repository.listarGerenciamentosSindico.mockResolvedValue([
      { condominio_id: 12, bloco_id: null },
      { condominio_id: 13, bloco_id: null }
    ]);
    repository.listar.mockResolvedValue([]);
    repository.resumir.mockResolvedValue({ total: 0, aguardando: 0, retiradas: 0 });
    const usuario = { ...sindico, id_condominio: 99 };

    await service.listar(usuario, { id_condominio: 13 });

    expect(repository.listar).toHaveBeenCalledWith(expect.objectContaining({
      gestorId: 4,
      id_condominio: 13,
      escoposCondominio: [{ id_condominio: 13, todosBlocos: true, blocoIds: [] }]
    }));
  });

  test('síndico pode listar todos os condomínios vinculados quando não seleciona um', async () => {
    repository.listarGerenciamentosSindico.mockResolvedValue([
      { condominio_id: 12, bloco_id: null },
      { condominio_id: 13, bloco_id: 7 }
    ]);
    repository.listar.mockResolvedValue([]);
    repository.resumir.mockResolvedValue({ total: 0, aguardando: 0, retiradas: 0 });

    await service.listar(sindico);

    expect(repository.listar.mock.calls[0][0].escoposCondominio).toEqual([
      { id_condominio: 12, todosBlocos: true, blocoIds: [] },
      { id_condominio: 13, todosBlocos: false, blocoIds: [7] }
    ]);
  });

  test('síndico pode cadastrar no segundo condomínio associado', async () => {
    repository.listarGerenciamentosSindico.mockResolvedValue([
      { condominio_id: 12, bloco_id: null },
      { condominio_id: 13, bloco_id: null }
    ]);
    repository.buscarMoradorAprovado.mockResolvedValue({ id: 8, id_bloco: null });
    repository.criarComoSindico.mockResolvedValue(44);

    await expect(service.criar(sindico, {
      id_condominio: 13, id_morador: 8, transportadora: 'Correios', descricao: 'Pacote'
    })).resolves.toEqual({ id: 44, status: 'AGUARDANDO_RETIRADA' });
    expect(repository.criarComoSindico).toHaveBeenCalledWith(expect.objectContaining({ id_condominio: 13 }), 4);
  });

  test('nega consulta e cadastro em condomínio sem associação', async () => {
    await expect(service.listar(sindico, { id_condominio: 13 })).rejects.toMatchObject({ status: 403 });
    await expect(service.criar(sindico, {
      id_condominio: 13, id_morador: 8, transportadora: 'Correios', descricao: 'Pacote'
    })).rejects.toMatchObject({ status: 403 });
    expect(repository.buscarMoradorAprovado).not.toHaveBeenCalled();
  });

  test('nega consulta de moradores e qualquer operação sem associação registrada', async () => {
    repository.listarGerenciamentosSindico.mockResolvedValue([]);
    await expect(service.listarMoradores(sindico, { idCondominio: 12 })).rejects.toMatchObject({ status: 403 });
    await expect(service.listar(sindico)).rejects.toMatchObject({ status: 403 });
    expect(repository.listarMoradoresGerenciados).not.toHaveBeenCalled();
    expect(repository.listar).not.toHaveBeenCalled();
  });

  test('associação limitada a bloco restringe moradores e cadastro', async () => {
    repository.listarGerenciamentosSindico.mockResolvedValue([{ condominio_id: 12, bloco_id: 7 }]);
    repository.listarMoradoresGerenciados.mockResolvedValue([]);
    await service.listarMoradores(sindico, { idCondominio: 12 });
    expect(repository.listarMoradoresGerenciados).toHaveBeenCalledWith(12, '', 4, {
      id_condominio: 12, todosBlocos: false, blocoIds: [7]
    });

    repository.buscarMoradorAprovado.mockResolvedValue({ id: 8, id_bloco: 9 });
    await expect(service.criar(sindico, {
      id_condominio: 12, id_morador: 8, transportadora: 'Correios', descricao: 'Pacote'
    })).rejects.toMatchObject({ status: 403 });
    expect(repository.criarComoSindico).not.toHaveBeenCalled();
  });

  test('associação limitada a bloco permite cadastro somente no bloco vinculado', async () => {
    repository.listarGerenciamentosSindico.mockResolvedValue([{ condominio_id: 12, bloco_id: 7 }]);
    repository.buscarMoradorAprovado.mockResolvedValue({ id: 8, id_bloco: 7 });
    repository.criarComoSindico.mockResolvedValue(45);

    await expect(service.criar(sindico, {
      id_condominio: 12, id_morador: 8, transportadora: 'Correios', descricao: 'Pacote'
    })).resolves.toEqual({ id: 45, status: 'AGUARDANDO_RETIRADA' });
  });

  test('síndico não retira encomenda de condomínio não associado', async () => {
    repository.buscarPorIdSindico.mockResolvedValue(null);

    await expect(service.retirar(sindico, 99, { retirada_por: 'Beatriz' })).rejects.toMatchObject({ status: 404 });
    expect(repository.retirarComoSindico).not.toHaveBeenCalled();
  });

  test('morador não consegue escolher outro condomínio por parâmetro', async () => {
    repository.listar.mockResolvedValue([]);
    repository.resumir.mockResolvedValue({ total: 0, aguardando: 0, retiradas: 0 });
    await service.listar(morador, { id_condominio: 99 });
    expect(repository.listar).toHaveBeenCalledWith(expect.objectContaining({ id_condominio: 12, id_morador: 8 }));
  });

  test('withdrawal is denied if status or association changes before the write', async () => {
    repository.buscarPorIdSindico.mockResolvedValue(encomenda);
    repository.retirarComoSindico.mockResolvedValue(false);

    await expect(service.retirar(sindico, 33, { retirada_por: 'Beatriz' })).rejects.toMatchObject({ status: 409 });
    expect(repository.retirarComoSindico).toHaveBeenCalledWith(33, 12, 'Beatriz', 4);
  });

  test('nega ADMIN_PLATAFORMA sem mudar o acesso existente de ADMIN', async () => {
    await expect(service.listar({ id: 1, perfil: 'ADMIN_PLATAFORMA' })).rejects.toMatchObject({ status: 403 });

    repository.listar.mockResolvedValue([]);
    repository.resumir.mockResolvedValue({ total: 0, aguardando: 0, retiradas: 0 });
    await service.listar({ id: 2, perfil: 'ADMIN' }, { id_condominio: 13 });
    expect(repository.listar).toHaveBeenCalledWith({ id_condominio: 13 });
  });

  test('ADMIN mantém cadastro global sem depender de gestores_condominios', async () => {
    repository.buscarMoradorAprovado.mockResolvedValue({ id: 8, id_bloco: 9 });
    repository.criar.mockResolvedValue(50);

    await expect(service.criar({ id: 2, perfil: 'ADMIN' }, {
      id_condominio: 13, id_morador: 8, transportadora: 'Correios', descricao: 'Pacote'
    })).resolves.toEqual({ id: 50, status: 'AGUARDANDO_RETIRADA' });
    expect(repository.listarGerenciamentosSindico).not.toHaveBeenCalled();
    expect(repository.criar).toHaveBeenCalled();
  });

  test('ADMIN recebe conflito se o destinatário deixa de estar aprovado antes do INSERT', async () => {
    repository.buscarMoradorAprovado.mockResolvedValue({ id: 8, id_bloco: 9 });
    repository.criar.mockResolvedValue(null);

    await expect(service.criar({ id: 2, perfil: 'ADMIN' }, {
      id_condominio: 13, id_morador: 8, transportadora: 'Correios', descricao: 'Pacote'
    })).rejects.toMatchObject({ status: 409 });
  });
});
