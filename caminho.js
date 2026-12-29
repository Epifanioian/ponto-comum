// Caminho de correção: o que fazer com uma nota errada. Regras fixas, sem IA.
// É uma indicação para o setor fiscal confirmar, e não uma decisão automática.
(function (raiz, fabrica) {
  if (typeof module === 'object') module.exports = fabrica(require('./motor.js'));
  else raiz.Caminho = fabrica(raiz.Motor);
})(this, function (M) {
  const { r2, fmt } = M;
  // Horas para cancelar: prazo normal e prazo extraordinário (0 = depende de pedido à SEFAZ).
  const PRAZOS = { CE: { normal: 24, extra: 720 }, SP: { normal: 24, extra: 480 } };
  const BASE = {
    cancelar: 'Ajuste SINIEF 07/05, cláusula 12ª', carta: 'Ajuste SINIEF 07/05, cláusula 14ª-A', credito: 'Ajuste SINIEF 49/2025, cláusula 4ª',
    recusa: 'Ajuste SINIEF 49/2025', ce: 'IN SEFAZ-CE 54/2020',
  };
  const inverso = n => [...new Set(n.itens.map(i => M.INVERSO[i.CFOP] || 'definir com o fiscal'))].join(', ');
  const dias = (de, ate) => Math.floor((Date.parse(ate + 'T00:00:00Z') - Date.parse(de + 'T00:00:00Z')) / 864e5);
  const prazoDe = (prazos, uf) => prazos[uf] || { normal: 24, extra: 0 };
  const R = v => 'R$ ' + fmt(v);

  // A mercadoria nunca saiu: a nota precisa deixar de valer.
  function anular(n, corte, prazos) {
    const p = prazoDe(prazos, n.ufEmit), h = Math.max(0, dias(n.emissao, corte)) * 24;
    if (h < p.normal) return { acao: 'Cancelar a nota', campos: [['Nota', n.numero], ['Prazo', `${p.normal} horas da autorização`]], porque: 'A mercadoria não saiu, e o prazo normal ainda corre.', base: BASE.cancelar, falta: ['Confirmar a hora da autorização no protocolo'] };
    if (h < p.extra) return { acao: 'Pedir cancelamento fora do prazo', campos: [['Nota', n.numero], ['Prazo em ' + n.ufEmit, `até ${p.extra} horas da autorização`], ['Justificativa', 'obrigatória no pedido']], porque: `A mercadoria não saiu. O prazo de ${p.normal} horas passou, e ${n.ufEmit} ainda aceita o pedido.`, base: n.ufEmit === 'CE' ? BASE.ce : 'Regra do estado emitente', falta: ['Verificar se há multa', 'Confirmar a hora da autorização no protocolo'] };
    if (n.ufEmit === 'CE') return { acao: 'Emitir nota de estorno', campos: [['Finalidade (finNFe)', '3, ajuste'], ['Nota referenciada', n.chave], ['CFOP', inverso(n)], ['Natureza', '999 - Estorno de NF-e não cancelada no prazo legal'], ['Produtos e valores', 'iguais aos da nota original'], ['Justificativa', 'no campo infAdFisco']], porque: `A mercadoria não saiu, e o prazo de ${p.extra} horas para cancelar acabou.`, base: BASE.ce + ', art. 3º', falta: ['Escrever a justificativa'] };
    return { acao: 'Consultar a SEFAZ de ' + n.ufEmit, campos: [['Nota', n.numero]], porque: 'A mercadoria não saiu, o prazo normal acabou, e a regra de estorno deste estado não está cadastrada.', base: BASE.cancelar, falta: ['Regra do estado para cancelamento fora do prazo ou estorno'], pessoa: true };
  }
  const naoCancela = ['Cancelar', 'a mercadoria já saiu'], naoCarta = ['Carta de correção', 'não pode mudar quantidade nem valor'];
  function credito(n, valor, corte, itens) {
    return { acao: 'Emitir nota de crédito', campos: [['Finalidade (finNFe)', '5, nota de crédito'], ['Tipo (tpNFCredito)', '04, redução de valores ou quantidades'], ['Nota referenciada', n.chave], ['CFOP', inverso(n)], ...itens, ['Valor a reduzir', R(valor)]],
      porque: 'A nota saiu com valor maior que o real, e não dá mais para cancelar.', base: BASE.credito + (corte < '2027-01-01' ? '. Facultativa até 31/12/2026 e obrigatória a partir de 01/01/2027' : '. Obrigatória desde 01/01/2027'), falta: ['Conferir a regra do estado para o ICMS'], descartes: [naoCancela, naoCarta, ['Nota complementar', 'só serve para aumentar']] };
  }
  function complementar(n, valor, itens) {
    return { acao: 'Emitir nota complementar', campos: [['Finalidade (finNFe)', '2, complementar'], ['Nota referenciada', n.chave], ['CFOP', [...new Set(n.itens.map(i => i.CFOP))].join(', ')], ...itens, ['Valor a complementar', R(valor)]],
      porque: 'A nota saiu com valor menor que o real, e a mercadoria já foi entregue.', base: 'Regulamento do ICMS do estado emitente', falta: ['Verificar acréscimos por atraso no imposto'], descartes: [naoCancela, naoCarta, ['Nota de crédito', 'só serve para reduzir']] };
  }

  // d: divergência. ctx: { pedido, notas (de saída do pedido), saiu: 'sim' | 'nao' | 'nao_sei', corte, prazos }
  function indicar(d, { pedido: p, notas = [], saiu = 'nao_sei', corte, prazos = PRAZOS }) {
    const n = notas[0], pergunta = { acao: 'Responder se a mercadoria saiu', campos: [], porque: 'O cancelamento só é possível quando a mercadoria não circulou.', base: BASE.cancelar, falta: ['Conferir com a expedição'], pessoa: true };
    const comum = x => ({ campos: [], falta: [], descartes: [], ...x });
    if (d.regra === 'sem_nota') return comum(saiu === 'nao'
      ? { acao: 'Emitir a nota antes do envio', campos: [['Valor', R(p.total)]], porque: 'A mercadoria ainda não saiu.', base: 'Ajuste SINIEF 07/05' }
      : { acao: 'Emitir a nota e avisar o fiscal', campos: [['Valor', R(p.total)]], porque: 'A mercadoria foi entregue sem documento. Emitir agora não apaga o atraso.', base: 'Regulamento do ICMS do estado emitente', falta: ['Avaliar multa e regularização espontânea'], pessoa: true });
    if (d.regra === 'nota_sem_pedido') return comum({ acao: 'Localizar o pedido', porque: 'Sem saber a origem da nota, qualquer correção seria um palpite.', falta: ['Número do pedido no emissor'], pessoa: true, base: 'Não se aplica' });
    if (!n || !p) return null;
    if (d.regra === 'devolucao_sem_nota') return comum(n.indIEDest === '9'
      ? { acao: 'Emitir nota de entrada da devolução', campos: [['Finalidade (finNFe)', '4, devolução'], ['Quem emite', 'a loja, porque o cliente não é contribuinte'], ['Nota referenciada', n.chave], ['CFOP', inverso(n)], ...(d.dev && d.dev.temQtd ? [...d.dev.linhas.filter(l => l.voltou).map(l => [l.nome, `${l.voltou} de ${l.vendida}`]), ['Valor dos produtos devolvidos', R(d.valor)]] : [['Valor da nota original', R(n.vNF)]])], porque: 'O produto voltou, e a venda continua registrada como se tivesse valido.', base: 'Regulamento do ICMS do estado emitente', falta: [...(d.dev && d.dev.temQtd ? [] : ['Confirmar se voltou tudo ou só uma parte']), 'Usar a mesma alíquota de ICMS da nota original', 'Conferir o ajuste de IBS e CBS'], descartes: [naoCancela, ['Carta de correção', 'não desfaz uma venda']] }
      : { acao: 'Pedir a nota de devolução ao cliente', campos: [['Quem emite', 'o cliente, por ser contribuinte'], ['Nota referenciada', n.chave]], porque: 'O cliente contribuinte emite a própria nota de devolução.', base: 'Regulamento do ICMS', falta: ['Confirmar a situação do cliente'], descartes: [naoCancela] });
    if (d.regra === 'cadastro') {
      const muda = d.campos.some(c => /^ICMS|origem/.test(c.campo));
      return comum({ acao: 'Corrigir o cadastro do produto', campos: d.campos.map(c => [c.campo, `${c.achado} para ${c.comum}`]), porque: 'Enquanto o cadastro estiver errado, as próximas notas saem erradas.', base: BASE.carta,
        falta: ['Confirmar o código certo na tabela oficial. O mais comum pode ser o errado', muda ? 'Levar ao fiscal as notas já emitidas, porque o imposto pode mudar' : 'Nas notas já emitidas, usar carta de correção só quando o imposto continuar igual'], pessoa: muda });
    }
    if (d.regra === 'virada') return comum({ acao: 'Atualizar as alíquotas e refazer a nota', campos: d.erros.filter(e => /\.p/.test(e.campo)).slice(0, 3).map(e => [{ pUF: 'IBS estadual', pMun: 'IBS municipal', pCBS: 'CBS' }[e.campo.split('.').at(-1)], `${fmt(e.achado)}% para ${fmt(e.esperado)}%`]), porque: 'A tabela do emissor continua em 2026. A SEFAZ deve rejeitar a nota com essas alíquotas.', base: 'NT 2025.002, rejeições 1026, 1036 e 1037', falta: ['Conferir se a nota foi autorizada. Nota autorizada com erro vai para o fiscal', 'Atualizar a tabela antes da próxima emissão'] });
    if (d.regra === 'erro_fiscal') return indicarFiscal(d.erros, d.nota, saiu, corte, prazos);
    if (d.regra === 'nota_devolucao_sem_produto') {
      if (saiu === 'nao_sei') return comum({ ...pergunta, acao: 'Responder se o produto voltou', porque: 'A nota diz que houve devolução, e o recebimento não foi registrado.', falta: ['Conferir com o recebimento'] });
      return comum(saiu === 'sim' ? { acao: 'Registrar o recebimento', porque: 'O produto voltou, e a nota está certa. Falta o registro no estoque.', base: 'Controle interno', campos: [['Nota de devolução', d.retorno.numero]] }
        : { ...anular(d.retorno, corte, prazos), porque: 'A nota registra uma devolução que não aconteceu.', descartes: [['Carta de correção', 'não anula uma nota']] });
    }
    if (d.regra === 'devolucao_difere') {
      const t = d.dev.tipos, so = (...x) => t.every(y => x.includes(y)), itens = d.dev.linhas.filter(l => l.voltou != null && l.voltou > l.nota).map(l => [l.nome, `${l.voltou - l.nota} ${l.voltou - l.nota > 1 ? 'unidades' : 'unidade'}`]);
      if (so('falta')) return comum({ acao: 'Emitir nota de devolução da diferença', campos: [['Finalidade (finNFe)', '4, devolução'], ['Nota referenciada', n.chave], ['CFOP', inverso(n)], ...itens, ['Valor dos produtos', R(d.valor)]], porque: 'Voltou mais do que a nota de devolução registra.', base: 'Regulamento do ICMS do estado emitente', falta: ['Confirmar a contagem no recebimento'], descartes: [naoCarta] });
      if (so('cfop')) return comum({ acao: 'Emitir carta de correção', campos: d.dev.linhas.filter(l => l.cfopNota && l.cfopNota !== l.cfopEsp).map(l => ['CFOP de ' + l.nome, `${l.cfopNota} para ${l.cfopEsp}`]), porque: 'Quantidade e valor estão certos. Só o código da operação está errado.', base: BASE.carta, falta: ['Confirmar que o imposto continua igual'] });
      return comum({ acao: 'Levar ao setor fiscal', campos: d.dev.linhas.map(l => [l.nome, `vendida ${l.vendida}, voltou ${l.voltou ?? 'sem registro'}, nota ${l.nota}`]), porque: t.includes('sobra') ? 'A nota devolve mais do que voltou. O imposto pode ter sido recuperado a mais.' : 'A nota de devolução não corresponde à nota original.', base: 'Regulamento do ICMS do estado emitente', falta: ['Confirmar a contagem no recebimento', 'Definir o documento que desfaz o excesso'], descartes: [naoCarta], pessoa: true });
    }
    if (d.regra === 'nota_duplicada') {
      const x = notas.at(-1);
      if (notas.length !== 2 || Math.abs(x.vNF - d.valor) > 0.05) return comum({ acao: 'Conferir as notas uma a uma', porque: 'As notas não são cópias exatas, então não dá para saber qual sobra.', base: 'Não se aplica', falta: ['Qual nota acompanhou a entrega'], pessoa: true });
      if (saiu === 'nao_sei') return comum({ ...pergunta, porque: `A nota ${x.numero} parece ser a cópia. Falta saber se ela acompanhou alguma entrega.` });
      return comum(saiu === 'nao' ? { ...anular(x, corte, prazos), descartes: [['Carta de correção', 'não anula uma nota']] } : { acao: 'Conferir se houve envio em dobro', porque: 'As duas notas acompanharam mercadoria. O problema pode ser no estoque, e não na nota.', base: 'Não se aplica', falta: ['Comprovantes das duas entregas'], pessoa: true });
    }
    if (d.regra === 'cancelado_com_nota') {
      if (saiu === 'nao_sei') return comum(pergunta);
      if (saiu === 'nao') return comum({ ...anular(n, corte, prazos), descartes: [['Carta de correção', 'não anula uma nota']] });
      return comum({ acao: 'Emitir nota de crédito por retorno', campos: [['Finalidade (finNFe)', '5, nota de crédito'], ['Tipo (tpNFCredito)', '03, recusa total ou destinatário não localizado'], ['Nota referenciada', n.chave], ['CFOP', inverso(n)]], porque: 'A mercadoria saiu e o pedido foi cancelado. Este caminho vale quando ela voltou sem ser recebida.', base: BASE.recusa, falta: ['Confirmar se houve recusa na entrega. Produto recebido e depois devolvido segue o caminho da devolução'], descartes: [naoCancela], pessoa: true });
    }
    if (d.regra === 'nota_difere') {
      if (notas.length > 1) return comum({ acao: 'Conferir as notas uma a uma', porque: 'O pedido saiu em mais de uma nota.', base: 'Não se aplica', falta: ['Qual das notas está errada'], pessoa: true });
      const q = (l, cod) => l.filter(i => i.cod === cod).reduce((s, i) => s + i.qtd, 0), nomes = new Map([...n.itens, ...p.itens].map(i => [i.cod, i.nome]));
      const dif = [...nomes].map(([cod, nome]) => [nome, q(p.itens, cod) - q(n.itens, cod)]).filter(x => x[1]), v = r2(p.total - n.vNF);
      if (saiu === 'nao') { const a = anular(n, corte, prazos); return comum({ ...a, acao: a.pessoa ? a.acao : a.acao + ' e emitir outra', descartes: [naoCarta] }); }
      if (saiu === 'nao_sei') return comum(pergunta);
      const misto = dif.some(x => x[1] > 0) && dif.some(x => x[1] < 0), contra = dif.some(x => x[1] * v < 0);
      if (misto || contra || Math.abs(v) < 0.02) return comum({ acao: 'Levar ao setor fiscal', campos: dif.map(([a, k]) => [a, k > 0 ? `faltam ${k} na nota` : `sobram ${-k} na nota`]), porque: 'Há produto a mais e a menos, ou a quantidade e o valor não apontam para o mesmo lado.', base: 'Não se aplica', falta: ['O que foi entregue de fato'], descartes: [naoCancela, naoCarta], pessoa: true });
      const itens = dif.map(([a, k]) => [a, `${Math.abs(k)} ${Math.abs(k) > 1 ? 'unidades' : 'unidade'}`]), x = v > 0 ? complementar(n, v, itens) : credito(n, -v, corte, itens);
      return comum({ ...x, falta: ['Confirmar com a expedição quantas unidades saíram', ...x.falta] });
    }
    return null;
  }

  // Erros dentro da própria nota, achados pelas regras fiscais.
  function indicarFiscal(erros, n, saiu, corte, prazos = PRAZOS) {
    if (!erros.length) return null;
    const comum = x => ({ campos: [], falta: [], descartes: [], ...x }), so = (...r) => erros.every(e => r.includes(e.regra));
    if (saiu === 'nao') { const a = anular(n, corte, prazos); return comum({ ...a, acao: a.pessoa ? a.acao : a.acao + ' e emitir outra' }); }
    if (so('internet') || (so('cfop', 'internet') && erros.every(e => e.regra !== 'cfop' || (e.rota === 'ajuste' && e.achado[0] === e.esperado[0]))))
      return comum({ acao: 'Emitir carta de correção', campos: erros.map(e => [e.campo, `${e.achado} para ${e.esperado}`]), porque: 'O erro não muda valor, quantidade nem cliente.', base: BASE.carta, falta: ['Confirmar que o imposto continua igual'] });
    const v = erros.filter(e => typeof e.esperado === 'number' && /\.(v|vUF|vMun|vCBS)$/.test(e.campo)).map(e => r2(e.esperado - e.achado));
    if (so('difal', 'ibscbs') && erros.every(e => e.rota === 'ajuste') && v.length && (v.every(x => x > 0) || v.every(x => x < 0))) {
      const t = Math.abs(r2(v.reduce((s, x) => s + x, 0)));
      return comum({ acao: v[0] > 0 ? 'Complementar o imposto' : 'Ajustar imposto destacado a mais', campos: [['Nota referenciada', n.chave], ['Diferença de imposto', R(t)]], porque: v[0] > 0 ? 'O imposto saiu menor que o devido.' : 'O imposto saiu maior que o devido.', base: 'Regulamento do ICMS e NT 2025.002', falta: ['Fiscal define o documento de cada tributo'], descartes: [['Carta de correção', 'não pode mudar alíquota nem base']], pessoa: true });
    }
    return comum({ acao: 'Levar ao setor fiscal', porque: 'Os erros mexem em mais de um ponto da nota.', base: 'Não se aplica', falta: ['Definir a origem do erro'], descartes: [['Carta de correção', 'pode alterar o imposto']], pessoa: true });
  }
  return { PRAZOS, prazoDe, indicar, indicarFiscal, inverso };
});
