// Quatro sistemas de mentira, com os dados fictícios do exemplo. Servem para testar a integração sem depender de ninguém.
// O ERP falha na primeira chamada, de propósito, para mostrar a nova tentativa.
const http = require('http'), { buscar } = require('./buscar.js'), C = require('../concilia.js'), M = require('../motor.js'), D = require('../dados.js');
const abre = f => new Promise(ok => { const s = http.createServer((q, r) => { let c = ''; q.on('data', x => { c += x; }); q.on('end', async () => { let x; try { x = await f(q, c); } catch (e) { x = [500, { erro: 'falha no simulador' }]; } const [st, corpo, cab] = x; r.writeHead(st, { 'content-type': 'application/json; charset=utf-8', ...cab }); r.end(JSON.stringify(corpo)); }); }); s.listen(0, '127.0.0.1', () => ok(s)); });

async function abrir({ falhas = { erp: 1 }, fora = [] } = {}) {
  const b = C.carregar(D.gerar().arquivos), resta = { ...falhas }, vistos = {}, noAr = new Set(); let gancho = null;
  const nota = new Map(b.notas.filter(n => M.papel(n) === 'venda').map(n => [n.pedido, n])), dono = new Map([...nota].map(([p, n]) => [n.chave, p])), cte = new Map(b.ctes.flatMap(c => c.chaves.map(k => [dono.get(k), c])));
  const pedidos = b.pedidos.map(p => ({ id: p.pedido, canal: p.canal, data: p.data, situacao: p.status, frete: p.frete, desconto: p.desconto, oferta: p.oferta, produtos: p.itens.map(i => ({ cod: i.cod, nome: i.nome, quantidade: i.qtd, preco: i.unit })) }));
  const guarda = (id, f) => (q, c) => { vistos[id] = (vistos[id] || 0) + 1; if (fora.includes(id)) return [503, { erro: 'fora do ar' }]; if (resta[id] > 0) { resta[id]--; return [503, { erro: 'tente de novo' }, { 'retry-after': '0' }]; } return f(q, c); };
  const lista = (caminho, itens) => q => q.url === caminho ? [200, { itens }] : [404, { erro: 'não existe' }];
  const nomes = new Map(b.pedidos.flatMap(p => p.itens.map(i => [i.cod, i.nome])));
  const kits = b.ofertas.map(o => ({ oferta: o.oferta, cod: o.cod, separar: o.cadastro, preco: o.pares.preco?.[1] ?? null, prazo: o.pares.prazo?.[1] ?? null })), futuras = [...new Set(b.ofertas.filter(o => o.inicio).map(o => o.oferta))];
  // Antes de publicar, a loja pergunta. Sem resposta, não publica.
  async function publicar(nome) {
    if (!futuras.includes(nome)) return { publicada: false, motivos: ['Esta oferta não está em rascunho na loja.'] };
    if (noAr.has(nome)) return { publicada: true, motivos: [] };
    if (!gancho) return { publicada: false, motivos: ['A loja não conseguiu perguntar se a oferta está certa.'] };
    const itens = b.ofertas.filter(o => o.oferta === nome).map(o => ({ cod: o.cod, nome: nomes.get(o.cod), quantidade: o.anuncio, preco: o.pares.preco?.[0] ?? null, prazo: o.pares.prazo?.[0] ?? null }));
    try { const r = (await buscar(gancho.url, { metodo: 'POST', chave: gancho.chave, corpo: { nome, itens }, pausa: 50 })).dados; if (r.pode === true) noAr.add(nome); return { publicada: r.pode === true, motivos: r.motivos || [] }; }
    catch (e) { return { publicada: false, motivos: ['A loja não conseguiu perguntar se a oferta está certa.'] }; }
  }
  const rotas = {
    loja: async (q, c) => {
      if (q.method !== 'POST' || q.url !== '/graphql') return [404, { erro: 'não existe' }];
      let x; try { x = JSON.parse(c); } catch (e) { return [400, { erro: 'corpo inválido' }]; }
      if (/\bpublicarOferta\b/.test(x.query)) return [200, { data: { publicarOferta: await publicar(x.variables?.nome) } }];
      if (/\brascunhos\b/.test(x.query)) return [200, { data: { rascunhos: futuras.map(n => ({ nome: n, inicio: b.ofertas.find(o => o.oferta === n).inicio, publicada: noAr.has(n) })) } }];
      if (/\bofertas\b/.test(x.query)) return [200, { data: { ofertas: b.ofertas.map(o => ({ nome: o.oferta, cod: o.cod, quantidadeAnunciada: o.anuncio, preco: o.pares.preco?.[0] ?? null, prazo: o.pares.prazo?.[0] ?? null, inicio: o.inicio })) } }];
      if (!/\bpedidos\b/.test(x.query)) return [200, { errors: [{ message: 'consulta desconhecida' }] }];
      const { depois, quantos } = x.variables, i = depois ? pedidos.findIndex(p => p.id === depois) + 1 : 0, itens = pedidos.slice(i, i + quantos);
      return [200, { data: { pedidos: { itens, pagina: { temMais: i + quantos < pedidos.length, cursor: itens.at(-1)?.id || null } } } }];
    },
    atendimento: lista('/v1/mensagens', b.mensagens.map(m => ({ pedido: m.pedido, texto: m.texto, data: m.data }))),
    erp: (q, c) => {
      if (q.method !== 'PUT') return lista('/v1/kits', kits)(q);
      let x; try { x = JSON.parse(c); } catch (e) { return [400, { erro: 'corpo inválido' }]; }
      const k = kits.find(k => k.oferta === x.oferta && k.cod === x.cod); if (!k) return [404, { erro: 'kit não existe' }];
      for (const f of ['separar', 'preco', 'prazo']) if (f in x) { if (!(Number.isFinite(x[f]) && x[f] >= 0)) return [400, { erro: 'valor inválido' }]; k[f] = x[f]; }
      return [200, k];
    },
    transportadora: lista('/v1/envios', [...cte].filter(([p]) => p).map(([p, c]) => ({ pedido: p, transportadora: c.transportadora, uf: nota.get(p).ufDest, data: c.data }))),
  };
  const cfg = {}, srv = []; for (const id of Object.keys(rotas)) { const s = await abre(guarda(id, rotas[id])); srv.push(s); cfg[id] = { url: `http://127.0.0.1:${s.address().port}`, pausa: 50 }; }
  return { cfg, vistos, ligar: g => { gancho = g; }, fechar: () => srv.forEach(s => { s.closeAllConnections?.(); s.close(); }) };
}
module.exports = { abrir };
