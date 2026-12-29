// Junta os sistemas num lote só, no mesmo formato dos arquivos que a tela já aceita.
const conectores = require('./conectores.js');
const SISTEMAS = [
  { id: 'loja', nome: 'Loja virtual', tipo: 'GraphQL', obrigatorio: true, resumo: d => `${d.pedidos.length} pedidos e ${d.ofertas.length} ofertas` },
  { id: 'atendimento', nome: 'Atendimento', tipo: 'REST', obrigatorio: true, resumo: d => `${d.length} mensagens` },
  { id: 'erp', nome: 'ERP', tipo: 'REST', resumo: d => `${d.length} cadastros de kit`, efeito: 'Sem ele, não dá para comparar o anúncio com o cadastro.' },
  { id: 'transportadora', nome: 'Transportadora', tipo: 'REST', resumo: d => `${d.length} envios`, efeito: 'Sem ela, falhas de rota não são encontradas.' },
];
const cel = v => { const t = String(v ?? ''); return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
const csv = (cab, linhas) => [cab.join(';'), ...linhas.map(l => l.map(cel).join(';'))].join('\n');

async function montar(cfg) {
  const r = await Promise.allSettled(SISTEMAS.map(s => conectores[s.id](cfg[s.id])));
  const sistemas = SISTEMAS.map((s, i) => r[i].status === 'fulfilled'
    ? { id: s.id, nome: s.nome, tipo: s.tipo, ok: true, resumo: s.resumo(r[i].value.dados), tentativas: r[i].value.tentativas }
    : { id: s.id, nome: s.nome, tipo: s.tipo, ok: false, erro: r[i].reason.message, efeito: s.efeito || 'Sem ele, não há lote.', tentativas: r[i].reason.tentativas || 1 });
  const d = Object.fromEntries(SISTEMAS.map((s, i) => [s.id, r[i].value?.dados]));
  const falta = SISTEMAS.filter((s, i) => s.obrigatorio && !sistemas[i].ok);
  if (falta.length) return { sistemas, erro: `${falta.map(s => s.nome).join(' e ')} não respondeu. O lote não foi montado.` };

  const envio = new Map((d.transportadora || []).map(e => [e.pedido, e])), kit = new Map((d.erp || []).map(k => [k.oferta + '|' + k.cod, k]));
  const arquivos = [
    { nome: 'pedidos.csv', texto: csv(['pedido', 'canal', 'data', 'status', 'cod', 'produto', 'qtd', 'valor_unitario', 'frete', 'desconto', 'transportadora', 'uf', 'envio', 'oferta'],
      d.loja.pedidos.flatMap(p => p.produtos.map(i => { const e = envio.get(p.id) || {}; return [p.id, p.canal, p.data, p.situacao, i.cod, i.nome, i.quantidade, i.preco, p.frete, p.desconto, e.transportadora, e.uf, e.data, p.oferta]; }))) },
    { nome: 'mensagens.csv', texto: csv(['pedido', 'texto', 'data'], d.atendimento.map(m => [m.pedido, m.texto, m.data])) },
  ];
  const ofertas = d.loja.ofertas.filter(o => kit.has(o.nome + '|' + o.cod)); // só compara o que os dois sistemas têm
  if (ofertas.length) arquivos.push({ nome: 'ofertas.csv', texto: csv(['oferta', 'cod', 'anuncio', 'cadastro', 'preco_anuncio', 'preco_cadastro', 'prazo_anuncio', 'prazo_cadastro', 'inicio'], ofertas.map(o => { const k = kit.get(o.nome + '|' + o.cod); return [o.nome, o.cod, o.quantidadeAnunciada, k.separar, o.preco, k.preco, o.prazo, k.prazo, o.inicio]; })) });
  return { arquivos, sistemas };
}
module.exports = { montar };
