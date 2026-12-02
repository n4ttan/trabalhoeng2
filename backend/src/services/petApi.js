import axios from 'axios';

const API_URL = 'http://localhost:3000';

const getAuthHeaders = () => {
    const token = localStorage.getItem('token');
    return { headers: { Authorization: `Bearer ${token}` } };
};

export const petApi = {
    cadastrar: async (dados) => {
        const response = await axios.post(`${API_URL}/pets`, dados, getAuthHeaders());
        return response.data;
    },
    listar: async () => {
        const response = await axios.get(`${API_URL}/pets`, getAuthHeaders());
        return response.data;
    },
    deletar: async (id) => {
        const response = await axios.delete(`${API_URL}/pets/${id}`, getAuthHeaders());
        return response.data;
    }
};