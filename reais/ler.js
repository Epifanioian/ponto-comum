// Lê a base pública de pedidos reais e junta o que interessa de cada pedido. Os arquivos não vêm no projeto: veja reais/LEIA.md.
const fs = require('fs'), path = require('path');
function csv(txt) { // aspas, vírgula e quebra de linha dentro do campo
  const L = []; let c = '', l = [], q = false; if (txt.charCodeAt(0) === 0xfeff) txt = txt.slice(1);
  for (let i = 0; i < txt.length; i++) { const x = txt[i]; if (q) { if (x === '"') { if (txt[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; } else if (x === '"') q = true; else if (x === ',') { l.push(c); c = ''; } else if (x === '\n') { l.push(c); L.push(l); l = []; c = ''; } else if (x !== '\r') c += x; }
  if (c || l.length) { l.push(c); L.push(l); } const k = L.shift(); return L.filter(x => x.length === k.length).map(x => Object.fromEntries(k.map((n, i) => [n, x[i]])));
}
const dia = s => s ? s.slice(0, 10) : null;
function carregar(pasta) {
  const le = n => csv(fs.readFileSync(path.join(pasta, `olist_${n}_dataset.csv`), 'utf8')), uf = new Map(le('customers').map(c => [c.customer_id, c.customer_state])), cat = new Map(le('products').map(p => [p.product_id, p.product_category_name.replace(/_/g, ' ')])), origem = new Map(le('sellers').map(s => [s.seller_id, s.seller_state])), itens = new Map(), P = new Map();
  for (const i of le('order_items')) { if (!itens.has(i.order_id)) itens.set(i.order_id, []); itens.get(i.order_id).push(i); }
  for (const o of le('orders')) { const it = itens.get(o.order_id) || []; P.set(o.order_id, { pedido: o.order_id, compra: dia(o.order_purchase_timestamp), envio: dia(o.order_delivered_carrier_date), entrega: dia(o.order_delivered_customer_date), prazo: dia(o.order_estimated_delivery_date), status: o.order_status, uf: uf.get(o.customer_id), produtos: [...new Set(it.map(i => i.product_id))], categoria: cat.get(it[0]?.product_id) || '', vendedor: it[0]?.seller_id || '', origem: origem.get(it[0]?.seller_id) || '', qtd: it.length, falas: [] }); }
  for (const r of le('order_reviews')) { const p = P.get(r.order_id); if (p) p.falas.push({ nota: Number(r.review_score), texto: [r.review_comment_title, r.review_comment_message].filter(Boolean).join('. ').replace(/\s+/g, ' ').trim(), em: dia(r.review_answer_timestamp), pedida: dia(r.review_creation_date) }); }
  return [...P.values()];
}
module.exports = { csv, carregar };
