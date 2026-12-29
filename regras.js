// Leitura por palavras, sem IA, feita com capricho. É o adversário justo: a IA só se justifica se ganhar dela.
// As regras foram escritas olhando só as 40 mensagens do exemplo. Depois disso, não mudaram.
// As 60 mensagens de avaliacao.js só foram usadas para medir. Sem palavra conhecida, a mensagem vai para uma pessoa.
(function (raiz, fabrica) {
  if (typeof module === 'object') module.exports = fabrica(require('./concilia.js'));
  else raiz.Regras = fabrica(raiz.Concilia);
})(this, function (C) {
  const limpa = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
  const N = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4 }, QT = '(\\d+|uma?|dois|duas|tres|quatro)', num = x => N[x] ?? Number(x);
  const VEIO = [new RegExp(`\\b(?:so|apenas|somente) (?:veio|vieram|chegou|chegaram|tinha|recebi)? ?${QT}\\b`), new RegExp(`\\b(?:veio|vieram|chegou|chegaram|recebi|mandaram|tinha|veio so|tinha apenas) (?:so |apenas |somente )?${QT}\\b(?! (?:e|errad))`), new RegExp(`\\b${QT} \\w+ (?:em vez|ao inves) de\\b`)];
  const OK = /(tudo certo|certinho|amei|ficaram? (lind|perfeit)|adorei|obrigad[oa]!?$|devolveram meu dinheiro|ja resolv|chegaram as (duas|tres))/;
  const R = {
    nao_recebido: /((nao|nunca) (recebi|chegou|foi entregue|apareceu|veio)(?! (a|nenhuma) nota)|ainda nao (recebi|chegou|veio|apareceu)(?! (a|nenhuma) nota)|cade (meu|minha|o|a) (pedido|encomenda|compra|pacote)|(e|recebi) nada ate|sumiu (meu|o) pacote|esperando desde|nada ate agora)/,
    produto_errado: /(errad[oa]|trocad[oa]|outr[oa] (cor|modelo|produto)|veio escrito)/, avaria: /(quebrad|defeito|rachad|riscad|amassad|parou de funcionar|vazando)/,
    devolveu: /(ja devolvi|\bdevolvi\b|postei a devolucao)/, cobranca: /(cobrad[oa]|cobraram|cobranca|duas vezes no cartao|no meu cartao)/, nota: /(nota fiscal|\bnf\b|nota certa)/,
  };
  function ler(msgs) {
    const certas = new Map(), pessoa = new Map();
    for (const m of msgs) {
      const t = limpa(m.texto), qtd = (m.comprou || []).reduce((s, i) => s + i.qtd, 0), ps = [], poe = (tipo, x = {}) => ps.push({ tipo, trecho: m.texto, qtd_recebida: null, valor: null, ...x });
      if (OK.test(t)) { certas.set(m.id, { problemas: [], trecho_sem_problema: m.texto }); continue; }
      const q = qtd > 1 && !/nota fiscal/.test(t) ? VEIO.map(r => t.match(r)?.[1]).filter(Boolean).map(num).find(x => x < qtd) : undefined;
      if (q !== undefined || (qtd > 1 && /\bfalt(a|ou|ando)\b/.test(t))) poe('faltou_item', { qtd_recebida: q ?? null });
      for (const k of Object.keys(R)) if (R[k].test(t) && !(k === 'nao_recebido' && ps.length)) poe(k, k === 'cobranca' ? { valor: C.numeros(m.texto).at(-1) ?? null } : {});
      if (ps.length) certas.set(m.id, { problemas: ps }); else pessoa.set(m.id, 'Nenhuma palavra conhecida.');
    }
    return { certas, pessoa };
  }
  return { ler };
});
