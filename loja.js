// Loja e ERP simulados dentro da página, para a trava funcionar sem servidor. Dados fictícios.
// Responde como o servidor.js nas três chamadas de oferta, e segue a mesma regra: antes de publicar, a loja pergunta.
(function (raiz, fabrica) {
  if (typeof module === 'object') module.exports = fabrica(require('./trava.js'));
  else raiz.Loja = fabrica(raiz.Trava);
})(this, function (Trava) {
  const DE = { quantidade: 'separar', preco: 'preco', prazo: 'prazo' };
  function criar(ofertas, nomes = new Map()) {
    const base = ofertas.map(o => ({ oferta: o.oferta, cod: o.cod, inicio: o.inicio || null, anuncio: { quantidade: o.anuncio, preco: o.pares.preco?.[0] ?? null, prazo: o.pares.prazo?.[0] ?? null }, kit: { separar: o.cadastro, preco: o.pares.preco?.[1] ?? null, prazo: o.pares.prazo?.[1] ?? null } }));
    const noAr = new Set(), futuras = [...new Set(base.filter(o => o.inicio).map(o => o.oferta))];
    function conferir(nome, travas) {
      const regras = [...new Map(travas.map(t => [t.campo + t.op, t])).values()]; if (!regras.length) return { pode: true, motivos: [] };
      const linhas = base.filter(o => o.oferta === nome).map(o => ({ cod: o.cod, pares: Object.fromEntries(Object.entries(DE).filter(([c, k]) => o.anuncio[c] != null && o.kit[k] != null).map(([c, k]) => [c, [o.anuncio[c], o.kit[k]]])) }));
      const f = Trava.barradas(regras, [{ linhas }])[0]?.falhas || [];
      return { pode: !f.length, motivos: f.map(x => `${nomes.get(x.cod) || x.cod}: ${Trava.nomeDe(x.campo)} ${x.a} no anúncio e ${x.c} no cadastro.`) };
    }
    return {
      ofertas: () => ({ rascunhos: futuras.map(n => ({ nome: n, inicio: base.find(o => o.oferta === n).inicio, publicada: noAr.has(n) })), kits: base.map(o => ({ oferta: o.oferta, cod: o.cod, ...o.kit })) }),
      publicar(nome, travas) {
        if (!futuras.includes(nome)) return { publicada: false, motivos: ['Esta oferta não está em rascunho na loja.'] };
        if (noAr.has(nome)) return { publicada: true, motivos: [] };
        const r = conferir(nome, travas); if (r.pode) noAr.add(nome); return { publicada: r.pode, motivos: r.motivos };
      },
      corrigir({ nome, cod, campo, valor }) {
        const o = base.find(x => x.oferta === nome && x.cod === cod), k = DE[campo]; if (!o || !k || !(Number.isFinite(valor) && valor >= 0)) throw new Error('correção inválida');
        o.kit[k] = valor; return {};
      },
    };
  }
  return { criar };
});
