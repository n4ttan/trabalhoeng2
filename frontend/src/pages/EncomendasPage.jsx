import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { listarCondominios, listarGerenciamentosUsuario } from '../services/condominioApi';
import { assinarNotificacoes } from '../services/socketService';
import { obterPerfil, obterUsuario } from '../services/authApi';
import {
  criarEncomenda,
  listarEncomendas,
  listarMoradoresParaEncomenda,
  registrarRetiradaEncomenda
} from '../services/encomendaApi';
import './EncomendasPage.css';

const ROTULOS_STATUS = {
  AGUARDANDO_RETIRADA: 'Aguardando retirada',
  RETIRADA: 'Retirada'
};

function lerCondominioAtivo() {
  try { return JSON.parse(localStorage.getItem('morada_condominio_ativo') || 'null'); }
  catch { return null; }
}

function dataHora(valor) {
  return valor ? new Date(valor).toLocaleString('pt-BR') : '—';
}

export default function EncomendasPage() {
  const usuario = obterUsuario() || {};
  const perfil = obterPerfil();
  const ehAdmin = perfil === 'ADMIN';
  const ehGestor = perfil === 'SINDICO' || ehAdmin;
  const [condominios, setCondominios] = useState([]);
  const [gestoes, setGestoes] = useState([]);
  const [idCondominio, setIdCondominio] = useState(() =>
    perfil === 'SINDICO' ? '' : perfil === 'MORADOR' ? String(usuario.id_condominio || '') : String(lerCondominioAtivo()?.id || '')
  );
  const [moradores, setMoradores] = useState([]);
  const [idBloco, setIdBloco] = useState('');
  const [encomendas, setEncomendas] = useState([]);
  const [statusFiltro, setStatusFiltro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState({ tipo: '', texto: '' });
  const sequencia = useRef(0);
  const [form, setForm] = useState({ id_morador: '', transportadora: '', descricao: '' });

  useEffect(() => {
    if (ehAdmin) {
      listarCondominios().then((lista) => {
        const dados = Array.isArray(lista) ? lista : [];
        setCondominios(dados);
        setIdCondominio((atual) => {
          if (dados.some((item) => String(item.id) === atual)) return atual;
          const ativo = String(lerCondominioAtivo()?.id || '');
          return dados.some((item) => String(item.id) === ativo) ? ativo : String(dados[0]?.id || '');
        });
      }).catch((erro) => setMensagem({ tipo: 'erro', texto: erro.message }));
      return undefined;
    }
    if (perfil === 'SINDICO' && usuario.id) {
      let ativo = true;
      listarGerenciamentosUsuario(usuario.id).then((lista) => {
        if (!ativo) return;
        const dados = Array.isArray(lista) ? lista : [];
        setGestoes(dados);
        const ids = [...new Set(dados.map((item) => String(item.condominio_id)))];
        if (ids.length === 1) setIdCondominio(ids[0]);
      }).catch((erro) => { if (ativo) setMensagem({ tipo: 'erro', texto: erro.message }); });
      return () => { ativo = false; };
    }
    return undefined;
  }, [ehAdmin, perfil, usuario.id]);

  const opcoesCondominio = useMemo(() => {
    if (ehAdmin) return condominios.map((item) => ({ id: String(item.id), nome: item.nome }));
    const unicos = new Map();
    gestoes.forEach((item) => unicos.set(String(item.condominio_id), item.condominio_nome));
    return [...unicos].map(([id, nome]) => ({ id, nome }));
  }, [condominios, ehAdmin, gestoes]);

  const carregarEncomendas = useCallback(async () => {
    const atual = ++sequencia.current;
    setCarregando(true);
    try {
      const filtros = {};
      if (idCondominio) filtros.id_condominio = idCondominio;
      if (statusFiltro) filtros.status = statusFiltro;
      const resultado = await listarEncomendas(filtros);
      if (atual === sequencia.current) setEncomendas(resultado.encomendas || []);
    } catch (erro) {
      if (atual === sequencia.current) {
        setEncomendas([]);
        setMensagem({ tipo: 'erro', texto: erro.message });
      }
    } finally {
      if (atual === sequencia.current) setCarregando(false);
    }
  }, [idCondominio, statusFiltro]);

  useEffect(() => {
    const timer = window.setTimeout(carregarEncomendas, 0);
    return () => window.clearTimeout(timer);
  }, [carregarEncomendas]);

  useEffect(() => {
    if (!ehGestor || !idCondominio) return undefined;
    let ativo = true;
    listarMoradoresParaEncomenda(idCondominio).then((lista) => {
      if (ativo) setMoradores(Array.isArray(lista) ? lista : []);
    }).catch((erro) => { if (ativo) setMensagem({ tipo: 'erro', texto: erro.message }); });
    return () => { ativo = false; };
  }, [ehGestor, idCondominio]);

  useEffect(() => assinarNotificacoes((aviso) => {
    if (aviso.tipo !== 'ENCOMENDA' || Number(aviso.destinatario_id) !== Number(usuario.id)) return;
    setMensagem({ tipo: 'sucesso', texto: aviso.mensagem });
    carregarEncomendas();
  }), [carregarEncomendas, usuario.id]);

  const blocos = useMemo(() => {
    const unicos = new Map();
    moradores.forEach((morador) => {
      const id = morador.id_bloco == null ? 'sem-bloco' : String(morador.id_bloco);
      if (!unicos.has(id)) unicos.set(id, morador.bloco || (id === 'sem-bloco' ? 'Sem bloco' : `Bloco ${id}`));
    });
    return [...unicos].map(([id, nome]) => ({ id, nome }));
  }, [moradores]);

  const moradoresDoBloco = useMemo(() => moradores.filter((morador) => {
    const bloco = morador.id_bloco == null ? 'sem-bloco' : String(morador.id_bloco);
    return !idBloco || bloco === idBloco;
  }), [moradores, idBloco]);

  async function cadastrar(evento) {
    evento.preventDefault();
    setMensagem({ tipo: '', texto: '' });
    setSalvando(true);
    try {
      await criarEncomenda({
        id_condominio: Number(idCondominio),
        id_morador: Number(form.id_morador),
        transportadora: form.transportadora,
        descricao: form.descricao
      });
      setForm({ id_morador: '', transportadora: '', descricao: '' });
      setMensagem({ tipo: 'sucesso', texto: 'Correspondência registrada. O morador foi avisado.' });
      await carregarEncomendas();
    } catch (erro) {
      setMensagem({ tipo: 'erro', texto: erro.message });
    } finally {
      setSalvando(false);
    }
  }

  async function retirar(encomenda) {
    let nome = '';
    if (ehGestor) {
      nome = window.prompt('Nome de quem retirou a encomenda:')?.trim() || '';
      if (!nome) return;
    }
    setMensagem({ tipo: '', texto: '' });
    setSalvando(true);
    try {
      await registrarRetiradaEncomenda(encomenda.id, nome || undefined);
      setMensagem({ tipo: 'sucesso', texto: ehGestor ? 'Retirada registrada.' : 'Retirada confirmada.' });
      await carregarEncomendas();
    } catch (erro) {
      setMensagem({ tipo: 'erro', texto: erro.message });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <main className="encomendas-page">
      <div className="encomendas-container">
        <header className="encomendas-header">
          <div><h1>Correspondências e encomendas</h1><p>Registre entregas e acompanhe as retiradas.</p></div>
          {ehGestor && <label className="encomendas-condominio">Condomínio
            <select value={idCondominio} onChange={(e) => {
              setIdCondominio(e.target.value); setIdBloco(''); setForm({ id_morador: '', transportadora: '', descricao: '' });
            }}>
              <option value="">Selecione um condomínio</option>
              {opcoesCondominio.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}
            </select>
          </label>}
        </header>

        {mensagem.texto && <p className={`encomendas-mensagem ${mensagem.tipo}`} role={mensagem.tipo === 'erro' ? 'alert' : 'status'}>{mensagem.texto}</p>}

        {ehGestor && <section className="encomendas-card">
          <h2>Registrar recebimento</h2>
          <form className="encomendas-form" onSubmit={cadastrar}>
            <label>Bloco
              <select required value={idBloco} onChange={(e) => { setIdBloco(e.target.value); setForm((atual) => ({ ...atual, id_morador: '' })); }}>
                <option value="">Selecione o bloco</option>
                {blocos.map((bloco) => <option key={bloco.id} value={bloco.id}>{bloco.nome}</option>)}
              </select>
            </label>
            <label>Morador destinatário
              <select required value={form.id_morador} onChange={(e) => setForm((atual) => ({ ...atual, id_morador: e.target.value }))}>
                <option value="">Selecione o morador</option>
                {moradoresDoBloco.map((morador) => <option key={morador.id} value={morador.id}>{morador.nome} · unidade {morador.unidade || '—'}</option>)}
              </select>
            </label>
            <label>Transportadora<input required maxLength={120} value={form.transportadora} onChange={(e) => setForm((atual) => ({ ...atual, transportadora: e.target.value }))} /></label>
            <label>Descrição da encomenda<input required maxLength={255} value={form.descricao} onChange={(e) => setForm((atual) => ({ ...atual, descricao: e.target.value }))} /></label>
            <button className="encomendas-botao" type="submit" disabled={salvando || !idCondominio || !moradoresDoBloco.length}>
              {salvando ? 'Salvando…' : 'Registrar encomenda'}
            </button>
          </form>
          {idCondominio && moradores.length === 0 && <p className="encomendas-vazio">Nenhum morador autorizado encontrado neste condomínio.</p>}
        </section>}

        <section className="encomendas-card">
          <div className="encomendas-lista-topo">
            <h2>{ehGestor ? 'Entregas do condomínio' : 'Minhas correspondências'}</h2>
            <label>Status
              <select value={statusFiltro} onChange={(e) => setStatusFiltro(e.target.value)}>
                <option value="">Todos</option>
                <option value="AGUARDANDO_RETIRADA">Aguardando retirada</option>
                <option value="RETIRADA">Retirada</option>
              </select>
            </label>
          </div>
          {carregando ? <p className="encomendas-vazio">Carregando…</p> : encomendas.length === 0 ? <p className="encomendas-vazio">Nenhuma encomenda encontrada.</p> : (
            <ul className="encomendas-lista">
              {encomendas.map((item) => <li className="encomenda-item" key={item.id}>
                <div className="encomenda-dados">
                  <strong>{item.descricao}</strong>
                  <span>{item.transportadora}{ehGestor ? ` · ${item.morador_nome}` : ''}</span>
                  <small>Recebida em {dataHora(item.recebida_em)}{item.bloco ? ` · ${item.bloco}` : ''}{item.unidade ? ` · unidade ${item.unidade}` : ''}</small>
                  {item.status === 'RETIRADA' && <small>Retirada por {item.retirada_por || 'morador'} em {dataHora(item.retirada_em)}</small>}
                </div>
                <span className={`encomendas-status ${item.status === 'RETIRADA' ? 'retirada' : ''}`}>{ROTULOS_STATUS[item.status] || item.status}</span>
                {item.status === 'AGUARDANDO_RETIRADA' && (ehGestor || perfil === 'MORADOR') && <button className="encomendas-botao-secundario" type="button" disabled={salvando} onClick={() => retirar(item)}>{ehGestor ? 'Registrar retirada' : 'Confirmar retirada'}</button>}
              </li>)}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
