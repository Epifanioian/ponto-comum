// Conciliação: pedido, nota, repasse e devolução contam a mesma história?
// Todo valor é calculado aqui. A IA só lê mensagens e escreve avisos, e as funções do fim conferem as duas coisas.
(function (raiz, fabrica) {
  if (typeof module === 'object') module.exports = fabrica(require('./motor.js'));
  else raiz.Concilia = fabrica(raiz.Motor);
})(this, function (M) {
  const { r2, fmt, igual } = M;
  const CONTRATOS = { // percentual sobre produtos menos desconto, taxa fixa por pedido, prazo do repasse em dias
    'Marketplace A': { pct: 16, fixa: 5, prazo: 14 },
    'Marketplace B': { pct: 14, fixa: 4, prazo: 14 },
    'Site próprio': { pct: 4, fixa: 0, prazo: 5 },
  };
  const REGRAS = {
    repasse_menor: ['recuperar', 'Repasse menor que o contrato'],
    repasse_ausente: ['recuperar', 'Venda sem repasse'],
    estorno_sem_devolucao: ['recuperar', 'Estorno sem devolução registrada'],
    estorno_maior: ['recuperar', 'Estorno maior que a devolução'],
    frete_acima: ['recuperar', 'Frete cobrado acima do previsto'],
    cte_duplicado: ['recuperar', 'Frete cobrado duas vezes'],
    cte_sem_nota: ['recuperar', 'Frete sem venda correspondente'],
    virada: ['regularizar', 'Alíquota de 2026 em nota de 2027'],
    erro_fiscal: ['regularizar', 'Erro fiscal dentro da nota'],
    cadastro: ['regularizar', 'Cadastro de produto diferente'],
    devolucao_sem_nota: ['regularizar', 'Devolução sem nota'],
    devolucao_difere: ['regularizar', 'Nota de devolução errada'],
    nota_devolucao_sem_produto: ['regularizar', 'Nota de devolução sem produto de volta'],
    sem_nota: ['regularizar', 'Venda sem nota'],
    nota_difere: ['regularizar', 'Nota diferente do pedido'],
    nota_duplicada: ['regularizar', 'Duas notas para o mesmo pedido'],
    cancelado_com_nota: ['regularizar', 'Pedido cancelado com nota ativa'],
    nota_sem_pedido: ['regularizar', 'Nota sem pedido'],
    entrega_contestada: ['cliente', 'Cliente diz que não recebeu'],
    entrega_atrasada: ['cliente', 'Cliente espera pedido em trânsito'],
    entrega_incompleta: ['cliente', 'Faltou item na entrega'],
    devolucao_nao_registrada: ['cliente', 'Cliente devolveu e não há registro'],
    cobranca_difere: ['cliente', 'Cobrança diferente do pedido'],
    produto_errado: ['cliente', 'Produto trocado ou personalizado errado'],
    avaria: ['cliente', 'Produto com defeito sem solução'],
    nota_pedida: ['cliente', 'Cliente reclama da nota fiscal'],
  };

  // ---------- leitura dos arquivos ----------
  function valor(t) {
    t = String(t ?? '').replace(/[R$\s]/g, '');
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ''); // 1.234 é mil duzentos e trinta e quatro
    const n = Number(t || 0);
    if (!Number.isFinite(n)) throw new Error('Valor inválido: ' + t);
    return n;
  }
  const idPedido = t => String(t ?? '').trim().replace(/^#\s*/, '').toUpperCase();
  const plano = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  // Canal sem contrato preenchido devolve undefined, e nada é calculado para ele.
  const contratoDe = (contratos, canal) => { const k = Object.keys(contratos).find(x => plano(x) === plano(canal)); return k && !contratos[k].novo ? contratos[k] : undefined; };
  function iso(t) { // aceita 2026-12-31 e 31/12/2026, e recusa datas que não existem
    t = String(t ?? '').trim().slice(0, 10);
    const m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); if (m) t = `${m[3]}-${m[2]}-${m[1]}`;
    const d = new Date(t + 'T00:00:00Z');
    return /^\d{4}-\d{2}-\d{2}$/.test(t) && !isNaN(d) && d.toISOString().startsWith(t) ? t : '';
  }
  function csv(txt) {
    const linhas = []; let campo = '', linha = [], aspas = false;
    txt = txt.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const sep = txt.split('\n')[0].includes(';') ? ';' : ',';
    for (let i = 0; i <= txt.length; i++) {
      const c = txt[i];
      if (aspas) { if (c === '"' && txt[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false; else if (c === undefined) throw new Error('CSV com aspas sem fechar.'); else campo += c; }
      else if (c === '"') aspas = true;
      else if (c === sep) { linha.push(campo); campo = ''; }
      else if (c === '\n' || c === undefined) { linha.push(campo); if (linha.some(x => x.trim())) linhas.push(linha); linha = []; campo = ''; }
      else campo += c;
    }
    const cab = (linhas.shift() || []).map(x => x.trim().toLowerCase());
    return linhas.map(l => Object.fromEntries(cab.map((k, i) => [k, (l[i] ?? '').trim()])));
  }
  const COLUNAS = {
    pedidos: ['pedido', 'canal', 'data', 'status', 'cod', 'produto', 'qtd', 'valor_unitario', 'frete', 'desconto'],
    repasses: ['pedido', 'data', 'bruto', 'comissao', 'taxa_fixa', 'estorno', 'liquido'],
    devolucoes: ['pedido', 'recebida_em'],
    mensagens: ['pedido', 'texto'],
    ofertas: ['oferta', 'cod', 'anuncio', 'cadastro'],
  };
  function carregar(arquivos) { // [{ nome, texto }]
    const b = { pedidos: [], notas: [], repasses: [], devolucoes: [], mensagens: [], ofertas: [], ctes: [], canceladas: 0, repetidas: 0 }, mapa = new Map(), cancelou = new Set();
    for (const { nome, texto } of arquivos) {
      if (/^\s*(\uFEFF)?</.test(texto)) {
        const ev = texto.match(/<(?:\w+:)?tpEvento>\s*(\d+)/);
        if (ev) { if (/^11011[12]$/.test(ev[1])) cancelou.add((texto.match(/<(?:\w+:)?ch(?:NFe|CTe)>\s*(\d{44})/) || [])[1]); continue; } // evento de nota, e não nota
        if (/<(?:\w+:)?infCte[\s>]/.test(texto)) { try { b.ctes.push(M.lerCTe(texto)); } catch (e) { throw new Error(`${nome}: ${e.message}`); } continue; }
        try { const n = M.lerNota(texto); n.pedido = idPedido(n.pedido); b.notas.push(n); } catch (e) { throw new Error(`${nome}: ${e.message}`); }
        continue;
      }
      const linhas = csv(texto);
      if (!linhas.length) throw new Error(`${nome}: arquivo sem linhas.`);
      const tipo = ['pedidos', 'repasses', 'devolucoes', 'mensagens', 'ofertas'].find(t => COLUNAS[t].every(c => c in linhas[0]));
      if (!tipo) throw new Error(`${nome}: não reconheci as colunas. Veja o modelo.`);
      if (tipo === 'ofertas') { // quanto o anúncio promete e quanto o cadastro manda separar
        for (const l of linhas) { const a = valor(l.anuncio), c = valor(l.cadastro); if (!(a >= 0 && c >= 0)) throw new Error(`${nome}: a oferta ${l.oferta} precisa das quantidades do anúncio e do cadastro.`); // Colunas extras em par, como preco_anuncio e preco_cadastro, também entram na comparação.
          const pares = { quantidade: [a, c] }, num = v => { try { return valor(v); } catch (e) { return v.toLowerCase(); } };
          for (const k of Object.keys(l)) { const x = k.match(/^(.+)_anuncio$/)?.[1]; if (x && l[k] !== '' && (l[x + '_cadastro'] ?? '') !== '') pares[x] = [num(l[k]), num(l[x + '_cadastro'])]; }
          b.ofertas.push({ oferta: l.oferta, cod: l.cod, anuncio: a, cadastro: c, inicio: iso(l.inicio || '') || null, pares }); }
        continue;
      }
      for (const l of linhas) {
        l.pedido = idPedido(l.pedido);
        if (tipo !== 'pedidos') {
          if (tipo === 'mensagens') { l.id = 'm' + (b.mensagens.length + 1); l.data = iso(l.data || '') || null; } // a data é opcional e só serve à linha do tempo
          if (tipo === 'devolucoes') {
            l.recebida_em = iso(l.recebida_em) || l.recebida_em;
            l.qtd = l.qtd ? valor(l.qtd) : null; // cod e qtd são opcionais
            if (l.qtd !== null && !(l.qtd > 0 && l.cod)) throw new Error(`${nome}: a devolução do pedido ${l.pedido} precisa de código e quantidade maior que zero.`);
          }
          if (tipo === 'repasses') l.data = iso(l.data) || l.data;
          if (tipo === 'repasses') for (const k of ['bruto', 'comissao', 'taxa_fixa', 'estorno', 'liquido']) l[k] = k === 'bruto' || k === 'liquido' ? valor(l[k]) : Math.abs(valor(l[k])); // extratos costumam trazer descontos negativos
          b[tipo].push(l); continue;
        }
        l.data = iso(l.data);
        if (!l.data) throw new Error(`${nome}: a data do pedido ${l.pedido} não é válida. Use 2026-12-31 ou 31/12/2026.`);
        let p = mapa.get(l.pedido);
        if (!p) { p = { pedido: l.pedido, canal: l.canal, data: l.data, status: /^cancel/i.test(l.status) ? 'cancelado' : l.status.toLowerCase(), frete: valor(l.frete), desconto: valor(l.desconto), previsto: l.frete_previsto ? valor(l.frete_previsto) : null, transportadora: l.transportadora || null, uf: l.uf ? l.uf.toUpperCase() : null, envio: iso(l.envio || '') || null, oferta: l.oferta || null, vendedor: l.vendedor || null, origem: l.origem ? l.origem.toUpperCase() : null, itens: [] }; mapa.set(l.pedido, p); b.pedidos.push(p); }
        p.itens.push({ cod: l.cod, nome: l.produto, qtd: valor(l.qtd), unit: valor(l.valor_unitario) });
      }
    }
    // Nota de correção costuma vir sem o número do pedido, mas cita a nota original.
    const porChave = new Map(b.notas.map(n => [n.chave, n]));
    for (const n of b.notas) if (!n.pedido && n.refNFe) n.pedido = porChave.get(n.refNFe)?.pedido || '';
    const cv = new Set(); b.ctes = b.ctes.filter(c => { if (c.chave && (cv.has(c.chave) || cancelou.has(c.chave))) return false; cv.add(c.chave); return true; });
    const vistas = new Set(), todas = b.notas;
    b.notas = todas.filter(n => { if (n.chave && vistas.has(n.chave)) { b.repetidas++; return false; } vistas.add(n.chave); if (cancelou.has(n.chave)) { b.canceladas++; return false; } return true; });
    if (!b.pedidos.length) throw new Error('Falta o arquivo de pedidos.');
    b.fiscal = todas.length + cancelou.size + b.repasses.length > 0; // só pedidos e mensagens: nada a conciliar, e não falta nota
    for (const p of b.pedidos) { p.produtos = r2(p.itens.reduce((s, i) => s + i.qtd * i.unit, 0)); p.total = r2(p.produtos + p.frete - p.desconto); }
    return b;
  }

  // Mensagens novas, para somar a um lote já carregado.
  function mensagensDe(texto) {
    const l = csv(texto); if (!l.length || !COLUNAS.mensagens.every(c => c in l[0])) throw new Error('O arquivo de mensagens precisa das colunas pedido e texto.');
    return l.filter(x => x.texto).map(x => ({ pedido: idPedido(x.pedido), texto: x.texto, data: iso(x.data || '') || null }));
  }

  // ---------- cruzamento ----------
  const maisDias = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const porPedido = lista => { const m = new Map(); for (const x of lista) { if (!m.has(x.pedido)) m.set(x.pedido, []); m.get(x.pedido).push(x); } return m; };
  function esperado(p, c) { return r2(p.total - r2((p.produtos - p.desconto) * c.pct / 100) - c.fixa); }

  // Compara, produto a produto, o que foi vendido, o que voltou e o que a nota de devolução registra.
  // O valor esperado é proporcional ao da nota original, já com desconto e sem frete.
  function compararDevolucao(vendas, retornos, recebidas) {
    const iv = vendas.flatMap(n => n.itens), ir = retornos.flatMap(n => n.itens), temQtd = recebidas.length > 0 && recebidas.every(r => r.qtd !== null && r.qtd !== undefined);
    const soma = (l, cod, f) => l.filter(i => i.cod === cod).reduce((s, i) => s + f(i), 0), liq = i => i.vProd - i.vDesc;
    const cods = [...new Set([...ir.map(i => i.cod), ...(temQtd ? recebidas.map(r => r.cod) : []), ...iv.map(i => i.cod)])], problemas = [], tipos = new Set();
    const diz = (t, s) => { tipos.add(t); problemas.push(s); };
    const linhas = cods.map(cod => {
      const o = iv.find(i => i.cod === cod), r = ir.find(i => i.cod === cod), nome = (o || r)?.nome || cod, vendida = soma(iv, cod, i => i.qtd), nota = soma(ir, cod, i => i.qtd), voltou = temQtd ? soma(recebidas, cod, i => i.qtd) : null;
      const base = voltou ?? Math.min(nota, vendida), unit = vendida ? soma(iv, cod, liq) / vendida : 0, vNota = r2(soma(ir, cod, liq)), l = { cod, nome, vendida, voltou, nota, vEsperado: r2(base * unit), vNota, cfopNota: r?.CFOP, cfopEsp: o && M.INVERSO[o.CFOP] };
      if (!retornos.length) return l;
      if (!o) { diz('produto', `${nome} não está na nota original.`); return l; }
      if (nota > vendida) diz('sobra', `${nome}: a nota devolve ${nota}, e só ${vendida === 1 ? 'foi vendida 1' : 'foram vendidas ' + vendida}.`);
      else if (voltou !== null && nota > voltou) diz('sobra', `${nome}: voltou ${voltou}, e a nota devolve ${nota}.`);
      else if (voltou !== null && nota < voltou) diz('falta', `${nome}: voltou ${voltou}, e a nota devolve ${nota}.`);
      if (nota && !igual(vNota, nota * unit, 0.02 * Math.max(1, nota))) diz('valor', `${nome}: a nota devolve R$ ${fmt(vNota)} por ${nota}, e pela nota original seriam R$ ${fmt(nota * unit)}.`);
      if (r && l.cfopEsp && r.CFOP !== l.cfopEsp) diz('cfop', `${nome}: CFOP ${r.CFOP}, e o esperado é ${l.cfopEsp}.`);
      if (r && r.pICMS !== null && o.pICMS !== null && !igual(r.pICMS, o.pICMS)) diz('imposto', `${nome}: ICMS de ${fmt(r.pICMS)}%, e a nota original usou ${fmt(o.pICMS)}%.`);
      return l;
    }).filter(l => l.nota || l.voltou || !temQtd);
    for (const r of retornos) if (r.refNFe && !vendas.some(v => v.chave === r.refNFe)) diz('produto', `A nota ${r.numero} cita uma nota que não é deste pedido.`);
    return { linhas, problemas, tipos: [...tipos], temQtd, vEsperado: r2(linhas.reduce((s, l) => s + l.vEsperado, 0)), vNota: r2(linhas.reduce((s, l) => s + l.vNota, 0)) };
  }

  function conciliar(b, contratos, corte) {
    const D = [], add = (regra, p, v, texto, mais) => D.push({ ...mais, regra, pedido: p.pedido, canal: p.canal || '', produtos: (p.itens || []).map(i => i.nome), valor: r2(v), texto });
    const estornadas = new Set(b.notas.filter(n => M.papel(n) === 'estorno').map(n => n.refNFe)); // nota estornada deixa de contar
    const doPapel = t => b.notas.filter(n => M.papel(n) === t && !estornadas.has(n.chave)), reducoes = porPedido(doPapel('reducao')), retornos = porPedido(doPapel('retorno'));
    const saidas = porPedido(doPapel('venda')), reps = porPedido(b.repasses), devs = porPedido(b.devolucoes);
    const devolvidas = new Set(doPapel('retorno').map(n => n.refNFe));
    const ids = new Set(b.pedidos.map(p => p.pedido));
    for (const p of b.pedidos) {
      const ns = saidas.get(p.pedido) || [], rs = reps.get(p.pedido) || [], dev = devs.get(p.pedido), canc = p.status === 'cancelado', n = ns[0];
      // nota
      if (!canc && !n && b.fiscal !== false) add('sem_nota', p, p.total, `Venda de R$ ${fmt(p.total)} sem nota emitida.`);
      const red = reducoes.get(p.pedido) || [], ret = retornos.get(p.pedido) || [];
      const vNotas = r2(ns.reduce((t, x) => t + x.vNF, 0) - red.reduce((t, x) => t + x.vNF, 0)), itensN = [...ns.flatMap(x => x.itens), ...red.flatMap(x => x.itens.map(i => ({ ...i, qtd: -i.qtd })))]; // um pedido pode sair em mais de uma nota
      const dup = ns.length > 1 && vNotas > p.total + 0.05;
      if (dup) add('nota_duplicada', p, vNotas - p.total, `Há ${ns.length} notas para o pedido: ${ns.map(x => x.numero).join(' e ')}. Juntas, passam do total em R$ ${fmt(vNotas - p.total)}.`);
      if (canc && n && !devolvidas.has(n.chave)) add('cancelado_com_nota', p, n.vNF, `Pedido cancelado, e a nota ${n.numero} de R$ ${fmt(n.vNF)} continua sem devolução.`);
      if (!canc && n && !dup) {
        const dif = [];
        for (const cod of new Set([...p.itens, ...itensN].map(i => i.cod))) {
          const q = l => l.filter(i => i.cod === cod).reduce((s, i) => s + i.qtd, 0), a = q(p.itens), c = q(itensN);
          if (a !== c) dif.push(`${[...p.itens, ...itensN].find(i => i.cod === cod).nome}: pedido ${a}, nota ${c}`);
        }
        if (dif.length || !igual(p.total, vNotas)) add('nota_difere', p, Math.abs(p.total - vNotas), `Pedido de R$ ${fmt(p.total)}, nota de R$ ${fmt(vNotas)}. ${dif.join('; ')}`.trim());
      }
      const cmp = n && (dev || ret.length) ? compararDevolucao(ns, ret, dev || []) : null;
      if (dev && n && !devolvidas.has(n.chave)) add('devolucao_sem_nota', p, cmp.temQtd ? cmp.vEsperado : n.vNF, `Produto recebido de volta em ${dev[0].recebida_em.split('-').reverse().join('/')}, sem nota de devolução para a nota ${n.numero}.`, { dev: cmp });
      else if (cmp && ret.length && !dev && !canc) add('nota_devolucao_sem_produto', p, ret.reduce((t, x) => t + x.vNF, 0), `A nota ${ret.map(x => x.numero).join(' e ')} registra devolução, e o recebimento do produto não foi registrado.`, { dev: cmp, retorno: ret[0] });
      else if (cmp && ret.length && dev && cmp.problemas.length) add('devolucao_difere', p, Math.abs(cmp.vNota - cmp.vEsperado), cmp.problemas.join(' '), { dev: cmp, retorno: ret[0] });
      // dinheiro
      const c = contratoDe(contratos, p.canal), vence = c && maisDias(p.data, c.prazo), estorno = r2(rs.reduce((s, r) => s + r.estorno, 0));
      if (estorno > 0 && !dev && !canc) add('estorno_sem_devolucao', p, estorno, estorno < p.total * 0.6 ? `O canal estornou parte do valor, R$ ${fmt(estorno)}. Confirme se houve acordo com o cliente.` : `O canal estornou R$ ${fmt(estorno)}, e não há devolução registrada.`);
      if (estorno > 0 && dev && !canc && cmp && cmp.temQtd) {
        // Teto generoso: o preço cheio do que voltou, mais o frete na mesma proporção. A sobra é o mínimo devolvido a mais.
        const base = p.produtos - p.desconto, teto = r2(cmp.vEsperado + (base > 0 ? p.frete * Math.min(1, cmp.vEsperado / base) : 0));
        if (estorno - teto > 0.05) add('estorno_maior', p, estorno - teto, `Voltou ${cmp.linhas.filter(l => l.voltou).map(l => `${l.voltou} de ${l.vendida} (${l.nome})`).join(', ')}, no valor de R$ ${fmt(cmp.vEsperado)}, e o canal estornou R$ ${fmt(estorno)}.`);
      }
      if (c && dev && !canc && !rs.length && n && vence < corte) { // devolveu só uma parte: o canal ainda deve o que ficou com o cliente
        const voltou = ret.filter(x => ns.some(y => y.chave === x.refNFe)).reduce((t, x) => t + x.vNF, 0), k = 1 - voltou / vNotas;
        if (voltou > 0 && k > 0.02) { const esp = r2(p.total * k - (p.produtos - p.desconto) * k * c.pct / 100 - c.fixa); add('repasse_ausente', p, esp, `Parte do pedido foi devolvida, e o repasse do restante, cerca de R$ ${fmt(esp)}, não veio.`); }
      }
      if (c && !canc && !dev) {
        const esp = esperado(p, c);
        if (!rs.length) { if (vence < corte && b.fiscal !== false) add('repasse_ausente', p, esp, `Repasse de R$ ${fmt(esp)} vencido em ${vence.split('-').reverse().join('/')}.`); }
        else {
          const veio = r2(rs.reduce((s, r) => s + r.liquido + r.estorno, 0)), com = r2(rs.reduce((s, r) => s + r.comissao, 0)), base = p.produtos - p.desconto;
          if (esp - veio > 0.05) add('repasse_menor', p, esp - veio, `Esperado R$ ${fmt(esp)}, recebido R$ ${fmt(veio)}. Comissão cobrada de ${fmt(com / base * 100)}%, contrato de ${fmt(c.pct)}%.`);
        }
      }
    }
    for (const n of doPapel('venda')) { // regras fiscais de cada nota
      const er = M.auditar(n).filter(e => e.nivel === 'erro'), p = b.pedidos.find(x => x.pedido === n.pedido); if (!er.length || !p) continue;
      const ano = +n.emissao.slice(0, 4), velha = ano >= 2027 && n.itens.some(i => i.ibs && i.ibs.pCBS === M.PARAMS.pCBS[ano - 1] && i.ibs.pCBS !== M.PARAMS.pCBS[ano]);
      const v = velha ? er.filter(e => e.regra === 'ibscbs') : [], resto = er.filter(e => !v.includes(e)), soma = l => l.filter(e => typeof e.esperado === 'number' && /\.(v|vUF|vMun|vCBS)$/.test(e.campo)).reduce((s, e) => s + Math.abs(e.esperado - e.achado), 0);
      if (v.length) add('virada', p, soma(v), `A nota ${n.numero} é de ${n.emissao.split('-').reverse().join('/')} e usa CBS de ${fmt(M.PARAMS.pCBS[ano - 1])}%. A de ${ano} é ${fmt(M.PARAMS.pCBS[ano])}%, e as de IBS também mudaram.`, { nota: n, erros: v });
      if (resto.length) add('erro_fiscal', p, soma(resto), resto.map(e => e.texto).join(' '), { nota: n, erros: resto });
    }
    D.push(...cadastro(b).casos, ...fretes(b).casos);
    for (const n of doPapel('venda')) if (!ids.has(n.pedido)) add('nota_sem_pedido', { pedido: n.pedido || 'nota ' + n.numero, itens: n.itens }, n.vNF, `A nota ${n.numero} não corresponde a nenhum pedido do lote.`);
    return D;
  }

  // O mesmo produto deveria sair igual em toda nota. O valor mais comum é uma pista do certo, e não uma prova.
  function cadastro(b) {
    const casos = [], duvidas = [], mapa = new Map(), ped = new Map(b.pedidos.map(p => [p.pedido, p]));
    const pt = n => n.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1.$2.$3');
    for (const n of b.notas) if (['', '1'].includes(n.finNFe) && ped.has(n.pedido)) for (const i of n.itens) {
      const tipo = ['5101', '6101', '6107'].includes(i.CFOP) ? 'produção própria' : ['5102', '6102', '6108'].includes(i.CFOP) ? 'revenda' : '';
      for (const [k, v] of [['NCM', i.ncm && pt(i.ncm)], ['origem', i.orig], ['tipo de venda', tipo], [`ICMS para ${n.ufDest}`, i.pICMS === null ? '' : fmt(i.pICMS) + '%']]) if (v) { const c = i.cod + '|' + k; if (!mapa.has(c)) mapa.set(c, []); mapa.get(c).push({ n, i, k, v }); }
    }
    const juntos = new Map();
    for (const l of mapa.values()) {
      const cont = new Map(); for (const x of l) cont.set(x.v, (cont.get(x.v) || 0) + 1);
      if (cont.size < 2) continue;
      const [[certo, q]] = [...cont].sort((a, c) => c[1] - a[1]);
      if (l.length < 4 || q / l.length < 0.7) { duvidas.push(`${l[0].i.nome} aparece com ${l[0].k} dividido entre ${[...cont.keys()].join(' e ')}, sem um valor claramente mais comum.`); continue; }
      for (const x of l) if (x.v !== certo) { const c = x.n.chave + x.i.cod; if (!juntos.has(c)) juntos.set(c, { ...x, campos: [] }); juntos.get(c).campos.push({ campo: x.k, achado: x.v, comum: certo, q, de: l.length }); }
    }
    for (const { n, i, campos } of juntos.values()) { const p = ped.get(n.pedido); casos.push({ regra: 'cadastro', pedido: n.pedido, canal: p.canal, produtos: [i.nome], valor: r2(i.vProd - i.vDesc), nota: n, campos, texto: campos.map(c => `${i.nome} saiu com ${c.campo} ${c.achado}. Em ${c.q} de ${c.de} notas, é ${c.comum}.`).join(' ') }); }
    return { casos, duvidas };
  }

  // Frete: o que a transportadora cobrou, pela nota que ela diz ter levado.
  function fretes(b) {
    const casos = [], porChave = new Map(b.notas.map(n => [n.chave, n])), ped = new Map(b.pedidos.map(p => [p.pedido, p])), por = new Map();
    let cobrado = 0, pago = 0, juntas = 0;
    const add = (regra, c, p, v, texto) => casos.push({ regra, pedido: p ? p.pedido : 'CT-e ' + c.numero, canal: p ? p.canal : '', produtos: p ? p.itens.map(i => i.nome) : [], transportadora: c.transportadora, valor: r2(v), texto });
    for (const c of b.ctes) {
      pago += c.valor;
      if (c.chaves.length > 1) { juntas++; continue; } // um CT-e para várias notas não permite comparar pedido a pedido
      const n = porChave.get(c.chaves[0]), p = n && ped.get(n.pedido);
      if (!p) { add('cte_sem_nota', c, null, c.valor, `${c.transportadora} cobrou R$ ${fmt(c.valor)} por uma nota que não está no lote.`); continue; }
      if (c.tipo !== '0') continue;
      if (!por.has(n.chave)) por.set(n.chave, []); por.get(n.chave).push({ c, p, n });
    }
    for (const l of por.values()) {
      const { c, p, n } = l[0];
      if (M.papel(n) === 'venda') cobrado += p.frete;
      if (l.length > 1) add('cte_duplicado', l[1].c, p, l.slice(1).reduce((s, x) => s + x.c.valor, 0), `Há ${l.length} CT-e para a nota ${n.numero}: ${l.map(x => x.c.numero).join(' e ')}. Pode ser reentrega. Peça o comprovante.`);
      if (M.papel(n) === 'venda' && p.previsto !== null && c.valor - p.previsto > 0.05) add('frete_acima', c, p, c.valor - p.previsto, `${c.transportadora} cobrou R$ ${fmt(c.valor)} para ${n.ufDest}, e o previsto era R$ ${fmt(p.previsto)}.`);
    }
    return { casos, cobrado: r2(cobrado), pago: r2(pago), juntas };
  }

  // Quanto IBS e CBS cada produto passa a destacar em 2027, a partir da última nota de cada um.
  function virada(b) {
    const ult = new Map(); for (const n of b.notas) if (['', '1'].includes(n.finNFe) && n.emissao < '2027') for (const i of n.itens) if (i.ibs && i.qtd && !(ult.get(i.cod)?.n.emissao > n.emissao)) ult.set(i.cod, { n, i });
    const P = M.PARAMS, conta = (bc, a) => r2(r2(bc * P.pUF[a] / 100) + r2(bc * P.pMun[a] / 100) + r2(bc * P.pCBS[a] / 100));
    return [...ult.values()].map(({ n, i }) => ({ nome: i.nome, nota: n.numero, base: r2(i.ibs.vBC / i.qtd), antes: conta(i.ibs.vBC / i.qtd, 2026), depois: conta(i.ibs.vBC / i.qtd, 2027) }));
  }

  // O que a ferramenta viu e preferiu não transformar em divergência.
  function avisos(b, contratos) {
    const A = [], ids = new Map(b.pedidos.map(p => [p.pedido, p])), n = (q, um, varios) => q && A.push(q === 1 ? um : varios.replace('#', q));
    const sem = [...new Set(b.pedidos.filter(p => !contratoDe(contratos, p.canal)).map(p => p.canal || 'sem nome'))];
    if (sem.length && b.fiscal !== false) A.push(`Repasses não conferidos por falta de contrato: ${sem.join(', ')}.`);
    n(b.repasses.filter(r => !ids.has(r.pedido)).length, 'Há 1 repasse de pedido que não está no lote.', 'Há # repasses de pedidos que não estão no lote.');
    let mais = 0; for (const [id, rs] of porPedido(b.repasses)) { const p = ids.get(id), c = p && contratoDe(contratos, p.canal); if (c && p.status !== 'cancelado' && rs.reduce((s, r) => s + r.liquido + r.estorno, 0) > esperado(p, c) + 0.05) mais++; }
    n(mais, 'Há 1 repasse maior que o contrato. Pode ser pagamento em dobro.', 'Há # repasses maiores que o contrato. Pode haver pagamento em dobro.');
    A.push(...cadastro(b).duvidas); const f = fretes(b); if (b.ctes.length) A.push(`Frete: R$ ${fmt(f.cobrado)} cobrados dos clientes e R$ ${fmt(f.pago)} pagos às transportadoras.`); n(f.juntas, '1 CT-e reúne várias notas e não foi comparado.', '# CT-e reúnem várias notas e não foram comparados.');
    n(b.canceladas, '1 nota cancelada foi desconsiderada.', '# notas canceladas foram desconsideradas.'); n(b.repetidas, '1 arquivo de nota repetido foi ignorado.', '# arquivos de nota repetidos foram ignorados.');
    return A;
  }

  // Junta os casos por regra e procura o que eles têm em comum. Padrão só vale com 3 casos ou mais,
  // 80% de coincidência e quando o traço não é simplesmente comum a quase todo o lote.
  function agrupar(D, b) {
    const g = new Map();
    for (const d of D) { if (!g.has(d.regra)) g.set(d.regra, []); g.get(d.regra).push(d); }
    const cteDe = new Map(), destino = new Map(), chaves = new Map(b.notas.map(n => [n.chave, n.pedido])); for (const n of b.notas) destino.set(n.pedido, n.ufDest); for (const c of b.ctes) for (const k of c.chaves) if (chaves.has(k)) cteDe.set(chaves.get(k), c.transportadora);
    const deFrete = regra => /^(frete|cte)_/.test(regra);
    const total = b.pedidos.length, dims = {
      transportadora: [d => deFrete(d.regra) ? [d.transportadora] : [], p => [cteDe.get(p.pedido)]],
      destino: [d => deFrete(d.regra) && destino.has(d.pedido) ? ['destino ' + destino.get(d.pedido)] : [], p => ['destino ' + destino.get(p.pedido)]],
      canal: [d => [d.canal], p => [p.canal]],
      produto: [d => [...new Set(d.produtos)], p => [...new Set(p.itens.map(i => i.nome))]],
    };
    return [...g].map(([regra, casos]) => {
      const padroes = [];
      if (casos.length >= 3) for (const [dim, [doCaso, doPedido]] of Object.entries(dims)) {
        for (const v of new Set(casos.flatMap(doCaso))) {
          const k = casos.filter(d => doCaso(d).includes(v)).length, baseV = b.pedidos.filter(p => doPedido(p).includes(v)).length;
          if (v && k / casos.length >= 0.8 && baseV / total < 0.6) padroes.push({ dim, valor: v, casos: k, de: casos.length });
        }
      }
      return { regra, tipo: REGRAS[regra][0], nome: REGRAS[regra][1], casos: casos.sort((a, c) => c.valor - a.valor), total: r2(casos.reduce((s, d) => s + d.valor, 0)), padroes };
    }).sort((a, c) => c.total - a.total);
  }

  function numeros(txt) {
    return (String(txt).match(/\d[\d.,]*/g) || []).map(t => {
      t = t.replace(/[.,]+$/, '');
      if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
      else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
      return parseFloat(t);
    });
  }

  // ---------- avisos: o texto da IA não pode trazer número sem origem ----------
  const contarCaminhos = g => { const m = {}; for (const c of g.casos) if (c.caminho) m[c.caminho.acao] = (m[c.caminho.acao] || 0) + 1; return Object.entries(m).map(([a, n]) => `${n} ${n > 1 ? 'casos' : 'caso'}: ${a}`); };
  function dadosDoAviso(g) { return { problema: g.nome, casos: g.casos.length, total: fmt(g.total), em_comum: g.padroes.map(p => `${p.casos} de ${p.de} casos: ${p.valor}`), caminhos: contarCaminhos(g), exemplos: g.casos.slice(0, 5).map(c => ({ pedido: c.pedido, valor: fmt(c.valor), detalhe: c.texto, cliente: c.trecho || c.fala })) }; }
  // Também não pode citar outro canal nem afirmar o que os dados não provam.
  const PROIBIDO = /\b(fraude|golpe|crime|m[aá]-f[eé]|multas?|juros|processo judicial|procon|c[oó]digo (civil|penal|de defesa)|artigo|lei|por cento)\b/i;
  function conferirAviso(r, g, canais = []) {
    if (!r || typeof r.causa !== 'string' || typeof r.mensagem !== 'string' || !r.mensagem.trim()) return ['A resposta não veio no formato pedido.'];
    const ok = numeros(JSON.stringify(dadosDoAviso(g))), E = [], usados = numeros(r.causa + ' ' + r.mensagem);
    const sobra = [...new Set(usados.filter(x => !ok.some(y => Math.abs(x - y) < 0.0001)))];
    if (sobra.length) E.push('Números sem origem nos dados: ' + sobra.map(x => String(x).replace('.', ',')).join('; ') + '.');
    const txt = r.causa + ' ' + r.mensagem, seu = JSON.stringify(dadosDoAviso(g)), pr = txt.match(PROIBIDO);
    if (pr && !new RegExp('\\b' + pr[0] + '\\b', 'i').test(seu)) E.push(`"${pr[0]}" não tem base nos dados.`);
    const outro = canais.find(c => c && plano(txt).includes(plano(c)) && !g.casos.some(x => plano(x.canal) === plano(c)));
    if (outro) E.push(`${outro} não faz parte destes casos.`);
    if (!usados.some(x => igual(x, g.total, 0.001))) E.push(`O texto precisa citar o total de R$ ${fmt(g.total)}.`);
    return E;
  }
  // A lista de casos é sempre montada pelo código, para nenhum pedido ficar de fora.
  const listaCasos = g => g.casos.map(c => `${c.pedido}  R$ ${fmt(c.valor)}  ${c.texto.replace(/\.?$/, '.')}${c.caminho ? ' Caminho: ' + c.caminho.acao + '.' : ''}`).join('\n');
  function avisoPadrao(g) { return `${g.nome}: ${g.casos.length} caso(s), R$ ${fmt(g.total)}.${g.padroes.length ? '\nEm comum: ' + g.padroes.map(p => `${p.valor} em ${p.casos} de ${p.de}`).join('; ') + '.' : ''}${contarCaminhos(g).length ? '\nCaminhos: ' + contarCaminhos(g).join('; ') + '.' : ''}`; }

  return { CONTRATOS, REGRAS, COLUNAS, valor, csv, carregar, mensagensDe, conciliar, avisos, contratoDe, compararDevolucao, cadastro, fretes, virada, agrupar, esperado, contarCaminhos, dadosDoAviso, conferirAviso, listaCasos, avisoPadrao, numeros };
});
