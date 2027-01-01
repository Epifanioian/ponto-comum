// Mediação: a pessoa entre o cliente e os setores. Este arquivo monta a fila dela e mostra a conta do que pode ser evitado.
// Não usa IA. O risco é uma lista de sinais à vista, e não a probabilidade de um processo: o projeto não tem dados de processos.
(function (raiz, fabrica) {
  if (typeof module === 'object') module.exports = fabrica();
  else raiz.Mediacao = fabrica();
})(this, function () {
  const DIA = 864e5, plano = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const dias = (de, ate) => de && ate ? Math.max(0, Math.round((Date.parse(ate + 'T00:00:00Z') - Date.parse(de + 'T00:00:00Z')) / DIA)) : 0;

  // O que o cliente costuma poder exigir, por tipo de problema. Lei 8.078/1990, Código de Defesa do Consumidor (CDC).
  const OFERTA = ['Receber o que foi prometido, aceitar um equivalente ou cancelar com o dinheiro de volta.', 'CDC, art. 35'];
  const DIREITO = {
    nao_recebido: OFERTA, faltou_item: OFERTA, produto_errado: OFERTA,
    avaria: ['Conserto em até 30 dias. Depois disso, troca, dinheiro de volta ou desconto.', 'CDC, art. 18'],
    devolveu: ['Dinheiro de volta, quando desistiu em até 7 dias do recebimento.', 'CDC, art. 49'],
    cobranca: ['Devolução do que pagou a mais, em dobro, salvo engano justificável.', 'CDC, art. 42'],
    nota: ['Receber a nota fiscal da compra.', ''],
  };
  // Nome do problema em cada regra da conciliação.
  const TIPO = { entrega_contestada: 'nao_recebido', entrega_atrasada: 'nao_recebido', entrega_incompleta: 'faltou_item', produto_errado: 'produto_errado', avaria: 'avaria', devolucao_nao_registrada: 'devolveu', cobranca_difere: 'cobranca', nota_pedida: 'nota', sem_nota: 'nota', nota_difere: 'nota' };
  const AMEACA = /\bprocon\b|\badvogad[oa]s?\b|\bjuizado\b|\bpequenas causas\b|\bjustica\b|\bjudicial(mente)?\b|\bprocess(o|ar|arei) (contra )?(voces|a loja|a empresa)\b|\b(vou|irei|quero) processar (voces|a loja|a empresa)\b|\bentrar com (um )?processo\b|\breclame aqui\b|\bconsumidor\.gov/;

  // Cada sinal vale pontos escolhidos, e não medidos. A tela mostra os motivos ao lado do nível.
  function risco({ tipo, textos = [], espera = 0, grupo = 1 }) {
    const m = []; let p = 0;
    if (textos.some(t => AMEACA.test(plano(t)))) { p += 3; m.push('fala em Procon, Justiça ou reclamação pública'); }
    if (espera >= 30) { p += 3; m.push(`espera há ${espera} dias`); } else if (espera >= 7) { p++; m.push(`espera há ${espera} dias`); }
    if (['nao_recebido', 'faltou_item', 'produto_errado', 'cobranca', 'devolveu'].includes(tipo)) { p++; m.push('o que foi prometido não foi cumprido'); }
    if (textos.length > 1 && grupo === 1) { p++; m.push(`já escreveu ${textos.length} vezes`); }
    if (grupo >= 3) { p++; m.push(`o mesmo erro pode atingir ${grupo} clientes`); }
    return { pontos: p, nivel: p >= 3 ? 'alto' : p === 2 ? 'médio' : 'baixo', motivos: m };
  }

  // Um item por causa em comum e um por cliente fora dela. Quem está em um grupo não aparece duas vezes.
  function fila({ b, sinais = [], grupos = [], duvidas = new Set(), hoje }) {
    const ms = new Map(); for (const m of b.mensagens) ms.set(m.pedido, [...(ms.get(m.pedido) || []), m]);
    const de = ps => ps.flatMap(p => ms.get(p) || []), espera = l => Math.max(0, ...l.map(m => dias(m.data, hoje))), itens = [], visto = new Set();
    for (const s of sinais) {
      const l = de(s.reclamaram); s.reclamaram.forEach(p => visto.add(p));
      itens.push({ quem: 'grupo', chave: s.chave, nome: s.nome, onde: s.onde, clientes: s.reclamaram.length, tipo: s.tipo, direito: DIREITO[s.tipo] || null, espera: espera(l), risco: risco({ tipo: s.tipo, textos: l.map(m => m.texto), espera: espera(l), grupo: s.reclamaram.length + s.avisar.length }) });
    }
    for (const g of grupos) if (g.tipo === 'cliente') for (const c of g.casos) {
      if (visto.has(c.pedido)) continue; visto.add(c.pedido);
      const tipo = TIPO[g.regra] || null, l = de([c.pedido]);
      itens.push({ quem: 'cliente', pedido: c.pedido, regra: g.regra, nome: g.nome, clientes: 1, tipo, direito: DIREITO[tipo] || null, espera: espera(l), risco: risco({ tipo, textos: l.map(m => m.texto), espera: espera(l) }) });
    }
    for (const p of duvidas) if (!visto.has(p)) { const l = de([p]); visto.add(p); itens.push({ quem: 'duvida', pedido: p, nome: 'Mensagem que a IA não entendeu', clientes: 1, tipo: null, direito: null, espera: espera(l), risco: risco({ textos: l.map(m => m.texto), espera: espera(l) }) }); }
    return itens.sort((x, y) => y.risco.pontos - x.risco.pontos || y.clientes - x.clientes || y.espera - x.espera || String(x.pedido || x.chave).localeCompare(String(y.pedido || y.chave)));
  }

  // Quanto pode valer por mês. Só "antes" e "itens" vêm do lote. O resto é suposição, e a pessoa troca pelos números da empresa.
  const SUPOE = { reclamacoes: 1000, viram: 2, resolve: 80, custo: 3000, minutos: 10, hora: 40 };
  const LIMITE = { reclamacoes: [1, 1e7], viram: [0, 100], resolve: [0, 100], custo: [0, 1e6], minutos: [0, 480], hora: [0, 1000] };
  const limpa = s => Object.fromEntries(Object.entries(SUPOE).map(([k, v]) => { const x = Number(s?.[k]); return [k, Number.isFinite(x) && s[k] !== '' && s[k] != null ? Math.min(LIMITE[k][1], Math.max(LIMITE[k][0], x)) : v]; }));
  // antes: parte das reclamações que chegou depois do dia do alerta. itens: decisões da Mediação por mensagem recebida.
  function conta({ antes, itens }, supoe = {}) {
    const s = limpa(supoe), avisados = s.reclamacoes * antes, processos = avisados * s.resolve / 100 * s.viram / 100, horas = s.reclamacoes * itens * s.minutos / 60;
    return { supoe: s, avisados, processos, evita: processos * s.custo, horas, gasta: horas * s.hora, saldo: processos * s.custo - horas * s.hora };
  }

  // A trava dá trabalho à Mediação? Só quando alguém a liga. A oferta barrada volta para quem cuida do cadastro.
  function viabilidade({ ofertas, barradas, grupo }) {
    return { ofertas, barradas, cadastro: barradas, mediacao: 0, evitou: grupo ? { reclamaram: grupo.reclamaram, total: grupo.total } : null };
  }

  // Onde o agente se liga em uma loja de verdade. "hoje" diz o que existe neste projeto, sem arredondar para cima.
  const CANAIS = [
    { id: 'site', nome: 'Site da loja', onde: 'Chat e aba de reclamações, na área “Meus pedidos”', le: 'A mensagem já chega com o número do pedido.', fala: 'Responde na mesma conversa.', liga: 'Um aviso automático (webhook) da loja para o agente.', hoje: 'Simulado no servidor do projeto', ordem: 1 },
    { id: 'whatsapp', nome: 'WhatsApp', onde: 'O número oficial da loja', le: 'O agente acha o pedido pelo telefone ou pergunta o número.', fala: 'Faz a pergunta de confirmação e envia o aviso aprovado.', liga: 'A API oficial para empresas. Para a loja puxar assunto, o modelo da mensagem precisa ser aprovado, e o cliente, ter aceitado receber.', hoje: 'Ainda não ligado', ordem: 2 },
    { id: 'email', nome: 'E-mail e SAC', onde: 'A central de atendimento que a loja já usa', le: 'Cada chamado vira uma mensagem na fila.', fala: 'Deixa a resposta pronta no chamado.', liga: 'A API da central de atendimento.', hoje: 'Entra por arquivo CSV', ordem: 3 },
    { id: 'reclameaqui', nome: 'Reclame Aqui', onde: 'A página da empresa', le: 'Reclamações públicas, com o texto do cliente.', fala: 'Não responde sozinho. A Mediação escreve e publica.', liga: 'A integração oferecida às empresas clientes da plataforma.', hoje: 'Ainda não ligado', ordem: 4 },
    { id: 'marketplace', nome: 'Marketplaces', onde: 'As perguntas e reclamações de cada canal de venda', le: 'A reclamação vem ligada ao pedido do canal.', fala: 'Responde dentro do canal, conforme as regras dele.', liga: 'A API de cada marketplace.', hoje: 'Ainda não ligado', ordem: 5 },
    { id: 'consumidor', nome: 'Consumidor.gov.br', onde: 'O portal público de reclamações', le: 'A Mediação registra a reclamação na fila.', fala: 'A Mediação responde no portal, em até 10 dias.', liga: 'Não encontrei uma integração pública. O registro é feito à mão.', hoje: 'Fora do projeto', ordem: 6 },
  ];
  return { DIREITO, TIPO, SUPOE, LIMITE, CANAIS, risco, fila, conta, viabilidade, dias };
});
