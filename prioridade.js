// O que resolver primeiro, e até quando. A conta é simples e fica à mostra: valor, prazo, cliente esperando e facilidade.
(function (raiz, fabrica) {
  if (typeof module === 'object') module.exports = fabrica(require('./motor.js'), require('./caminho.js'));
  else raiz.Prioridade = fabrica(raiz.Motor, raiz.Caminho);
})(this, function (M, K) {
  const dt = d => d.split('-').reverse().join('/'), dia = 864e5, t = d => Date.parse(d + 'T00:00:00Z');
  const mais = (d, n) => new Date(t(d) + n * dia).toISOString().slice(0, 10), faltam = (ate, hoje) => Math.round((t(ate) - t(hoje)) / dia);

  // Último dia seguro para cancelar a nota. Como só a data de emissão é conhecida, desconta um dia da conta em horas.
  function prazos(divs, b, saida, corte, cfg = K.PRAZOS) {
    const L = [];
    for (const d of divs) {
      if (!['cancelado_com_nota', 'nota_duplicada', 'nota_devolucao_sem_produto', 'nota_difere'].includes(d.regra)) continue;
      const s = saida(d); if (d.regra === 'nota_devolucao_sem_produto' ? s === 'sim' : s === 'sim') continue;
      const vendas = b.notas.filter(n => n.pedido === d.pedido && M.papel(n) === 'venda'), n = d.retorno || (d.regra === 'nota_duplicada' ? vendas.at(-1) : vendas[0]); if (!n) continue;
      const p = K.prazoDe(cfg, n.ufEmit), horas = Math.max(p.normal, p.extra), ate = mais(n.emissao, Math.max(0, Math.floor(horas / 24) - 1)), f = faltam(ate, corte);
      L.push({ regra: d.regra, pedido: d.pedido, nota: n.numero, ate, faltam: f, idade: Math.max(0, faltam(corte, n.emissao)), certo: s === 'nao', texto: f < 0 ? `O prazo para cancelar a nota ${n.numero} acabou em ${dt(ate)}.` : `${s === 'nao' ? 'Cancele' : 'Confirme a saída da mercadoria e, se for o caso, cancele'} a nota ${n.numero} até ${dt(ate)}.` });
    }
    return L.sort((a, c) => (a.faltam < 0) - (c.faltam < 0) || a.faltam - c.faltam);
  }

  // Até 35 pontos por valor, 30 por prazo, 25 por cliente esperando e 12 por causa única. São pesos escolhidos, e não medidos.
  function ordenar(grupos, listaPrazos, tratados = new Set()) {
    const abertos = grupos.filter(g => !tratados.has(g.regra)), max = Math.max(1, ...abertos.map(g => g.total));
    return abertos.map(g => {
      const pr = listaPrazos.filter(p => p.regra === g.regra && p.faltam >= 0)[0], porque = [`${g.casos.length} ${g.casos.length > 1 ? 'casos somam' : 'caso soma'} R$ ${M.fmt(g.total)}`];
      let pontos = g.total / max * 35;
      if (pr && pr.faltam <= 15) { pontos += pr.faltam <= 2 ? 30 : pr.faltam <= 7 ? 22 : 12; porque.push(pr.faltam === 0 ? 'o prazo de cancelamento acaba hoje' : `restam ${pr.faltam} ${pr.faltam > 1 ? 'dias' : 'dia'} para cancelar`); }
      if (g.tipo === 'cliente') { pontos += 25; porque.push('há cliente esperando'); }
      if (g.padroes.length) { pontos += 12; porque.push(`a causa parece única: ${g.padroes.map(p => p.valor.replace(/^destino /, 'entregas para ')).join(' e ')}`); }
      else if (g.casos.length === 1) { pontos += 6; porque.push('é um caso só'); }
      return { regra: g.regra, tipo: g.tipo, nome: g.nome, pontos: Math.round(pontos), porque };
    }).sort((a, c) => c.pontos - a.pontos);
  }
  return { prazos, ordenar, faltam };
});
