// Um conector por sistema. Cada um traduz a resposta do sistema para um formato comum.
// Para ligar um sistema real, troque só o conector dele: o resto não muda.
const { buscar, Falha } = require('./buscar.js');

const PEDIDOS = `query Pedidos($depois: String, $quantos: Int!) {
  pedidos(primeiros: $quantos, depois: $depois) {
    itens { id canal data situacao frete desconto oferta produtos { cod nome quantidade preco } }
    pagina { temMais cursor }
  }
}`;
const OFERTAS = 'query Ofertas { ofertas { nome cod quantidadeAnunciada preco prazo inicio } }';

async function graphql(cfg, query, variables = {}) {
  const r = await buscar(cfg.url + '/graphql', { ...cfg, metodo: 'POST', corpo: { query, variables } });
  if (r.dados.errors?.length) throw new Falha(r.dados.errors[0].message, { tentativas: r.tentativas }); // GraphQL responde 200 mesmo com erro
  return { dados: r.dados.data, tentativas: r.tentativas };
}
async function loja(cfg) {
  const pedidos = []; let depois = null, tentativas = 1;
  for (let pagina = 0; ; pagina++) {
    if (pagina > 500) throw new Falha('páginas demais'); // proteção contra cursor que não anda
    const r = await graphql(cfg, PEDIDOS, { depois, quantos: 50 }), p = r.dados.pedidos;
    pedidos.push(...p.itens); tentativas = Math.max(tentativas, r.tentativas);
    if (!p.pagina.temMais) break;
    if (p.pagina.cursor === depois) throw new Falha('a paginação não avançou');
    depois = p.pagina.cursor;
  }
  const o = await graphql(cfg, OFERTAS);
  return { dados: { pedidos, ofertas: o.dados.ofertas }, tentativas: Math.max(tentativas, o.tentativas) };
}
// A loja só publica depois de perguntar ao Ponto Comum. Quem decide a resposta é a api/porta.js.
const PUBLICAR = 'mutation Publicar($nome: String!) { publicarOferta(nome: $nome) { publicada motivos } }', RASCUNHOS = 'query Rascunhos { rascunhos { nome inicio publicada } }';
const publicar = async (cfg, nome) => (await graphql(cfg, PUBLICAR, { nome })).dados.publicarOferta, rascunhos = async cfg => (await graphql(cfg, RASCUNHOS)).dados.rascunhos;
const corrigirKit = async (cfg, kit) => (await buscar(cfg.url + '/v1/kits', { ...cfg, metodo: 'PUT', corpo: kit })).dados;
const rest = caminho => async cfg => { const r = await buscar(cfg.url + caminho, cfg); return { dados: r.dados.itens, tentativas: r.tentativas }; };
module.exports = { publicar, rascunhos, corrigirKit, loja, atendimento: rest('/v1/mensagens'), erp: rest('/v1/kits'), transportadora: rest('/v1/envios') };
