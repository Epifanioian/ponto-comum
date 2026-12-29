// Leitura e regras da NF-e. Apoio à conciliação. Só código comum, sem IA.
(function (raiz, fabrica) {
  if (typeof module === 'object') module.exports = fabrica();
  else raiz.Motor = fabrica();
})(this, function () {
  const PARAMS = {
    pUF: { 2026: 0.1, 2027: 0.05 },
    pMun: { 2026: 0, 2027: 0.05 },
    pCBS: { 2026: 0.9, 2027: 10.4 }, // 2027: referência de 10,5% (Res. Senado 61/2026) menos 0,1 ponto (LC 214/2025)
  };
  const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
  const igual = (a, b, tol = 0.011) => Math.abs(a - b) <= tol;
  const fmt = x => Number(x).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // ---------- leitura do XML (mesmo código no navegador e no Node) ----------
  function lerXML(txt) {
    const topo = { filhos: [] }, pilha = [topo];
    const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
    let m;
    while ((m = re.exec(txt))) {
      const atual = pilha[pilha.length - 1];
      if (m[5] !== undefined) { atual.texto = (atual.texto || '') + m[5]; continue; }
      if (!m[2]) continue;
      const nome = m[2].replace(/^.*:/, '');
      if (m[1]) {
        if (atual.nome !== nome) throw new Error('XML malformado perto de </' + nome + '>');
        pilha.pop();
      } else {
        const no = { nome, attrs: m[3] || '', filhos: [] };
        atual.filhos.push(no);
        if (!m[4]) pilha.push(no);
      }
    }
    if (pilha.length !== 1) throw new Error('XML incompleto: falta fechar <' + pilha[pilha.length - 1].nome + '>');
    return topo;
  }
  function achar(no, nome) {
    if (!no) return null;
    for (const f of no.filhos) { if (f.nome === nome) return f; const x = achar(f, nome); if (x) return x; }
    return null;
  }
  const val = (no, nome) => { const x = achar(no, nome); return x ? (x.texto || '').trim() : ''; };
  const num = (no, nome) => Number(val(no, nome)) || 0;

  // Nome, CPF e endereço do cliente não são lidos, portanto nunca chegam à IA.
  function lerNota(xml) {
    const inf = achar(lerXML(xml), 'infNFe');
    if (!inf) throw new Error('Não encontrei <infNFe>. O arquivo é mesmo o XML de uma NF-e?');
    const ide = achar(inf, 'ide'), emit = achar(inf, 'emit'), dest = achar(inf, 'dest'), tot = achar(inf, 'ICMSTot');
    if (!ide || !emit || !dest || !tot) throw new Error('Faltam blocos obrigatórios (ide, emit, dest ou ICMSTot).');
    return {
      chave: ((inf.attrs.match(/Id\s*=\s*["']NFe(\d+)/) || [])[1]) || '',
      numero: val(ide, 'nNF'), emissao: val(ide, 'dhEmi').slice(0, 10),
      idDest: val(ide, 'idDest'), indFinal: val(ide, 'indFinal'), indPres: val(ide, 'indPres'),
      finNFe: val(ide, 'finNFe'), tpCredito: val(ide, 'tpNFCredito').padStart(2, '0'), pedido: val(inf, 'xPed'), refNFe: val(ide, 'refNFe'), CRT: val(emit, 'CRT'),
      ufEmit: val(emit, 'UF'), ufDest: val(dest, 'UF'), indIEDest: val(dest, 'indIEDest'),
      itens: inf.filhos.filter(f => f.nome === 'det').map(d => {
        const p = achar(d, 'prod'), icms = achar(d, 'ICMS'), dif = achar(d, 'ICMSUFDest'), g = achar(d, 'gIBSCBS');
        return {
          cod: val(p, 'cProd'), nome: val(p, 'xProd'), ncm: val(p, 'NCM').replace(/\D/g, ''), CFOP: val(p, 'CFOP'), qtd: num(p, 'qCom'),
          vProd: num(p, 'vProd'), vDesc: num(p, 'vDesc'), vFrete: num(p, 'vFrete'), vOutro: num(p, 'vOutro') + num(p, 'vSeg'),
          orig: val(icms, 'orig'), pICMS: achar(icms, 'pICMS') ? num(icms, 'pICMS') : null, vICMS: num(icms, 'vICMS'),
          difal: dif && { vBC: num(dif, 'vBCUFDest'), pDest: num(dif, 'pICMSUFDest'), pInter: num(dif, 'pICMSInter'), v: num(dif, 'vICMSUFDest') },
          ibs: g && { vBC: num(g, 'vBC'), pUF: num(g, 'pIBSUF'), vUF: num(g, 'vIBSUF'), pMun: num(g, 'pIBSMun'), vMun: num(g, 'vIBSMun'), pCBS: num(g, 'pCBS'), vCBS: num(g, 'vCBS') },
        };
      }),
      vProd: num(tot, 'vProd'), vDesc: num(tot, 'vDesc'), vFrete: num(tot, 'vFrete'), vNF: num(tot, 'vNF'),
      vExtras: num(tot, 'vST') + num(tot, 'vFCPST') + num(tot, 'vSeg') + num(tot, 'vOutro') + num(tot, 'vIPI') + num(tot, 'vII') - num(tot, 'vICMSDeson'),
    };
  }

  // Conhecimento de transporte: quanto a transportadora cobrou e por qual nota.
  function lerCTe(xml) {
    const inf = achar(lerXML(xml), 'infCte'), pr = inf && achar(inf, 'vPrest'), doc = inf && achar(inf, 'infDoc');
    if (!inf || !pr) throw new Error('CT-e sem os blocos infCte e vPrest.');
    const chaves = doc ? doc.filhos.filter(f => f.nome === 'infNFe').map(f => val(f, 'chave')).filter(Boolean) : [];
    return { chave: ((inf.attrs.match(/Id\s*=\s*["']CTe(\d+)/) || [])[1]) || '', numero: val(achar(inf, 'ide'), 'nCT'), data: val(achar(inf, 'ide'), 'dhEmi').slice(0, 10), tipo: val(achar(inf, 'ide'), 'tpCTe') || '0', transportadora: val(achar(inf, 'emit'), 'xNome'), valor: num(pr, 'vTPrest'), chaves };
  }

  // ---------- conhecimento fiscal ----------
  function digito(chave43) { // módulo 11, pesos 2 a 9 da direita para a esquerda
    let s = 0, p = 2;
    for (let i = chave43.length - 1; i >= 0; i--) { s += +chave43[i] * p; p = p === 9 ? 2 : p + 1; }
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  }
  const SUL_SUDESTE = ['SP', 'RJ', 'MG', 'PR', 'SC', 'RS']; // ES segue a regra das demais regiões
  function interestadual(de, para, orig) {
    if (['1', '2', '3', '8'].includes(orig)) return 4;
    return SUL_SUDESTE.includes(de) && !SUL_SUDESTE.includes(para) ? 7 : 12;
  }
  function cfopEsperado(cfop, inter, naoContrib) {
    const propria = ['5101', '6101', '6107'].includes(cfop), revenda = ['5102', '6102', '6108'].includes(cfop);
    if (!propria && !revenda) return null;
    if (!inter) return propria ? '5101' : '5102';
    if (naoContrib) return propria ? '6107' : '6108';
    return propria ? '6101' : '6102';
  }

  // CFOP de entrada que corresponde a cada CFOP de venda, usado em devolução, estorno e nota de crédito.
  const INVERSO = { 5101: '1201', 5102: '1202', 6101: '2201', 6107: '2201', 6102: '2202', 6108: '2202' };
  // O papel da nota na história do pedido. Vendas somam, reduções diminuem, retornos devolvem e estornos anulam.
  const papel = n => n.finNFe === '4' || (n.finNFe === '5' && ['03', '06'].includes(n.tpCredito)) ? 'retorno' : n.finNFe === '5' && n.tpCredito === '04' ? 'reducao' : n.finNFe === '3' && n.refNFe ? 'estorno' : ['', '1', '2'].includes(n.finNFe) ? 'venda' : 'outra';

  // rota "ajuste": o código sabe o valor certo. rota "pessoa": depende de um fato que só alguém pode confirmar.
  function auditar(n, params = PARAMS) {
    const P = [];
    const add = (regra, campo, achado, esperado, texto, rota = 'ajuste', nivel = 'erro') => P.push({ regra, campo, achado, esperado, texto, rota, nivel });
    if (n.chave.length !== 44 || digito(n.chave.slice(0, 43)) !== +n.chave[43])
      add('chave', 'chave', n.chave || 'ausente', 'dígito verificador válido', 'A chave de acesso não fecha com o dígito verificador.', 'pessoa');
    if (n.finNFe === '4') {
      if (!n.refNFe) add('devolucao', 'refNFe', 'ausente', 'chave da nota original', 'A nota de devolução não referencia a nota original.', 'pessoa');
      return P;
    }
    if (n.finNFe && n.finNFe !== '1') return P; // complementar, ajuste, crédito e débito têm regras próprias, não cobertas aqui
    const inter = n.ufEmit !== n.ufDest, nc = n.indIEDest === '9', ano = +n.emissao.slice(0, 4);
    if (n.idDest !== (inter ? '2' : '1'))
      add('destino', 'idDest', n.idDest, inter ? '2' : '1', `Venda de ${n.ufEmit} para ${n.ufDest} é ${inter ? 'interestadual' : 'interna'}, mas a nota diz o contrário.`);
    if (nc && n.indFinal !== '1')
      add('consumidor', 'indFinal', n.indFinal, '1', 'Cliente não contribuinte precisa constar como consumidor final.');
    if (n.indPres !== '2')
      add('internet', 'indPres', n.indPres, '2', 'A venda foi feita pela internet e a nota não indica isso.');

    n.itens.forEach((it, i) => {
      const c = `item${i + 1}.`, nomeI = `item ${i + 1}`;
      const cf = cfopEsperado(it.CFOP, inter, nc);
      if (cf && cf !== it.CFOP) add('cfop', c + 'CFOP', it.CFOP, cf, `O CFOP ${it.CFOP} do ${nomeI} não combina com esta venda. O correto é ${cf}.`);
      if (!cf) add('cfop', c + 'CFOP', it.CFOP, 'conferência manual', `O CFOP ${it.CFOP} do ${nomeI} está fora das regras cobertas pela ferramenta.`, 'pessoa', 'aviso');
      if (inter) {
        const pi = interestadual(n.ufEmit, n.ufDest, it.orig);
        if (n.CRT === '3' && it.pICMS !== null && !igual(it.pICMS, pi)) add('icms', c + 'pICMS', it.pICMS, pi, `A alíquota interestadual do ${nomeI} deveria ser ${fmt(pi)}%.`);
        if (nc && n.CRT === '3') {
          if (!it.difal) add('difal', c + 'difal', 'ausente', 'grupo ICMSUFDest', `Falta o DIFAL do ${nomeI}. É preciso confirmar a alíquota interna de ${n.ufDest} para calcular.`, 'pessoa');
          else {
            if (!igual(it.difal.pInter, pi)) add('difal', c + 'difal.pInter', it.difal.pInter, pi, `O DIFAL do ${nomeI} usou alíquota interestadual de ${fmt(it.difal.pInter)}%, e o correto é ${fmt(pi)}%.`);
            const v = r2(it.difal.vBC * (it.difal.pDest - pi) / 100);
            if (!igual(it.difal.v, v)) add('difal', c + 'difal.v', it.difal.v, v, `O DIFAL do ${nomeI} deveria ser R$ ${fmt(v)}, e a nota traz R$ ${fmt(it.difal.v)}.`);
          }
        }
      }
      if (n.CRT === '3' && n.emissao >= '2026-08-03') {
        if (!it.ibs) add('ibscbs', c + 'ibs', 'ausente', 'grupo IBSCBS', `O ${nomeI} não traz o grupo de IBS e CBS, obrigatório por lei para o regime normal.`, 'pessoa');
        else if (params.pCBS[ano] === undefined) add('ibscbs', c + 'ibs', String(ano), 'parâmetro do ano', `Não há alíquotas de IBS e CBS cadastradas para ${ano}.`, 'pessoa', 'aviso');
        else [['pUF', 'vUF', 'IBS estadual'], ['pMun', 'vMun', 'IBS municipal'], ['pCBS', 'vCBS', 'CBS']].forEach(([p, v, nome]) => {
          const ok = params[p][ano], vo = r2(it.ibs.vBC * ok / 100);
          if (!igual(it.ibs[p], ok, 0.0001)) add('ibscbs', c + 'ibs.' + p, it.ibs[p], ok, `${nome} do ${nomeI}: alíquota de ${fmt(it.ibs[p])}%, e a de ${ano} é ${fmt(ok)}%.`);
          if (!igual(it.ibs[v], vo)) add('ibscbs', c + 'ibs.' + v, it.ibs[v], vo, `${nome} do ${nomeI}: valor de R$ ${fmt(it.ibs[v])}, e o correto é R$ ${fmt(vo)}.`);
        });
      }
    });
    const soma = k => r2(n.itens.reduce((s, i) => s + i[k], 0));
    ['vProd', 'vDesc', 'vFrete'].forEach(k => { if (!igual(soma(k), n[k])) add('totais', k, n[k], soma(k), `O total ${k} não bate com a soma dos itens.`); });
    const t = r2(n.vProd - n.vDesc + n.vFrete + n.vExtras);
    if (!igual(t, n.vNF)) add('totais', 'vNF', n.vNF, t, `O total da nota deveria ser R$ ${fmt(t)}.`);
    return P;
  }

  return { PARAMS, r2, fmt, igual, lerNota, lerCTe, auditar, digito, interestadual, cfopEsperado, INVERSO, papel };
});
