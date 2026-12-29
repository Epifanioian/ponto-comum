// Onde os problemas acontecem: junta por estado as reclamações lidas e os alertas encontrados.
// Uma falha pode ser da região (uma rota) ou só passar por ela (uma oferta vendida no país todo).
(function (raiz, fabrica) {
  if (typeof module === 'object') module.exports = fabrica(require('./alcance.js'));
  else raiz.Regioes = fabrica(raiz.Alcance);
})(this, function (Q) {
  const TIPOS = { nao_recebido: 'Não chegou', faltou_item: 'Faltou item', produto_errado: 'Veio errado', avaria: 'Com defeito', devolveu: 'Já devolveu', cobranca: 'Cobrança', nota: 'Nota fiscal' };
  const ufDe = b => new Map(Q.preparar(b).map(p => [p.pedido, p.tracos.find(t => t[0] === 'destino')?.[1] || null]));

  // lidas: [{ pedido, r }]. tipo: conta só um tipo de problema, ou todos quando vazio.
  function resumo(b, lidas, sinais, tipo = '') {
    const uf = ufDe(b), E = {}, sem = { pedidos: 0, casos: new Set() }, em = u => E[u] ??= { uf: u, pedidos: 0, casos: new Set(), tipos: {}, alertas: [] };
    for (const u of uf.values()) if (u) em(u).pedidos++; else sem.pedidos++;
    for (const { pedido, r } of lidas) {
      if (!uf.has(pedido)) continue;
      for (const t of new Set((r.problemas || []).map(p => p.tipo))) {
        if (tipo && t !== tipo) continue;
        const u = uf.get(pedido); if (!u) { sem.casos.add(pedido); continue; }
        em(u).casos.add(pedido); em(u).tipos[t] = (em(u).tipos[t] || 0) + 1;
      }
    }
    for (const s of sinais) {
      if (tipo && s.tipo !== tipo) continue;
      const conta = l => { const m = {}; for (const p of l) { const u = uf.get(p); if (u) m[u] = (m[u] || 0) + 1; } return m; }, rec = conta(s.reclamaram), av = conta(s.avisar), local = s.tracos.find(t => t[0] === 'destino')?.[1] || null;
      const ufs = [...new Set([...Object.keys(rec), ...Object.keys(av)])].sort((x, y) => (rec[y] || 0) - (rec[x] || 0) || x.localeCompare(y));
      for (const u of ufs) em(u).alertas.push({ chave: s.chave, nome: s.nome, onde: s.onde, local: local === u, reclamaram: rec[u] || 0, avisar: av[u] || 0, ufs });
    }
    const L = Object.values(E).map(e => ({ ...e, casos: e.casos.size })), casos = L.reduce((t, e) => t + e.casos, 0), pedidos = L.reduce((t, e) => t + e.pedidos, 0);
    for (const e of L) { // comparação com o resto do país: muitos pedidos trazem muitas reclamações, e isso não é falha
      const n = pedidos - e.pedidos; e.resto = n ? (casos - e.casos) / n : 0; e.taxa = e.pedidos ? e.casos / e.pedidos : 0;
      e.acima = e.casos >= Q.MIN && e.taxa >= 2 * e.resto; e.aneis = e.casos ? Math.min(5, 1 + Math.floor(e.casos / 3)) : 0;
      e.alertas.sort((x, y) => y.local - x.local || y.reclamaram - x.reclamaram);
    }
    L.sort((x, y) => y.casos - x.casos || y.pedidos - x.pedidos || x.uf.localeCompare(y.uf));
    return { estados: L, casos, pedidos, sem: { pedidos: sem.pedidos, casos: sem.casos.size } };
  }
  const presentes = (b, lidas) => { const uf = ufDe(b), v = new Set(lidas.filter(x => uf.get(x.pedido)).flatMap(x => (x.r.problemas || []).map(p => p.tipo))); return Object.keys(TIPOS).filter(t => v.has(t)); };
  return { TIPOS, resumo, presentes };
});
