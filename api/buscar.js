// Chamada HTTP com tempo limite e novas tentativas. Usada por todos os conectores.
const espera = ms => new Promise(r => setTimeout(r, ms));
class Falha extends Error { constructor(msg, extra) { super(msg); Object.assign(this, extra); } }

// Repete só o que pode dar certo depois: queda de rede, tempo esgotado, 429 e 5xx.
// Erro 4xx é pedido errado: repetir não resolve.
async function buscar(url, { metodo = 'GET', corpo, chave, cabecalhos, tempo = 4000, tentativas = 3, pausa = 200 } = {}) {
  for (let n = 1; ; n++) {
    let erro;
    try {
      const r = await fetch(url, { method: metodo, signal: AbortSignal.timeout(tempo), headers: { accept: 'application/json', ...(corpo ? { 'content-type': 'application/json' } : {}), ...(chave ? { authorization: 'Bearer ' + chave } : {}), ...cabecalhos }, body: corpo && JSON.stringify(corpo) });
      if (r.ok) return { dados: await r.json(), tentativas: n };
      erro = new Falha(`resposta ${r.status}`, { repetir: r.status === 429 || r.status >= 500, aguarde: Number(r.headers.get('retry-after')) * 1000 || 0 });
    } catch (e) { erro = e instanceof Falha ? e : new Falha(e.name === 'TimeoutError' ? 'tempo esgotado' : 'sem conexão', { repetir: true }); }
    erro.tentativas = n;
    if (!erro.repetir || n >= tentativas) throw erro;
    await espera(Math.min(erro.aguarde || pausa * 2 ** (n - 1), 5000));
  }
}
module.exports = { buscar, Falha };
