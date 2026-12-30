// Prova com pedidos reais. Uso: node --max-old-space-size=5000 reais/medir.js <pasta dos CSV> [início] [fim] [leitor]
// Refaz a análise dia a dia, só com o que já se sabia em cada dia, e confere no registro o que aconteceu depois com quem estava na lista.
// leitor "regras": lê os comentários sem IA (regras.js). leitor "perfeito": supõe que toda queixa de falta de entrega foi entendida.
const { carregar } = require('./ler.js'), Regras = require('../regras.js'), Q = require('../alcance.js');
const mais = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10), dif = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
const JANELA = 60; // dias de pedidos olhados a cada análise

function ler(P, leitor) {
  for (const p of P) for (const f of p.falas) {
    f.r = null; if (f.texto.length < 8) continue;
    const x = Regras.ler([{ id: 'x', texto: f.texto, comprou: [{ nome: p.categoria, qtd: p.qtd }] }]).certas.get('x'); if (x) f.r = x.problemas.map(q => q.tipo);
    if (leitor === 'perfeito') { f.r = (f.r || []).filter(t => t !== 'nao_recebido'); if (f.nota <= 2 && (!p.entrega || p.entrega > f.em)) f.r = ['nao_recebido']; }
  }
}
const atrasou = p => !p.entrega || p.entrega > p.prazo, avaliou = (p, d) => p.falas.some(x => x.em > d), notaBaixa = (p, d) => p.falas.some(x => x.em > d && x.nota <= 2);

// Atraso: só conta quem ainda estava dentro do prazo, e a verdade é a data de entrega.
// Outros problemas: só conta quem avaliou depois, e a verdade é a nota 1 ou 2.
// A comparação usa os pedidos do mesmo dia fora do grupo. No atraso, também com o mesmo tempo até o prazo.
function medir(P, { ini, fim, leitor = 'regras' }) {
  ler(P, leitor); const T = {}, lista = new Set(), vistos = new Map();
  for (let d = ini; d <= fim; d = mais(d, 1)) {
    const S = P.filter(p => p.compra >= mais(d, -JANELA) && p.compra <= d), M = new Map(S.map(p => [p.pedido, p])), entregue = new Set(S.filter(p => p.entrega && p.entrega <= d).map(p => p.pedido)), reclamou = new Map(), bem = new Set();
    const pop = S.map(p => ({ pedido: p.pedido, tracos: [['vendedor', p.vendedor], ['origem', p.origem], ...p.produtos.map(x => ['produto', x]), ['destino', p.uf], ['envio', p.envio && p.envio <= d ? p.envio : null]].filter(x => x[1]) }));
    for (const p of S) for (const f of p.falas) if (f.em <= d && f.r) { if (!f.r.length) bem.add(p.pedido); for (const t of f.r) if (Q.NOMES[t]) { if (!reclamou.has(t)) reclamou.set(t, new Set()); reclamou.get(t).add(p.pedido); } }
    for (const s of Q.buscar(pop, reclamou, { bem, entregue })) {
      const at = s.tipo === 'nao_recebido', fato = p => at ? atrasou(p) : notaBaixa(p, d), serve = p => at ? !entregue.has(p.pedido) && p.prazo >= d : avaliou(p, d), faixa = p => at ? Math.min(10, Math.floor(dif(p.prazo, d) / 3)) : 0;
      const novos = s.avisar.filter(x => !lista.has(s.tipo + x)).map(x => M.get(x)).filter(p => !at || p.prazo >= d); if (!novos.length) continue;
      const t = T[s.tipo] ??= { alertas: 0, pessoas: 0, afetadas: 0, fora: 0 }; if (!vistos.has(s.chave)) { vistos.set(s.chave, { desde: d, reclamaram: s.reclamaram.length, grupo: s.total, pessoas: 0, afetadas: 0, fora: 0 }); t.alertas++; }
      const grupo = new Set([...s.avisar, ...s.reclamaram, ...s.bem, ...s.resolvidos]), C = new Map(); for (const p of S) if (!grupo.has(p.pedido) && serve(p)) { const c = C.get(faixa(p)) || [0, 0]; c[1]++; if (fato(p)) c[0]++; C.set(faixa(p), c); }
      for (const p of novos) { lista.add(s.tipo + p.pedido); if (!serve(p)) continue; const c = C.get(faixa(p)); if (!c) continue; for (const x of [t, vistos.get(s.chave)]) { x.pessoas++; if (fato(p)) x.afetadas++; x.fora += c[0] / c[1]; } }
    }
  }
  return { tipos: T, alertas: vistos };
}
module.exports = { medir, ler };
if (require.main === module) {
  const [pasta, ini = '2018-01-01', fim = '2018-08-31', leitor = 'regras'] = process.argv.slice(2), pc = (a, b) => b ? Math.round(100 * a / b) + '%' : 'sem dados', { tipos, alertas } = medir(carregar(pasta), { ini, fim, leitor });
  for (const [t, x] of Object.entries(tipos)) console.log(`${Q.NOMES[t][0]}: ${x.alertas} alertas, ${x.pessoas} pessoas na lista. Tiveram problema: ${pc(x.afetadas, x.pessoas)}. Fora do grupo: ${pc(x.fora, x.pessoas)}`);
  console.log('\nAlertas com mais pessoas'); for (const [k, a] of [...alertas].sort((x, y) => y[1].pessoas - x[1].pessoas).slice(0, 8)) console.log(`${a.desde} ${k.replace('alcance:', '').replace(/=([0-9a-f]{6})[0-9a-f]{26}/g, '=$1')}: ${a.reclamaram} de ${a.grupo} reclamaram. ${a.pessoas} na lista, ${pc(a.afetadas, a.pessoas)} com problema, ${pc(a.fora, a.pessoas)} fora do grupo`);
}
