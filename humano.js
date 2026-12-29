// Respostas do formulário: mensagens e atendimentos escritos por pessoas.
// Cada pergunta traz um código, como [C01]. O cenário da pergunta diz qual problema a mensagem deveria contar.
(function (raiz, fabrica) {
  if (typeof module === 'object') module.exports = fabrica(require('./concilia.js'), require('./leitor.js'));
  else raiz.Humano = fabrica(raiz.Concilia, raiz.Leitor);
})(this, function (C, L) {
  const G = 'Garrafa térmica 500 ml', K = 'Capinha personalizada com nome', M = 'Mochila urbana 20 L';
  const CENARIOS = {
    C01: { grupo: 1, cena: 'Você comprou 2 garrafas térmicas, e na caixa só veio 1.', comprou: [[G, 2]], tipos: ['faltou_item'] },
    C02: { grupo: 1, cena: 'Você comprou uma capinha. O prazo passou há 10 dias, e nada chegou.', comprou: [[K, 1]], tipos: ['nao_recebido'] },
    C03: { grupo: 1, cena: 'A capinha chegou com o seu nome escrito errado.', comprou: [[K, 1]], tipos: ['produto_errado'] },
    C04: { grupo: 1, cena: 'A garrafa chegou amassada, mas a loja já mandou outra e deu tudo certo. Você escreve para agradecer.', comprou: [[G, 1]], tipos: [] },
    C05: { grupo: 2, cena: 'O zíper da mochila nova não fecha.', comprou: [[M, 1]], tipos: ['avaria'] },
    C06: { grupo: 2, cena: 'Você já devolveu a garrafa pelos Correios, e ninguém falou mais nada.', comprou: [[G, 1]], tipos: ['devolveu'] },
    C07: { grupo: 2, cena: 'O combinado era R$ 139,80, e cobraram R$ 169,90 no seu cartão.', comprou: [[K, 2]], tipos: ['cobranca'] },
    C08: { grupo: 2, cena: 'Você não gostou da garrafa e quer saber como devolver. Ela ainda está com você.', comprou: [[G, 1]], tipos: [] },
    C09: { grupo: 3, cena: 'A mochila chegou, mas a nota fiscal não veio, e você precisa dela para a garantia.', comprou: [[M, 1]], tipos: ['nota'] },
    C10: { grupo: 3, cena: 'A capinha veio na cor errada e ainda chegou riscada.', comprou: [[K, 1]], tipos: ['produto_errado', 'avaria'] },
    C11: { grupo: 3, cena: 'Faz 20 dias que você espera a capinha. Reclame com ironia.', comprou: [[K, 1]], tipos: ['nao_recebido'] },
    C12: { grupo: 3, cena: 'Você está chateado com o pedido de 3 garrafas, mas escreve com pressa e não explica o motivo.', comprou: [[G, 3]], tipos: null },
  };
  function importar(texto) {
    const linhas = C.csv(texto), msgs = [], estilo = [], notas = [];
    if (!linhas.length) throw new Error('O arquivo não tem respostas.');
    const cols = Object.keys(linhas[0]).map(k => [k, (k.match(/\[([can]\d\d)\]/i) || [])[1]?.toUpperCase()]).filter(x => x[1]);
    if (!cols.length) throw new Error('Não encontrei as perguntas do formulário. Os códigos, como [C01], precisam continuar nos títulos.');
    linhas.forEach((l, i) => cols.forEach(([k, cod]) => {
      const t = (l[k] || '').trim(); if (!t) return;
      if (cod[0] === 'N') { const v = Number(t); if (v >= 1 && v <= 5) notas.push(v); return; }
      if (t.length < 8) return;
      if (cod[0] === 'A') { estilo.push(L.mascarar(t).slice(0, 500)); return; }
      const c = CENARIOS[cod]; if (!c) return;
      msgs.push({ id: `${cod}-${i + 1}`, texto: L.mascarar(t), comprou: c.comprou.map(([nome, qtd]) => ({ nome, qtd })), pessoa: c.tipos === null, problemas: (c.tipos || []).map(tipo => ({ tipo })) });
    }));
    return { msgs, estilo, notas, pessoas: linhas.length };
  }
  // Nas mensagens de pessoas, compara só os tipos: muita gente não escreve a quantidade nem o valor.
  function medir(res, msgs) {
    const chave = r => r.pessoa ? 'pessoa' : [...new Set(r.problemas.map(p => p.tipo))].sort().join('+') || 'nada', n = { total: msgs.length, certas: 0, erradas: 0, pessoa: 0, duvidas: 0, duvidasPegas: 0, linhas: [] };
    for (const m of msgs) {
      const r = res.certas.get(m.id), s = !r ? 'pessoa' : chave(r) === chave(m) ? 'certa' : 'errada';
      n[{ certa: 'certas', errada: 'erradas', pessoa: 'pessoa' }[s]]++; if (m.pessoa) { n.duvidas++; if (!r) n.duvidasPegas++; }
      n.linhas.push({ id: m.id, texto: m.texto, gabarito: m.pessoa ? 'precisa de uma pessoa' : L.nome(m), ia: r ? L.nome({ problemas: r.problemas.map(p => ({ tipo: p.tipo })) }) : res.pessoa.get(m.id), s });
    }
    return n;
  }
  return { CENARIOS, importar, medir };
});
