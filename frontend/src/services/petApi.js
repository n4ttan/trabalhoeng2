import api from './api';

export const listarPets = async () => {
    const response = await api.get('/pets');
    return response.data;
};

export const cadastrarPet = async (dados) => {
    const response = await api.post('/pets', dados);
    return response.data;
};

export const deletarPet = async (id) => {
    const response = await api.delete(`/pets/${id}`);
    return response.data;
};