// A porta: a loja pergunta aqui antes de publicar uma oferta.
// A loja conhece o anúncio, o ERP conhece o cadastro, e só aqui os dois se encontram.
const conectores = require('./conectores.js'), Trava = require('../trava.js');

async function conferir(oferta, travas, erp) {
  if (!oferta || typeof oferta.nome !== 'string' || !oferta.nome || !Array.isArray(oferta.itens) || !oferta.itens.length) return { pode: false, motivos: ['A loja não informou a oferta e os itens dela.'] };
  if (!travas.length) return { pode: true, motivos: [], travas: 0 };
  let kits; try { kits = (await conectores.erp(erp)).dados; } catch (e) { return { pode: false, motivos: ['O ERP não respondeu, e não deu para conferir o cadastro.'], travas: travas.length }; } // na dúvida, não publica
  const motivos = [], linhas = [], nome = c => oferta.itens.find(i => i.cod === c)?.nome || c;
  for (const i of oferta.itens) {
    const k = kits.find(x => x.oferta === oferta.nome && x.cod === i.cod); if (!k) { motivos.push(`${nome(i.cod)}: não há cadastro no ERP.`); continue; }
    const pares = {}, par = (c, a, x) => { if (a != null && x != null) pares[c] = [a, x]; };
    par('quantidade', i.quantidade, k.separar); par('preco', i.preco, k.preco); par('prazo', i.prazo, k.prazo); linhas.push({ cod: i.cod, pares });
  }
  const regras = [...new Map(travas.map(t => [t.campo + t.op, t])).values()], falhas = Trava.barradas(regras, [{ linhas }])[0]?.falhas || [];
  for (const f of falhas) motivos.push(`${nome(f.cod)}: ${Trava.nomeDe(f.campo)} ${f.a} no anúncio e ${f.c} no cadastro.`);
  return { pode: !motivos.length, motivos, falhas, travas: regras.length };
}
module.exports = { conferir };
