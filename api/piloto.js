// Piloto: o mesmo agente da página, rodando no servidor. De tempos em tempos, busca os sistemas, lê só as mensagens novas e abre os casos.
// Trabalha com a página fechada. O que precisa de aprovação continua esperando uma pessoa, na tela.
const crypto = require('crypto'), { montar } = require('./lote.js'), C = require('../concilia.js'), L = require('../leitor.js'), D = require('../dados.js'), Agente = require('../agente.js'), Canal = require('../canal.js'), Gravacao = require('../gravacao.js');
const dia = () => { const d = new Date(), z = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
const exv = b => b.mensagens.map(m => m.pedido + m.texto).join('|').length + '-' + b.pedidos.length;

function criar({ cfg, banco, ia = null, simulado = true, segundos = 30 }) {
  const lidas = new Map(), S = { ligado: true, segundos, ciclos: 0, em: null, recado: 'Ainda não rodou.', mensagens: 0, esperando: 0, decisoes: 0, abriu: 0 }; let antes = '', rodando = null, relogio = null;
  const chave = m => m.pedido + '|' + m.texto;
  async function ciclo() {
    const x = await montar(cfg); S.ciclos++; S.em = new Date().toISOString();
    if (x.erro) { S.recado = x.erro; return; }
    const lote = simulado ? 'exemplo' : 'meus', id = crypto.createHash('sha256').update(JSON.stringify([x.arquivos, banco.travas().map(t => t.id)])).digest('hex');
    if (id === antes) { S.recado = 'Nada novo desde o último ciclo.'; return; }
    const b = C.carregar(x.arquivos), novas = L.preparar(b).filter((m, i) => !lidas.has(chave(b.mensagens[i])));
    if (novas.length) {
      const ms = new Map(b.mensagens.map(m => [m.id, m]));
      if (ia) { const r = await L.ler(novas, ia, {}); for (const [k, v] of r.certas) lidas.set(chave(ms.get(k)), { r: v }); for (const [k, v] of r.pessoa) lidas.set(chave(ms.get(k)), { pessoa: v }); }
      else if (Gravacao?.exv === exv(b)) { for (const v of Gravacao.certas) lidas.set(chave(ms.get(v.id)), { r: v }); for (const [k, v] of Gravacao.pessoa) lidas.set(chave(ms.get(k)), { pessoa: v }); }
    }
    const leituras = new Map(), pessoa = new Map(); for (const m of b.mensagens) { const v = lidas.get(chave(m)); if (v?.r) leituras.set(m.id, v.r); else if (v) pessoa.set(m.id, v.pessoa); }
    S.mensagens = b.mensagens.length; S.esperando = b.mensagens.length - leituras.size - pessoa.size;
    const hoje = dia(), p = Agente.preparar(b, leituras, { corte: simulado ? D.gerar().corte : hoje }), plano = Agente.trabalhar({ ...p, b, leituras, pessoa, canal: simulado ? Canal.simulado(D.clientes()) : null, estado: { travas: banco.travas().filter(t => t.lote === lote) } });
    const ja = new Set(banco.estado().casos.filter(c => c.dados.lote === lote && !c.dados.antigo).map(c => c.dados.regra)); let abriu = 0;
    for (const c of plano.casos) if (!ja.has(c.regra)) { banco.salvarCaso(crypto.randomUUID(), 0, Agente.caso(c, lote, hoje), 'Agente'); abriu++; }
    S.abriu += abriu; S.decisoes = plano.pedidos.length; S.recado = S.esperando ? `Faltam ${S.esperando} mensagens. ${ia ? 'A leitura continua no próximo ciclo.' : 'Sem IA ligada ao servidor, elas não são lidas.'}` : `Leu ${S.mensagens} mensagens e abriu ${abriu} casos.`;
    if (!S.esperando) antes = id;
  }
  // Um ciclo por vez. Falha em um ciclo não derruba o servidor: tenta de novo no próximo.
  const rodar = () => rodando ??= ciclo().catch(e => { S.recado = 'O ciclo falhou e será repetido.'; S.erro = e.message; }).finally(() => { rodando = null; });
  relogio = setInterval(rodar, segundos * 1000); relogio.unref(); setTimeout(rodar, 50).unref();
  return { rodar, parar: () => clearInterval(relogio), estado: () => ({ ...S, leituras: [...lidas].map(([k, v]) => [k, v]) }) };
}
module.exports = { criar };
