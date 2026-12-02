import React, { useState, useEffect } from 'react';

import {
    listarPets,
    cadastrarPet,
    deletarPet
} from '../services/petApi';

export default function PetsPage() {

    const [pets, setPets] = useState([]);

    const [form, setForm] = useState({
        nome: '',
        especie: '',
        raca: '',
        porte: 'Pequeno'
    });

    const [erro, setErro] = useState('');
    const [sucesso, setSucesso] = useState('');
    const [carregando, setCarregando] = useState(false);

    const obterMensagemErro = (err, padrao) => {
        return (
            err.response?.data?.mensagem ||
            err.response?.data?.erro ||
            err.response?.data?.message ||
            err.message ||
            padrao
        );
    };

    const carregarPets = async () => {

        try {
            setCarregando(true);

            const dados = await listarPets();

            setPets(Array.isArray(dados) ? dados : []);

            setErro('');

        } catch (err) {

            console.error('Erro ao carregar pets:', err);

            setErro(
                obterMensagemErro(
                    err,
                    'Erro ao carregar pets.'
                )
            );

        } finally {
            setCarregando(false);
        }
    };

    useEffect(() => {
        carregarPets();
    }, []);

    const handleChange = (e) => {

        setForm({
            ...form,
            [e.target.name]: e.target.value
        });
    };

    const handleSubmit = async (e) => {

        e.preventDefault();

        try {

            setErro('');
            setSucesso('');

            await cadastrarPet(form);

            setSucesso('Pet cadastrado com sucesso!');

            setForm({
                nome: '',
                especie: '',
                raca: '',
                porte: 'Pequeno'
            });

            await carregarPets();

        } catch (err) {

            console.error('Erro ao cadastrar pet:', err);

            setErro(
                obterMensagemErro(
                    err,
                    'Erro ao cadastrar pet. Verifique os dados.'
                )
            );
        }
    };

    const handleDeletar = async (id) => {

        if (!window.confirm(
            'Tem certeza que deseja remover este pet?'
        )) {
            return;
        }

        try {

            setErro('');
            setSucesso('');

            await deletarPet(id);

            setSucesso('Pet removido com sucesso!');

            await carregarPets();

        } catch (err) {

            console.error('Erro ao remover pet:', err);

            setErro(
                obterMensagemErro(
                    err,
                    'Erro ao remover pet.'
                )
            );
        }
    };

    return (

        <div
            className="container"
            style={{
                padding: '20px',
                maxWidth: '800px',
                margin: '0 auto'
            }}
        >

            <h2>🐾 Meus Pets</h2>

            {erro && (
                <div style={{
                    color: 'red',
                    marginBottom: '15px',
                    padding: '10px',
                    background: '#ffe6e6',
                    borderRadius: '4px'
                }}>
                    {erro}
                </div>
            )}

            {sucesso && (
                <div style={{
                    color: 'green',
                    marginBottom: '15px',
                    padding: '10px',
                    background: '#e6ffe6',
                    borderRadius: '4px'
                }}>
                    {sucesso}
                </div>
            )}

            <form
                onSubmit={handleSubmit}
                style={{
                    background: '#f9f9f9',
                    padding: '20px',
                    borderRadius: '8px',
                    marginBottom: '30px',
                    boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
                }}
            >

                <h3>Cadastrar Novo Pet</h3>

                <div style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '15px',
                    marginBottom: '15px'
                }}>

                    <div>
                        <label>Nome:</label>

                        <input
                            type="text"
                            name="nome"
                            value={form.nome}
                            onChange={handleChange}
                            required
                            style={{
                                width: '100%',
                                padding: '8px',
                                marginTop: '5px'
                            }}
                        />
                    </div>

                    <div>
                        <label>Espécie:</label>

                        <input
                            type="text"
                            name="especie"
                            value={form.especie}
                            onChange={handleChange}
                            required
                            style={{
                                width: '100%',
                                padding: '8px',
                                marginTop: '5px'
                            }}
                        />
                    </div>

                    <div>
                        <label>Raça:</label>

                        <input
                            type="text"
                            name="raca"
                            value={form.raca}
                            onChange={handleChange}
                            style={{
                                width: '100%',
                                padding: '8px',
                                marginTop: '5px'
                            }}
                        />
                    </div>

                    <div>
                        <label>Porte:</label>

                        <select
                            name="porte"
                            value={form.porte}
                            onChange={handleChange}
                            style={{
                                width: '100%',
                                padding: '8px',
                                marginTop: '5px'
                            }}
                        >
                            <option value="Pequeno">Pequeno</option>
                            <option value="Médio">Médio</option>
                            <option value="Grande">Grande</option>
                        </select>
                    </div>

                </div>

                <button
                    type="submit"
                    style={{
                        background: '#007bff',
                        color: 'white',
                        padding: '10px 20px',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: 'pointer'
                    }}
                >
                    Cadastrar Pet
                </button>

            </form>

            <h3>Lista de Pets</h3>

            {carregando ? (

                <p>Carregando...</p>

            ) : pets.length === 0 ? (

                <p>Nenhum pet cadastrado. Adicione seu amigo acima!</p>

            ) : (

                <table style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    background: 'white',
                    boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
                }}>

                    <thead>
                        <tr style={{
                            background: '#f1f1f1',
                            textAlign: 'left'
                        }}>
                            <th style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>Nome</th>
                            <th style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>Espécie</th>
                            <th style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>Raça</th>
                            <th style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>Porte</th>
                            <th style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>Ações</th>
                        </tr>
                    </thead>

                    <tbody>

                        {pets.map((p) => (

                            <tr key={p.id}>

                                <td style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>
                                    {p.nome}
                                </td>

                                <td style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>
                                    {p.especie}
                                </td>

                                <td style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>
                                    {p.raca}
                                </td>

                                <td style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>
                                    {p.porte}
                                </td>

                                <td style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>

                                    <button
                                        onClick={() => handleDeletar(p.id)}
                                        style={{
                                            background: '#dc3545',
                                            color: 'white',
                                            border: 'none',
                                            padding: '6px 12px',
                                            borderRadius: '4px',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        Excluir
                                    </button>

                                </td>

                            </tr>

                        ))}

                    </tbody>

                </table>

            )}

        </div>
    );
}