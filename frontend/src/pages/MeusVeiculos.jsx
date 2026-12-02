import React, { useState, useEffect } from 'react';
import { listarVeiculos, cadastrarVeiculo, deletarVeiculo } from '../services/veiculoApi';

export default function MeusVeiculos() {
  const [veiculos, setVeiculos] = useState([]);
  const [novoVeiculo, setNovoVeiculo] = useState({ marca: '', modelo: '', cor: '', placa: '' });
  const [erro, setErro] = useState('');

  useEffect(() => {
    carregarVeiculos();
  }, []);

  const carregarVeiculos = async () => {
    try {
      const dados = await listarVeiculos();
      setVeiculos(dados);
    } catch (error) {
      console.error('Erro ao carregar veículos', error);
    }
  };

  const handleChange = (e) => {
    setNovoVeiculo({ ...novoVeiculo, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErro('');
    try {
      await cadastrarVeiculo(novoVeiculo);
      setNovoVeiculo({ marca: '', modelo: '', cor: '', placa: '' });
      carregarVeiculos();
    } catch (error) {
      setErro('Erro ao cadastrar veículo. Verifique os dados.');
    }
  };

  const handleDeletar = async (id) => {
    if (window.confirm('Tem certeza que deseja remover este veículo?')) {
      try {
        await deletarVeiculo(id);
        carregarVeiculos();
      } catch (error) {
        console.error('Erro ao remover veículo', error);
      }
    }
  };

  return (
    <div className="container-veiculos" style={{ padding: '20px', maxWidth: '800px', margin: '0 auto' }}>
      <h2>Meus Veículos</h2>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '30px' }}>
        {erro && <p style={{ color: 'red' }}>{erro}</p>}
        <input type="text" name="marca" placeholder="Marca (ex: Fiat)" value={novoVeiculo.marca} onChange={handleChange} required style={{ padding: '10px' }} />
        <input type="text" name="modelo" placeholder="Modelo (ex: Uno)" value={novoVeiculo.modelo} onChange={handleChange} required style={{ padding: '10px' }} />
        <input type="text" name="cor" placeholder="Cor (ex: Prata)" value={novoVeiculo.cor} onChange={handleChange} required style={{ padding: '10px' }} />
        <input type="text" name="placa" placeholder="Placa (ex: ABC-1234)" value={novoVeiculo.placa} onChange={handleChange} required style={{ padding: '10px' }} />
        <button type="submit" style={{ padding: '10px', backgroundColor: '#007bff', color: 'white', border: 'none', cursor: 'pointer' }}>Cadastrar Veículo</button>
      </form>

      <div className="lista-veiculos">
        {veiculos.length === 0 ? (
          <p>Nenhum veículo cadastrado.</p>
        ) : (
          veiculos.map((v) => (
            <div key={v.id} style={{ border: '1px solid #ccc', padding: '15px', margin: '10px 0', borderRadius: '5px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <p style={{ margin: '0 0 5px 0' }}><strong>Veículo:</strong> {v.marca} {v.modelo} - {v.cor}</p>
                <p style={{ margin: 0 }}><strong>Placa:</strong> {v.placa}</p>
              </div>
              <button onClick={() => handleDeletar(v.id)} style={{ padding: '8px 12px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '3px', cursor: 'pointer' }}>Remover</button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}