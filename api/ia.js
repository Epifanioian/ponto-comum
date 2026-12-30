// IA pelo servidor: troca de modelo ou de endereço é só variável de ambiente. Serve para a API de um provedor ou para um proxy da empresa.
//   IA_CHAVE e IA_MODELO são obrigatórias. IA_FORMATO: "anthropic" (/v1/messages) ou "openai" (/v1/chat/completions). IA_URL muda o endereço.
// A chave fica só aqui, e nunca vai para o navegador nem para o registro.
const { buscar } = require('./buscar.js');
const FORMATOS = {
  anthropic: { url: 'https://api.anthropic.com', caminho: '/v1/messages', cabecalhos: k => ({ 'x-api-key': k, 'anthropic-version': '2023-06-01' }), texto: d => (d.content || []).filter(x => x.type === 'text').map(x => x.text).join('') },
  openai: { url: '', caminho: '/v1/chat/completions', cabecalhos: k => ({ authorization: 'Bearer ' + k }), texto: d => d.choices?.[0]?.message?.content || '' },
};
class ErroIA extends Error { constructor(code, text) { super(code); this.code = code; this.text = text; } }

function configurar(env = process.env) {
  if (!env.IA_CHAVE || !env.IA_MODELO) return null;
  const f = FORMATOS[env.IA_FORMATO || 'anthropic']; if (!f) throw new Error('IA_FORMATO precisa ser "anthropic" ou "openai".');
  const url = (env.IA_URL || f.url).replace(/\/$/, ''); if (!url) throw new Error('Informe IA_URL, com o endereço da API ou do proxy.');
  return { f, url, chave: env.IA_CHAVE, modelo: env.IA_MODELO };
}
// O modelo às vezes devolve o JSON dentro de um bloco de código ou com uma frase antes.
function extrair(texto) {
  const t = String(texto || '').trim(); if (!t) throw new ErroIA('empty_completion', '');
  for (const x of [t, t.replace(/^[^[{]*```(?:json)?\s*/i, '').replace(/```[\s\S]*$/, ''), t.slice(Math.max(0, t.search(/[[{]/)), Math.max(t.lastIndexOf(']'), t.lastIndexOf('}')) + 1)]) { try { const r = JSON.parse(x); if (r && typeof r === 'object') return r; } catch (e) { /* tenta a próxima forma */ } }
  throw new ErroIA('invalid_json', t);
}
async function pedir(cfg, prompt, { pausa = 1000, tempo = 90000 } = {}) {
  let r; try { r = await buscar(cfg.url + cfg.f.caminho, { metodo: 'POST', tempo, pausa, cabecalhos: cfg.f.cabecalhos(cfg.chave), corpo: { model: cfg.modelo, max_tokens: 8000, messages: [{ role: 'user', content: prompt }] } }); }
  catch (e) { throw new ErroIA(/resposta 429/.test(e.message) ? 'rate_limited' : /resposta 40[13]/.test(e.message) ? 'chave_recusada' : 'fora_do_ar'); } // queda para a leitura inteira, para ela continuar depois. Não vira dúvida de mensagem
  return extrair(cfg.f.texto(r.dados));
}
module.exports = { configurar, pedir, extrair, ErroIA };
