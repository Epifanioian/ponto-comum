// Quem mais foi afetado? A partir de poucas reclamações, acha o que elas têm em comum
// e lista os outros pedidos na mesma situação, antes que o cliente precise reclamar.
// Só código e estatística. A IA entra antes, ao ler o que cada cliente escreveu.
(function (raiz, fabrica) {
  if (typeof module === 'object') module.exports = fabrica(require('./motor.js'));
  else raiz.Alcance = fabrica(raiz.Motor);
})(this, function (M) {
  const MIN = 3, MENOR = 5, CORTE_P = 0.05, TAXA = 0.1, // TAXA: fração mínima do grupo que reclama. Veio dos pedidos reais de 2017: grupo com 5% de queixas passava no teste, e os outros clientes estavam bem.
     dt = d => d.split('-').reverse().slice(0, 2).join('/');
  const NOMES = {
    nao_recebido: ['Pedidos que não chegaram', 'não recebeu'], faltou_item: ['Entregas incompletas', 'recebeu faltando'], produto_errado: ['Produtos trocados ou com nome errado', 'recebeu errado'],
    avaria: ['Produtos com defeito', 'recebeu com defeito'], cobranca: ['Cobranças erradas', 'foi cobrado errado'], nota: ['Problemas com a nota fiscal', 'ficou sem a nota certa'],
  };
  const TRACO = { oferta: v => `comprados na oferta “${v}”`, canal: v => `vendidos no ${v}`, vendedor: v => `do vendedor ${v}`, origem: v => `saídos de ${v}`, produto: v => `de ${v}`, transportadora: v => `levados pela ${v}`, destino: v => `para ${v}`, envio: v => `enviados em ${dt(v)}` };

  // Traços de cada pedido. Pedido cancelado fica fora da conta.
  function preparar(b) {
    const nota = new Map(), cte = new Map(), chave = new Map(b.notas.map(n => [n.chave, n.pedido]));
    for (const n of b.notas) if (M.papel(n) === 'venda' && !nota.has(n.pedido)) nota.set(n.pedido, n);
    for (const c of b.ctes || []) for (const k of c.chaves) if (chave.has(k) && !cte.has(chave.get(k))) cte.set(chave.get(k), c);
    return b.pedidos.filter(p => p.status !== 'cancelado').map(p => ({ pedido: p.pedido, tracos: [['canal', p.canal], ['oferta', p.oferta], ['vendedor', p.vendedor], ['origem', p.origem], ...[...new Set(p.itens.map(i => i.nome))].map(x => ['produto', x]), ['transportadora', cte.get(p.pedido)?.transportadora || p.transportadora], ['destino', nota.get(p.pedido)?.ufDest || p.uf], ['envio', cte.get(p.pedido)?.data || p.envio]].filter(x => x[1]) }));
  }

  // Chance de ver "k" ou mais reclamações num grupo de "n", se elas estivessem espalhadas ao acaso (hipergeométrica).
  const LF = [0]; const lf = n => { for (let i = LF.length; i <= n; i++) LF[i] = LF[i - 1] + Math.log(i); return LF[n]; }, lc = (n, k) => lf(n) - lf(k) - lf(n - k);
  function acaso(k, n, K, N) { let p = 0; for (let i = k; i <= Math.min(n, K); i++) if (n - i <= N - K) p += Math.exp(lc(K, i) + lc(N - K, n - i) - lc(N, n)); return Math.min(1, p); }

  const guardados = new WeakMap(), grupos = pop => { if (!guardados.has(pop)) guardados.set(pop, montaGrupos(pop)); return guardados.get(pop); };
  function montaGrupos(pop) { // cada traço sozinho e cada par de traços diferentes
    const g = new Map();
    const poe = (ts, id) => { const k = ts.map(t => t.join('=')).join(' + '); if (!g.has(k)) g.set(k, { tracos: ts, ids: new Set() }); g.get(k).ids.add(id); };
    for (const { pedido, tracos } of pop) tracos.forEach((a, i) => { poe([a], pedido); tracos.slice(i + 1).forEach(c => { if (c[0] !== a[0]) poe([a, c], pedido); }); });
    const l = [...g.values()].filter(x => x.ids.size >= MENOR && x.ids.size < pop.length * 0.6);
    // índice: em que grupos cada pedido está. Só olha os grupos em que alguém reclamou, e não todos.
    l.de = new Map(); l.forEach((x, i) => { for (const p of x.ids) { if (!l.de.has(p)) l.de.set(p, []); l.de.get(p).push(i); } }); return l;
  }

  // entregue: pedidos que já constam como entregues, que não recebem aviso de atraso.
  // reclamou: Map(tipo -> Set de pedidos). bem: pedidos cujo cliente disse que está tudo certo. resolvido: já devolvidos ou estornados.
  function buscar(pop, reclamou, { bem = new Set(), resolvido = new Set(), entregue = new Set(), min = MIN, corteP = CORTE_P, taxa = TAXA } = {}) {
    const gs = grupos(pop), N = pop.length, todos = new Set(pop.map(p => p.pedido)), sinais = [];
    for (const [tipo, ids] of reclamou) {
      let resta = new Set([...ids].filter(x => todos.has(x)));
      for (let volta = 0; volta < 3 && resta.size >= min; volta++) {
        const K = resta.size, conta = new Map(); let melhor = null; for (const p of resta) for (const i of gs.de.get(p) || []) conta.set(i, (conta.get(i) || 0) + 1);
        for (const i of [...conta.keys()].sort((a, c) => a - c)) {
          const g = gs[i], k = conta.get(i), n = g.ids.size; if (k < min) continue;
          const dentro = k / n, fora = (K - k) / Math.max(1, N - n); if (dentro < fora * 3 || dentro < taxa) continue;
          const p = Math.min(1, acaso(k, n, K, N) * gs.length); // corrige por ter testado muitos grupos
          if (p <= corteP && (!melhor || p < melhor.p * 0.999 || (p <= melhor.p * 1.001 && g.tracos.length < melhor.tracos.length))) melhor = { tipo, tracos: g.tracos, p, dentro, fora, n, quem: [...resta].filter(x => g.ids.has(x)), ids: g.ids, foraK: K - k, foraN: N - n };
        }
        if (!melhor) break;
        const outros = [...melhor.ids].filter(x => !ids.has(x)), pronto = x => resolvido.has(x) || (tipo === 'nao_recebido' && entregue.has(x)), livres = outros.filter(x => !bem.has(x) && !pronto(x));
        sinais.push({ chave: 'alcance:' + tipo + ':' + melhor.tracos.map(t => t.join('=')).join('+'), tipo, nome: NOMES[tipo][0], tracos: melhor.tracos, onde: melhor.tracos.map(([d, v]) => TRACO[d](v)).join(', '), p: melhor.p, nivel: melhor.p < 0.001 ? 'forte' : 'moderado', total: melhor.n, reclamaram: melhor.quem, bem: outros.filter(x => bem.has(x)), resolvidos: outros.filter(x => !bem.has(x) && pronto(x)), avisar: livres, dentro: melhor.dentro, fora: melhor.fora, foraK: melhor.foraK, foraN: melhor.foraN });
        resta = new Set([...resta].filter(x => !melhor.ids.has(x)));
      }
    }
    return sinais.sort((a, c) => c.avisar.length - a.avisar.length || a.p - c.p);
  }

  // Liga as leituras das mensagens ao lote.
  function analisar(b, leituras, limiar = {}) { // [{ pedido, r }]
    const reclamou = new Map(), bem = new Set(), resolvido = new Set([...b.devolucoes.map(d => d.pedido), ...b.repasses.filter(r => r.estorno > 0).map(r => r.pedido)]);
    for (const { pedido, r } of leituras) { if (!r.problemas.length) bem.add(pedido); for (const { tipo } of r.problemas) if (NOMES[tipo]) { if (!reclamou.has(tipo)) reclamou.set(tipo, new Set()); reclamou.get(tipo).add(pedido); } }
    return buscar(preparar(b), reclamou, { ...limiar, bem, resolvido, entregue: new Set(b.pedidos.filter(p => p.status === 'entregue').map(p => p.pedido)) });
  }

  // Linha do tempo: refaz a análise dia a dia, só com o que já se sabia em cada dia.
  // Responde quando o alerta teria saído e quem reclamou depois dele. A situação da entrega é a de hoje, porque o lote não guarda o histórico.
  function linhaDoTempo(b, leituras, s, limiar = {}) { // leituras: [{ pedido, r, data }]
    const doGrupo = new Set([...s.reclamaram, ...s.avisar, ...s.bem, ...s.resolvidos]), com = leituras.filter(l => l.data), datas = com.filter(l => s.reclamaram.includes(l.pedido) && l.r.problemas.some(p => p.tipo === s.tipo));
    if (new Set(datas.map(l => l.pedido)).size < s.reclamaram.length) return null; // sem data em todas, a conta enganaria
    const dias = [], fim = com.map(l => l.data).sort().pop(); let alerta = null;
    for (let t = Date.parse(datas.map(l => l.data).sort()[0]); t <= Date.parse(fim) && dias.length < 120; t += 864e5) {
      const dia = new Date(t).toISOString().slice(0, 10), ate = com.filter(l => l.data <= dia), quem = [...new Set(datas.filter(l => l.data === dia).map(l => l.pedido))];
      if (!alerta) { const x = analisar({ ...b, pedidos: b.pedidos.filter(p => p.data <= dia) }, ate, limiar).find(x => x.tipo === s.tipo && x.avisar.filter(p => doGrupo.has(p)).length >= x.avisar.length / 2); if (x) alerta = { dia, reclamaram: x.reclamaram.length, avisar: x.avisar }; }
      dias.push({ dia, quem, depois: !!alerta && alerta.dia < dia });
    }
    const depois = alerta ? dias.filter(d => d.depois).flatMap(d => d.quem).filter(p => alerta.avisar.includes(p)) : [];
    return { dias, alerta, depois };
  }

  // Confirmação: pergunta a 3 clientes do grupo antes de avisar todos. Um "sim" isolado pede mais 3.
  const PERGUNTA = {
    nao_recebido: 'Queremos confirmar a entrega do seu pedido. Ele já chegou?', faltou_item: 'Queremos conferir a sua entrega. Veio tudo o que você comprou?', produto_errado: 'Queremos conferir a sua entrega. O produto e o nome vieram como você pediu?',
    avaria: 'Queremos saber como chegou o seu produto. Ele está funcionando bem?', cobranca: 'Queremos conferir a sua cobrança. O valor está igual ao da compra?', nota: 'Queremos conferir a sua nota fiscal. Você recebeu a nota, e os dados estão certos?',
  };
  const pergunta = (tipo, pedido, atendente = '') => `Olá!\n\n${PERGUNTA[tipo]} Responda 1 para sim ou 2 para não.\n\nPedido ${pedido}\n\n${atendente ? atendente + '\nAtendimento' : 'Equipe de atendimento'}`;
  function amostra(lista, n = 3) { const q = Math.min(n, lista.length); return Array.from({ length: q }, (_, i) => lista[Math.floor((i + 0.5) * lista.length / q)]); } // espalhada na lista, para não pegar só os primeiros
  function decidir(resp) { // lista de 'sim' (foi afetado), 'nao' (está bem) ou vazio (sem resposta)
    const sim = resp.filter(x => x === 'sim').length, nao = resp.filter(x => x === 'nao').length, n = sim + nao;
    if (sim >= 2) return 'avisar';
    if (n < Math.min(3, resp.length)) return 'esperar';
    if (n >= 6 || !sim) return 'descartar';
    return 'mais';
  }

  // Que pistas o lote tem? Sem transportadora, destino e envio, a busca só enxerga canal e produto.
  function cobertura(b) { const pop = preparar(b); return /* oferta fica fora: pedido sem oferta é normal */ [['canal', 'canal'], ['produto', 'produto'], ['transportadora', 'transportadora'], ['destino', 'estado de destino'], ['envio', 'data de envio']].map(([k, nome]) => ({ k, nome, com: pop.filter(p => p.tracos.some(t => t[0] === k)).length, de: pop.length })); }

  // Mapa: divide os pedidos em quem tem os dois traços, só um deles ou nenhum. É o desenho dos círculos.
  const ROTULO = { oferta: v => v, canal: v => v, vendedor: v => v, origem: v => 'De ' + v, produto: v => v, transportadora: v => v, destino: v => 'Para ' + v, envio: v => 'Enviados em ' + v.split('-').reverse().slice(0, 2).join('/') };
  const OUTROS = { oferta: 'Outras compras', canal: 'Outros canais', vendedor: 'Outros vendedores', origem: 'Outras origens', produto: 'Outros produtos', transportadora: 'Outras transportadoras', destino: 'Outros destinos', envio: 'Outros dias' };
  const UM = { oferta: 'uma oferta', canal: 'um canal', vendedor: 'um vendedor', origem: 'uma origem', produto: 'um produto', transportadora: 'uma transportadora', destino: 'um destino', envio: 'um dia de envio' };
  function mapa(b, leituras, s) {
    const recl = new Set(leituras.filter(l => l.r.problemas.some(p => p.tipo === s.tipo)).map(l => l.pedido)), av = new Set(s.avisar), tem = (p, t) => p.tracos.some(x => x[0] === t[0] && x[1] === t[1]);
    const m = { rotulos: s.tracos.map(([d, v]) => ROTULO[d](v)), dentro: [], so: s.tracos.length > 1 ? s.tracos.map((_, i) => ({ nome: OUTROS[s.tracos[1 - i][0]], pedidos: [] })) : [], fora: [], comum: s.tracos.map(([d]) => UM[d]).join(' e ') };
    for (const p of preparar(b)) {
      const t = s.tracos.map(x => tem(p, x)), x = { pedido: p.pedido, e: recl.has(p.pedido) ? 'r' : av.has(p.pedido) ? 'a' : 'o' };
      (t.every(Boolean) ? m.dentro : t.some(Boolean) ? m.so[t.indexOf(true)].pedidos : m.fora).push(x);
    }
    for (const l of [m.dentro, m.fora, ...m.so.map(x => x.pedidos)]) l.sort((a, c) => 'rao'.indexOf(a.e) - 'rao'.indexOf(c.e));
    return m;
  }

  // Pedido de correção para quem cuida da causa. Diz o que os dados mostram e o que verificar, sem culpar ninguém.
  const DONO = { nao_recebido: 'Logística', faltou_item: 'Expedição', produto_errado: 'Expedição', avaria: 'Qualidade', cobranca: 'Financeiro', nota: 'Setor fiscal' };
  const VERIFICAR = {
    nao_recebido: 'Veja onde estes pedidos pararam: separação, coleta ou transporte. Antes de enviar outros do mesmo jeito, confirme se o caminho está normal.', faltou_item: 'Confira a separação e o peso dos volumes deste grupo.',
    produto_errado: 'Confira a separação e a gravação dos nomes neste grupo. Se ainda houver pedidos iguais sem sair, revise antes do envio.', avaria: 'Confira o estoque e a embalagem deste grupo. Se houver defeito, separe as unidades que restam.',
    cobranca: 'Compare o valor cobrado com o valor de cada pedido e procure uma regra de preço ou frete em comum.', nota: 'Confira se as notas deste grupo foram emitidas, enviadas e com os dados certos.',
  };
  const NA_OFERTA = 'Compare o que a oferta promete com o que o sistema manda separar: anúncio, cadastro do kit e lista de separação.';
  // Prova da causa: quando o grupo é uma oferta, compara o anúncio da loja com o cadastro que a expedição usa.
  function prova(b, s) {
    const t = s.tracos.find(x => x[0] === 'oferta'), o = t && (b.ofertas || []).filter(x => x.oferta === t[1]); if (!o?.length) return null;
    const l = o.find(x => x.anuncio !== x.cadastro) || o[0], nome = b.pedidos.flatMap(p => p.itens).find(i => i.cod === l.cod)?.nome || l.cod;
    return { oferta: l.oferta, nome, anuncio: l.anuncio, cadastro: l.cadastro, difere: l.anuncio !== l.cadastro };
  }
  // Cada caso vira tarefas por setor. O caso só fecha quando todas terminam.
  function tarefas(s, avisados, pv, confirmaram = 0) {
    const n = (q, um, varios) => q === 1 ? um : varios.replace('#', q), dono = DONO[s.tipo], of = s.tracos.some(x => x[0] === 'oferta');
    return [
      { id: 'responder', setor: 'Atendimento', texto: confirmaram ? `Responder os ${s.reclamaram.length + confirmaram} clientes que reclamaram ou confirmaram o problema` : n(s.reclamaram.length, 'Responder o cliente que reclamou', 'Responder os # clientes que reclamaram') },
      ...(avisados.length ? [{ id: 'avisar', setor: 'Atendimento', texto: n(avisados.length, 'Avisar o cliente que pode ter sido afetado', 'Avisar os # clientes que podem ter sido afetados') }] : []),
      ...(of ? [{ id: 'loja', setor: 'Loja virtual', texto: 'Decidir se a oferta continua no ar até a correção' }] : []),
      { id: 'causa', setor: pv?.difere ? 'Cadastro' : dono, texto: pv?.difere ? `Acertar o kit “${pv.oferta}”: o anúncio diz ${pv.anuncio}, e o cadastro separa ${pv.cadastro}` : 'Achar e corrigir a causa' },
      pv?.difere ? { id: 'conferir', setor: 'Cadastro', texto: 'Ligar uma trava para o mesmo erro não voltar' } : { id: 'conferir', setor: dono, texto: 'Conferir se os próximos pedidos saem certos' },
    ].map(t => ({ ...t, est: 0, quem: '' }));
  }
  const causa = (s, pv) => `${s.nome}: pedidos ${s.onde}\n\nPara: ${pv?.difere ? 'Cadastro e ' : ''}${DONO[s.tipo]}\n\nO que os dados mostram: ${s.reclamaram.length} de ${s.total} pedidos deste grupo têm reclamação. No resto do lote, são ${s.foraK} de ${s.foraN}. É uma pista da causa, e precisa de confirmação.${pv?.difere ? `\n\nO que os sistemas mostram: o anúncio promete ${pv.anuncio} de ${pv.nome}, e o cadastro manda separar ${pv.cadastro}. Enquanto isso não mudar, novos pedidos da oferta podem sair incompletos.` : ''}\n\nO que verificar: ${s.tracos.some(x => x[0] === 'oferta') ? NA_OFERTA : VERIFICAR[s.tipo]}\n\nPedidos com reclamação: ${s.reclamaram.join(', ')}\nNa mesma situação: ${s.avisar.join(', ') || 'nenhum'}\n\nResponda com a causa encontrada e o que foi corrigido.`;

  // Depois do aviso: quem do grupo reclamou do mesmo problema desde que o caso foi aberto.
  function acompanhar(caso, leituras) {
    const antes = new Set(caso.reclamaram), grupo = new Set(caso.grupo), av = new Set(caso.avisados), novos = [...new Set(leituras.filter(l => grupo.has(l.pedido) && !antes.has(l.pedido) && l.r.problemas.some(p => p.tipo === caso.tipo)).map(l => l.pedido))];
    return { novos, avisados: novos.filter(p => av.has(p)) };
  }

  // Aviso para quem ainda não reclamou. Fala em possibilidade, porque é isso que os dados mostram, e não promete nada.
  const AVISO = {
    nao_recebido: 'Notamos que alguns pedidos parecidos com o seu estão demorando mais do que o normal, e o seu pode estar entre eles. Já estamos acompanhando a entrega e avisamos você assim que houver novidade.\n\nSe o pedido já chegou, pode desconsiderar esta mensagem.',
    faltou_item: 'Notamos que alguns pedidos parecidos com o seu podem ter saído incompletos. Quando puder, confira se veio tudo o que você comprou e nos conte se faltar algo.',
    produto_errado: 'Notamos que alguns pedidos parecidos com o seu podem ter ido com o produto ou o nome trocado. Quando puder, confira o seu e nos conte se algo estiver diferente do que você pediu.',
    avaria: 'Notamos que algumas unidades do produto que você comprou podem ter vindo com defeito. Quando puder, confira a sua e nos conte se houver algum problema.',
    cobranca: 'Notamos uma diferença de valor em algumas cobranças parecidas com a sua. Já estamos conferindo e avisamos você se houver algo a corrigir.',
    nota: 'Notamos que alguns clientes não receberam a nota fiscal corretamente. Já estamos conferindo a sua. Se precisar dela com urgência, é só responder a esta mensagem.',
  };
  const aviso = (tipo, pedido, atendente = '') => `Olá!\n\nEstamos falando sobre o seu pedido ${pedido}. ${AVISO[tipo]}\n\n${atendente ? atendente + '\nAtendimento' : 'Equipe de atendimento'}`;

  // ---------- prova: lotes sorteados em que se sabe quem foi afetado ----------
  function sorteio(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const loteDe = (n, um) => Array.from({ length: n }, (_, i) => ({ pedido: 'S' + i, tracos: [['canal', um(['A', 'B', 'Site'])], ['produto', um(['garrafa', 'capinha', 'mochila', 'copo', 'bolsa'])], ['transportadora', um(['T1', 'T2', 'T3', 'T4'])], ['destino', um(['SP', 'CE', 'RJ', 'MG', 'BA', 'PE'])], ['envio', um(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07', '2026-12-08'])]] }));
  const alvoDe = (pop, um) => { const a = um(['transportadora', 'produto']), c = um(['destino', 'envio']), ref = um(pop).tracos; return [ref.find(t => t[0] === a), ref.find(t => t[0] === c)]; };
  const dentroDe = (p, alvo) => alvo.every(([d, x]) => p.tracos.some(t => t[0] === d && t[1] === x));
  // falha: fração do grupo que foi afetada. reclama: fração dos afetados que já escreveu. ruido: reclamação solta nos demais.
  function simular({ vezes = 200, pedidos = 300, falha = 0.7, reclama = 0.25, ruido = 0.02, semente = 1 } = {}) {
    const r = sorteio(semente), r2 = sorteio(semente + 99991), um = l => l[Math.floor(r() * l.length)], T = { vezes, achou: 0, afetados: 0, alcancados: 0, avisados: 0, certos: 0, falsos: 0, avisadosC: 0, certosC: 0, alcancadosC: 0, achouC: 0, falsosC: 0, avisosFalsos: 0, avisosFalsosC: 0 };
    const passa = (s, certo) => { const ids = [...s.avisar]; for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(r2() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; } let q = ids.slice(0, 3).map(x => certo(x) ? 'sim' : 'nao'), d = decidir(q); if (d === 'mais') { q = ids.slice(0, 6).map(x => certo(x) ? 'sim' : 'nao'); d = decidir(q); } return d === 'avisar'; };
    for (let v = 0; v < vezes; v++) {
      const pop = loteDe(pedidos, um), alvo = alvoDe(pop, um), doGrupo = p => dentroDe(p, alvo), afet = new Set(pop.filter(p => doGrupo(p) && r() < falha).map(p => p.pedido)), recl = new Set(pop.filter(p => afet.has(p.pedido) ? r() < reclama : r() < ruido).map(p => p.pedido));
      const s = buscar(pop, new Map([['nao_recebido', recl]])), av = new Set(s.flatMap(x => x.avisar)), quietos = [...afet].filter(x => !recl.has(x));
      T.afetados += quietos.length; const ok = quietos.filter(x => av.has(x)).length; T.alcancados += ok; T.avisados += av.size; T.certos += ok; if (ok) T.achou++;
      const avC = new Set(s.filter(x => passa(x, p => afet.has(p))).flatMap(x => x.avisar)), okC = quietos.filter(x => avC.has(x)).length; T.avisadosC += avC.size; T.certosC += okC; T.alcancadosC += okC; if (okC) T.achouC++;
      // o mesmo lote sem falha nenhuma: só reclamações soltas, na mesma quantidade
      const solto = new Set(); while (solto.size < recl.size) solto.add(um(pop).pedido); const f = buscar(pop, new Map([['nao_recebido', solto]])), fC = f.filter(x => passa(x, () => r2() < ruido)); if (f.length) T.falsos++; if (fC.length) T.falsosC++; T.avisosFalsos += f.reduce((t, x) => t + x.avisar.length, 0); T.avisosFalsosC += fC.reduce((t, x) => t + x.avisar.length, 0);
    }
    return T;
  }
  // Quantos dias antes? A falha é a mesma, mas as reclamações chegam aos poucos, em "dias" dias, e a análise roda todo dia.
  // vai: fração dos afetados que reclamaria um dia. Mede quem estava na lista antes de reclamar.
  function simularTempo({ vezes = 30, pedidos = 1000, falha = 0.7, vai = 0.6, ruido = 0.02, dias = 10, semente = 1 } = {}) {
    const r = sorteio(semente), um = l => l[Math.floor(r() * l.length)], T = { vezes, achou: 0, reclamariam: 0, antes: 0, dia: 0, dias, falsos: 0, falsosC: 0 };
    for (let v = 0; v < vezes; v++) {
      const pop = loteDe(pedidos, um), alvo = alvoDe(pop, um), afet = new Set(pop.filter(p => dentroDe(p, alvo) && r() < falha).map(p => p.pedido)), quando = new Map();
      for (const p of pop) if (afet.has(p.pedido) ? r() < vai : r() < ruido) quando.set(p.pedido, 1 + Math.floor(r() * dias));
      const rodar = (q, d) => buscar(pop, new Map([['nao_recebido', new Set([...q].filter(x => x[1] <= d).map(x => x[0]))]])), certo = new Set(pop.filter(p => dentroDe(p, alvo)).map(p => p.pedido));
      const listado = new Map(); let primeiro = 0;
      for (let d = 1; d <= dias; d++) for (const x of rodar(quando, d)) { for (const p of x.avisar) if (!listado.has(p)) listado.set(p, d); if (!primeiro && x.avisar.filter(p => certo.has(p)).length >= x.avisar.length / 2) primeiro = d; }
      // sem falha nenhuma: a mesma quantidade de reclamações soltas, também olhada todo dia
      const solto = new Map(); while (solto.size < quando.size) solto.set(um(pop).pedido, 1 + Math.floor(r() * dias));
      let f = 0, fC = 0; for (let d = 1; d <= dias; d++) for (const x of rodar(solto, d)) { f = 1; if (decidir(amostra(x.avisar).map(() => r() < ruido ? 'sim' : 'nao')) === 'avisar') fC = 1; }
      T.falsos += f; T.falsosC += fC;
      const rec = [...quando].filter(q => afet.has(q[0])); T.reclamariam += rec.length; T.antes += rec.filter(q => listado.get(q[0]) < q[1]).length; if (primeiro) { T.achou++; T.dia += primeiro; }
    }
    return T;
  }
  // Três formas de trabalhar, nos mesmos lotes sorteados e no mesmo ritmo de 10 dias:
  // responder só quem reclama, avisar no primeiro sinal, ou fazer como o agente: perguntar a 3, esperar 2 confirmações e só então avisar.
  // silencio: fração dos clientes consultados que não responde. Cada cliente recebe no máximo um aviso.
  function comparar({ vezes = 30, pedidos = 1000, falha = 0.7, vai = 0.6, ruido = 0.02, dias = 10, silencio = 0.3, semente = 1 } = {}) {
    const r = sorteio(semente), um = l => l[Math.floor(r() * l.length)], zero = () => ({ antes: 0, certos: 0, avisos: 0, engano: 0, lotesEngano: 0, decisoes: 0, perguntas: 0 }), T = { vezes, afetados: 0, reclamariam: 0, sinal: zero(), agente: zero() };
    const vive = (pop, quando, tem, T1, comFalha) => {
      for (const modo of ['sinal', 'agente']) {
        const t = T1[modo], avisado = new Map(), cf = new Map(); let errou = 0;
        for (let d = 1; d <= dias; d++) {
          const rec = new Set([...quando].filter(x => x[1] <= d && !(avisado.get(x[0]) < x[1])).map(x => x[0]));
          for (const s of buscar(pop, new Map([['nao_recebido', rec]]))) {
            const livres = s.avisar.filter(p => !avisado.has(p)); if (!livres.length) continue; let v = 'avisar';
            if (modo === 'agente') {
              if (!cf.has(s.chave)) cf.set(s.chave, { ids: [], resp: {} }); const c = cf.get(s.chave); if (c.fim) continue;
              for (const n of [3, 6]) if (c.ids.length < n && !['avisar', 'descartar'].includes(c.ids.length ? decidir(c.ids.map(p => c.resp[p])) : '')) { // quem não responde é trocado por outro, até 6
                for (const p of amostra(livres.filter(p => !c.ids.includes(p)), Math.max(0, n - c.ids.length))) { c.ids.push(p); c.resp[p] = r() < silencio ? '' : tem(p) ? 'sim' : 'nao'; t.perguntas++; } }
              v = decidir(c.ids.map(p => c.resp[p])); if (v === 'descartar') { c.fim = 1; continue; } if (v !== 'avisar') continue; if (!c.ok) { c.ok = 1; t.decisoes++; }
            } else if (!cf.has(s.chave)) { cf.set(s.chave, 1); t.decisoes++; }
            for (const p of livres) { avisado.set(p, d); if (comFalha) { t.avisos++; if (tem(p)) t.certos++; } else { t.engano++; errou = 1; } }
          }
        }
        if (comFalha) for (const [p, d] of quando) if (tem(p) && avisado.get(p) < d) t.antes++;
        t.lotesEngano += errou;
      }
    };
    for (let v = 0; v < vezes; v++) {
      const pop = loteDe(pedidos, um), alvo = alvoDe(pop, um), afet = new Set(pop.filter(p => dentroDe(p, alvo) && r() < falha).map(p => p.pedido)), quando = new Map();
      for (const p of pop) if (afet.has(p.pedido) ? r() < vai : r() < ruido) quando.set(p.pedido, 1 + Math.floor(r() * dias));
      T.afetados += afet.size; T.reclamariam += [...quando.keys()].filter(p => afet.has(p)).length; vive(pop, quando, p => afet.has(p), T, true);
      const solto = new Map(); while (solto.size < quando.size) solto.set(um(pop).pedido, 1 + Math.floor(r() * dias)); const azar = new Set(pop.filter(() => r() < ruido).map(p => p.pedido)); vive(pop, solto, p => azar.has(p), T, false);
    }
    return T;
  }
  return { comparar, prova, tarefas, mapa, cobertura, causa, acompanhar, DONO, linhaDoTempo, pergunta, amostra, decidir, simularTempo, MIN, NOMES, preparar, acaso, buscar, analisar, aviso, simular };
});
