// Serve a página, busca os sistemas, guarda o trabalho no banco e responde à loja. Uso: node servidor.js
// Para um sistema real, informe o endereço e a chave por variável de ambiente, como LOJA_URL e LOJA_CHAVE.
// As chaves ficam só aqui, e nunca vão para o navegador.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { montar } = require('./api/lote.js'), { abrir } = require('./api/simuladores.js'), Banco = require('./api/banco.js'), Porta = require('./api/porta.js'), conectores = require('./api/conectores.js'), Trava = require('./trava.js'), IA = require('./api/ia.js'), Piloto = require('./api/piloto.js');
const { Recusa } = Banco, TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.webp': 'image/webp' }, LIMITE = 300000;
// Só os arquivos da página. O código do servidor e o resto da pasta não são entregues.
const PAGINA = new Set(['index.html', ...[...fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').matchAll(/<script src="([\w.-]+)(?:\?v=\w+)?"/g)].map(x => x[1]), 'estilo.css', 'fontes/dm-serif-display.woff2', 'fontes/inter.woff2', 'imagens/caixas.jpg', 'imagens/icone.svg', 'como-fiz.html', 'imagens/trava.jpg', 'imagens/relevo.jpg', 'imagens/brasil.webp']);
const LOCAL = /^(localhost|127\.0\.0\.1)(:\d+)?$/;

const corpo = q => new Promise((ok, nao) => {
  let n = 0; const p = [];
  q.on('data', x => { n += x.length; if (n <= LIMITE) p.push(x); });
  q.on('end', () => { if (n > LIMITE) return nao(new Recusa(413, 'conteúdo grande demais')); try { const x = JSON.parse(Buffer.concat(p).toString()); if (!x || typeof x !== 'object') throw 0; ok(x); } catch (e) { nao(new Recusa(400, 'corpo inválido')); } });
  q.on('error', nao);
});
const mesma = (a, b) => { const h = x => crypto.createHash('sha256').update(String(x)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };

async function criar({ banco: arquivo = ':memory:', piloto = 0, ia: cfgIA = IA.configurar(), ...opcoes } = {}) {
  const sim = await abrir(opcoes), cfg = { ...sim.cfg }, banco = Banco.abrir(arquivo), chave = process.env.CONFERIR_CHAVE || crypto.randomBytes(24).toString('hex');
  let simulado = true;
  for (const id of Object.keys(cfg)) { const u = process.env[id.toUpperCase() + '_URL']; if (u) { simulado = false; cfg[id] = { url: u.replace(/\/$/, ''), chave: process.env[id.toUpperCase() + '_CHAVE'] }; } }
  const frase = t => { const r = { campo: String(t?.campo ?? ''), op: String(t?.op ?? '') }; if (!/^[\p{L}0-9_ ]{1,40}$/u.test(r.campo) || !Object.hasOwn(Trava.OPS, r.op)) throw new Recusa(400, 'trava inválida'); return Trava.frase(r); };

  const pl = piloto && banco ? Piloto.criar({ cfg, banco, simulado, segundos: piloto, ia: cfgIA && (p => IA.pedir(cfgIA, p)) }) : null;

  const rotas = {
    'GET /api/piloto': async () => [200, pl ? pl.estado() : { ligado: false }],
    'GET /api/ia': async () => [200, { ligada: !!cfgIA }],
    'POST /api/ia': async q => { const x = await corpo(q); if (!cfgIA) throw new Recusa(501, 'sem IA'); if (typeof x.prompt !== 'string' || !x.prompt || x.prompt.length > 120000) throw new Recusa(400, 'pedido inválido'); try { return [200, { r: await IA.pedir(cfgIA, x.prompt) }]; } catch (e) { if (e instanceof IA.ErroIA) return [200, { code: e.code, text: e.text }]; throw e; } },
    'GET /api/lote': async () => { const x = await montar(cfg); return [x.erro ? 502 : 200, { ...x, simulado }]; },
    'GET /api/estado': async (q, u) => { const r = banco.rev(); return [200, Number(u.searchParams.get('rev')) === r && r ? { rev: r } : banco.estado()]; },
    'PUT /api/casos': async (q, u) => { const x = await corpo(q); if (!/^[\w-]{8,64}$/.test(x.id)) throw new Recusa(400, 'identificação inválida'); return [200, banco.salvarCaso(x.id, Number(x.v) || 0, x.dados, x.quem)]; },
    'DELETE /api/casos': async q => { const x = await corpo(q); return [200, banco.apagarCaso(String(x.id), Number(x.v), x.quem)]; },
    'PUT /api/travas': async q => { const x = await corpo(q), t = x.trava, f = frase(t); if (!['exemplo', 'meus'].includes(t.lote)) throw new Recusa(400, 'lote inválido'); return [200, banco.ligarTrava(t, x.quem, f)]; },
    'DELETE /api/travas': async q => { const x = await corpo(q), t = banco.travas().find(t => t.id === Number(x.id)); return [200, t ? banco.desligarTrava(t.id, x.quem, Trava.frase(t)) : {}]; },
    'GET /api/ofertas': async () => { const [rascunhos, kits] = await Promise.all([conectores.rascunhos(cfg.loja), conectores.erp(cfg.erp).then(r => r.dados, () => [])]); return [200, { rascunhos, kits, simulado }]; },
    'POST /api/ofertas/publicar': async q => { const x = await corpo(q); banco.anotar(x.quem, `pediu para publicar "${String(x.nome).slice(0, 200)}"`); return [200, await conectores.publicar(cfg.loja, String(x.nome))]; },
    // Só no simulado: mostra o ciclo completo sem mexer em cadastro de verdade.
    'POST /api/ofertas/corrigir': async q => { const x = await corpo(q); if (!simulado) throw new Recusa(403, 'correção automática só existe no ERP simulado'); const de = { quantidade: 'separar', preco: 'preco', prazo: 'prazo' }[x.campo]; if (!de) throw new Recusa(400, 'campo inválido'); await conectores.corrigirKit(cfg.erp, { oferta: x.nome, cod: x.cod, [de]: x.valor }); banco.anotar(x.quem, `acertou o cadastro de "${String(x.nome).slice(0, 200)}": ${Trava.nomeDe(x.campo)} ${Number(x.valor)}`); return [200, {}]; },
    // Chamada pela loja, com chave própria.
    'POST /api/ofertas/conferir': async q => { if (!mesma(q.headers.authorization, 'Bearer ' + chave)) throw new Recusa(401, 'chave inválida'); const o = await corpo(q), r = await Porta.conferir(o, banco.travas(), cfg.erp); banco.anotar('Loja virtual', `perguntou se pode publicar "${String(o.nome).slice(0, 200)}". Resposta: ${r.pode ? r.travas ? 'sim' : 'sim, sem nenhuma trava ligada' : 'não. ' + r.motivos.join(' ')}`); return [200, r]; },
  };
  const s = http.createServer(async (q, r) => {
    const fim = (st, tipo, corpo) => { r.writeHead(st, { 'content-type': /^(image|font)/.test(tipo) ? tipo : tipo + '; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' }); r.end(corpo); }, json = (st, x) => fim(st, 'application/json', JSON.stringify(x));
    // Outro site aberto no mesmo navegador não pode ler nem mudar nada aqui.
    if (!LOCAL.test(q.headers.host || '') || (q.headers.origin && q.headers.origin !== 'http://' + q.headers.host)) return fim(403, 'text/plain', 'origem não aceita');
    const u = new URL(q.url, 'http://localhost'), f = rotas[`${q.method} ${u.pathname}`];
    if (f) {
      try {
        if (!banco && !['/api/lote', '/api/ia', '/api/piloto'].includes(u.pathname)) throw new Recusa(501, 'sem banco de dados');
        if (q.method !== 'GET' && !/^application\/json\b/.test(q.headers['content-type'] || '')) throw new Recusa(415, 'envie JSON');
        return json(...await f(q, u));
      } catch (e) { if (e instanceof Recusa) return json(e.st, { erro: e.message, ...e.extra }); console.error(e); return json(e.name === 'Falha' || e.tentativas ? 502 : 500, { erro: e.tentativas ? 'Um dos sistemas não respondeu.' : 'Não foi possível concluir.' }); }
    }
    if (q.method !== 'GET') return fim(405, 'text/plain', 'método não aceito');
    const nome = u.pathname === '/' ? 'index.html' : u.pathname.slice(1);
    if (!PAGINA.has(nome)) return fim(404, 'text/plain', 'não encontrado');
    fim(200, TIPOS[path.extname(nome)], fs.readFileSync(path.join(__dirname, nome)));
  });
  s.on('listening', () => sim.ligar({ url: `http://127.0.0.1:${s.address().port}/api/ofertas/conferir`, chave }));
  s.on('close', () => { pl?.parar(); sim.fechar(); banco?.fechar(); }); s.piloto = pl; return s;
}
module.exports = { criar };
if (require.main === module) {
  const porta = Number(process.env.PORT) || 3000;
  if (!Banco.disponivel) console.log('Esta versão do Node não tem o banco de dados. Use a 22.13 ou mais nova. Por enquanto, o trabalho fica salvo só no navegador.');
  const piloto = process.argv.includes('--piloto') ? Number(process.env.PILOTO_SEGUNDOS) || 30 : 0;
  criar({ banco: process.env.BANCO || path.join(__dirname, 'ponto-comum.db'), piloto }).then(s => {
    s.on('error', e => { console.log(e.code === 'EADDRINUSE' ? `A porta ${porta} já está em uso. Feche o outro servidor ou escolha outra porta.` : e.message); process.exit(1); });
    s.listen(porta, '127.0.0.1', () => console.log(`Abra http://localhost:${porta}${piloto ? `\nO agente trabalha sozinho a cada ${piloto} segundos.` : ''}${IA.configurar() ? '\nIA ligada.' : ''}`));
  });
}
