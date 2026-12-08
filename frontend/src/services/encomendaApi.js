const API_URL = 'http://localhost:3000';

async function requisicao(url, options = {}) {
  const token = localStorage.getItem('morada_token');
  const response = await fetch(`${API_URL}${url}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    }
  });

  let data;
  try { data = await response.json(); } catch { data = {}; }
  if (!response.ok) {
    const erro = new Error(data.erro || 'Não foi possível processar a encomenda.');
    erro.status = response.status;
    throw erro;
  }
  return data;
}

function queryString(filtros = {}) {
  const parametros = new URLSearchParams();
  Object.entries(filtros).forEach(([chave, valor]) => {
    if (valor !== '' && valor != null) parametros.set(chave, valor);
  });
  const query = parametros.toString();
  return query ? `?${query}` : '';
}

export const listarEncomendas = (filtros) => requisicao(`/encomendas${queryString(filtros)}`);
export const listarMoradoresParaEncomenda = (idCondominio, nome = '') =>
  requisicao(`/encomendas/moradores${queryString({ idCondominio, nome })}`);
export const criarEncomenda = (dados) => requisicao('/encomendas', {
  method: 'POST', body: JSON.stringify(dados)
});
export const registrarRetiradaEncomenda = (id, retirada_por) => requisicao(`/encomendas/${id}/retirada`, {
  method: 'PATCH', body: JSON.stringify({ retirada_por })
});
