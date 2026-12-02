import React, { useState, useEffect } from 'react';

import {
    listarVeiculos,
    cadastrarVeiculo,
    deletarVeiculo
} from '../services/veiculoApi';

export default function VeiculosPage() {

    const [veiculos, setVeiculos] = useState([]);

    const [form, setForm] = useState({
        marca: '',
        modelo: '',
        cor: '',
        placa: ''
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

    const carregarVeiculos = async () => {

        try {

            setCarregando(true);

            const dados = await listarVeiculos();

            setVeiculos(
                Array.isArray(dados) ? dados : []
            );

            setErro('');

        } catch (err) {

            console.error('Erro ao carregar veículos:', err);

            setErro(
                obterMensagemErro(
                    err,
                    'Erro ao carregar veículos.'
                )
            );

        } finally {
            setCarregando(false);
        }
    };

    useEffect(() => {
        carregarVeiculos();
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

            await cadastrarVeiculo(form);

            setSucesso('Veículo cadastrado com sucesso!');

            setForm({
                marca: '',
                modelo: '',
                cor: '',
                placa: ''
            });

            await carregarVeiculos();

        } catch (err) {

            console.error('Erro ao cadastrar veículo:', err);

            setErro(
                obterMensagemErro(
                    err,
                    'Erro ao cadastrar veículo.'
                )
            );
        }
    };

    const handleDeletar = async (id) => {

        if (!window.confirm(
            'Tem certeza que deseja remover este veículo?'
        )) {
            return;
        }

        try {

            setErro('');
            setSucesso('');

            await deletarVeiculo(id);

            setSucesso('Veículo removido com sucesso!');

            await carregarVeiculos();

        } catch (err) {

            console.error('Erro ao remover veículo:', err);

            setErro(
                obterMensagemErro(
                    err,
                    'Erro ao remover veículo.'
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

            <h2>Meus Veículos</h2>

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

                <h3>Cadastrar Novo Veículo</h3>

                <div style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '15px',
                    marginBottom: '15px'
                }}>

                    <div>
                        <label>Marca:</label>

                        <input
                            type="text"
                            name="marca"
                            value={form.marca}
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
                        <label>Modelo:</label>

                        <input
                            type="text"
                            name="modelo"
                            value={form.modelo}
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
                        <label>Cor:</label>

                        <input
                            type="text"
                            name="cor"
                            value={form.cor}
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
                        <label>Placa:</label>

                        <input
                            type="text"
                            name="placa"
                            value={form.placa}
                            onChange={handleChange}
                            required
                            style={{
                                width: '100%',
                                padding: '8px',
                                marginTop: '5px'
                            }}
                        />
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
                    Cadastrar Veículo
                </button>

            </form>

            <h3>Lista de Veículos</h3>

            {carregando ? (

                <p>Carregando...</p>

            ) : veiculos.length === 0 ? (

                <p>Nenhum veículo cadastrado.</p>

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
                            <th style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>Marca</th>
                            <th style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>Modelo</th>
                            <th style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>Cor</th>
                            <th style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>Placa</th>
                            <th style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>Ações</th>
                        </tr>
                    </thead>

                    <tbody>

                        {veiculos.map((v) => (

                            <tr key={v.id}>

                                <td style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>
                                    {v.marca}
                                </td>

                                <td style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>
                                    {v.modelo}
                                </td>

                                <td style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>
                                    {v.cor}
                                </td>

                                <td style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>
                                    {v.placa}
                                </td>

                                <td style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>

                                    <button
                                        onClick={() => handleDeletar(v.id)}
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