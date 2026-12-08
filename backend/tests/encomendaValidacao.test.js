const {
  validarCriacao,
  validarFiltros,
  validarRetirada,
  STATUS_ENCOMENDA
} = require('../src/modules/encomendas/encomendaValidacao');

describe('validações de encomendas', () => {
  test('valida os dados de cadastro e mantém os campos opcionais', () => {
    expect(validarCriacao({
      id_condominio: '3', id_morador: 7, transportadora: ' Correios ', descricao: 'Caixa', codigo_rastreio: ''
    })).toMatchObject({
      id_condominio: 3, id_morador: 7, transportadora: 'Correios', descricao: 'Caixa', codigo_rastreio: null
    });
  });

  test('rejeita IDs e campos obrigatórios inválidos', () => {
    expect(() => validarCriacao({ id_condominio: 0 })).toThrow('Condomínio inválido.');
    expect(() => validarCriacao({ id_condominio: 3, id_morador: 7, descricao: 'Caixa' })).toThrow('Transportadora é obrigatório.');
  });

  test('aceita apenas status conhecidos e nome de retirada não vazio', () => {
    expect(validarFiltros({ status: STATUS_ENCOMENDA.RETIRADA, morador: 'Ana' })).toEqual({ status: 'RETIRADA', morador: 'Ana' });
    expect(() => validarFiltros({ status: 'ENTREGUE' })).toThrow('Status de encomenda inválido.');
    expect(() => validarRetirada({ retirada_por: '  ' })).toThrow('Nome de quem retirou é obrigatório.');
  });
});
