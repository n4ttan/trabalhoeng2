import api from './api';

export const listarVeiculos = async () => {
    const response = await api.get('/veiculos');
    return response.data;
};

export const cadastrarVeiculo = async (dados) => {
    const response = await api.post('/veiculos', dados);
    return response.data;
};

export const deletarVeiculo = async (id) => {
    const response = await api.delete(`/veiculos/${id}`);
    return response.data;
};