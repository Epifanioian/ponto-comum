// Onde a nota se perde: agrupa as notas erradas pela etapa em que o erro nasce e separa o que tem causa em comum.
// Só código comum, sem IA. As divergências já vêm prontas de concilia.js.
(function (raiz, fabrica) {
  if (typeof module === 'object') module.exports = fabrica(require('./motor.js'));
  else raiz.Origem = fabrica(raiz.Motor);
})(this, function (M) {
  const R = v => 'R$ ' + M.fmt(v), un = n => n + (n === 1 ? ' unidade' : ' unidades');
  const ETAPAS = [
    { id: 'cadastro', nome: 'Cadastro', diz: 'O produto entra no sistema', regras: ['cadastro', 'virada', 'erro_fiscal'] },
    { id: 'emissao', nome: 'Emissão', diz: 'O pedido vira nota', regras: ['nota_difere', 'sem_nota', 'nota_duplicada', 'nota_sem_pedido'] },
    { id: 'cancelamento', nome: 'Cancelamento', diz: 'A venda deixa de valer', regras: ['cancelado_com_nota'] },
    { id: 'devolucao', nome: 'Devolução', diz: 'O produto volta', regras: ['devolucao_sem_nota', 'devolucao_difere', 'nota_devolucao_sem_produto'] },
  ];
  // O que mudar no processo para o mesmo erro não nascer de novo, e quem costuma cuidar disso.
  const CURA = {
    cadastro: ['Corrigir o código do produto no cadastro', 'Cadastro'], virada: ['Atualizar a tabela de alíquotas do emissor', 'Fiscal'], erro_fiscal: ['Rever a regra fiscal no emissor', 'Fiscal'],
    nota_difere: ['Rever como a quantidade do pedido chega à nota', 'Sistemas'], sem_nota: ['Liberar o envio só com a nota emitida', 'Expedição'], nota_duplicada: ['Barrar uma segunda nota para o mesmo pedido', 'Sistemas'], nota_sem_pedido: ['Gravar o número do pedido em toda nota', 'Sistemas'],
    cancelado_com_nota: ['Avisar o fiscal quando um pedido é cancelado', 'Atendimento'],
    devolucao_sem_nota: ['Emitir a nota assim que o produto voltar', 'Fiscal'], devolucao_difere: ['Contar o que voltou antes de emitir a nota', 'Recebimento'], nota_devolucao_sem_produto: ['Registrar o recebimento antes da nota', 'Recebimento'],
  };

  function resumo(grupos) {
    const f = grupos.filter(g => g.tipo === 'regularizar'), comum = g => g.padroes.length > 0, n = l => l.reduce((s, g) => s + g.casos.length, 0);
    const causas = f.filter(comum).sort((a, b) => b.casos.length - a.casos.length || b.total - a.total)
      .map(g => ({ regra: g.regra, nome: g.nome, casos: g.casos.length, total: g.total, traco: g.padroes.map(p => p.valor), cura: CURA[g.regra][0], setor: CURA[g.regra][1] }));
    return { etapas: ETAPAS.map(e => ({ ...e, grupos: e.regras.map(r => f.find(g => g.regra === r)).filter(Boolean).map(g => ({ regra: g.regra, nome: g.nome, comum: comum(g), pedidos: g.casos.map(c => c.pedido) })) })),
      causas, casos: n(f), comCausa: n(f.filter(comum)), total: M.r2(f.reduce((s, g) => s + g.total, 0)) };
  }

  // Dois lados do mesmo fato, linha a linha. Cada linha: [o que, lado esquerdo, lado direito, não combina].
  function comparar(d, { pedido: p, notas = [] }) {
    const v = notas.filter(n => M.papel(n) === 'venda'), n = v[0], q = (l, c) => l.filter(i => i.cod === c).reduce((s, i) => s + i.qtd, 0);
    const lin = (a, x, y, dif = x !== y) => [a, x, y, dif];
    switch (d.regra) {
      case 'nota_difere': { if (!p || !n) return null; const nomes = new Map([...p.itens, ...v.flatMap(x => x.itens)].map(i => [i.cod, i.nome])), soma = M.r2(v.reduce((s, x) => s + x.vNF, 0)), its = v.flatMap(x => x.itens);
        return { esq: 'O pedido diz', dir: 'A nota diz', linhas: [...[...nomes].map(([c, nm]) => lin(nm, un(q(p.itens, c)), un(q(its, c)))), lin('Total', R(p.total), R(soma), !M.igual(p.total, soma))] }; }
      case 'cadastro': return { esq: 'As outras notas dizem', dir: 'Esta nota diz', linhas: d.campos.map(c => lin(c.campo, String(c.comum), String(c.achado), true)) };
      case 'devolucao_sem_nota': return n ? { esq: 'O estoque diz', dir: 'O fiscal diz', linhas: [lin('Produto', 'Voltou para a loja', 'Continua vendido', true), lin('Nota de devolução', 'Esperada', 'Nenhuma', true)] } : null;
      case 'devolucao_difere': return { esq: 'O estoque diz', dir: 'A nota de devolução diz', linhas: d.dev.linhas.map(l => lin(l.nome, l.voltou === null ? 'Sem registro' : `Voltou ${un(l.voltou)}`, `Devolve ${un(l.nota)}`, l.voltou === null || l.voltou !== l.nota || !!(l.cfopNota && l.cfopNota !== l.cfopEsp))) };
      case 'nota_devolucao_sem_produto': return { esq: 'O estoque diz', dir: 'O fiscal diz', linhas: [lin('Produto', 'Sem recebimento', 'Voltou para a loja', true), lin('Nota de devolução', 'Não esperada', d.retorno ? `Nota ${d.retorno.numero}` : 'Emitida', true)] };
      case 'cancelado_com_nota': return p && n ? { esq: 'O pedido diz', dir: 'A nota diz', linhas: [lin('Situação', 'Cancelado', 'Venda ativa', true), lin('Valor', R(0), R(n.vNF), true)] } : null;
      case 'sem_nota': return p ? { esq: 'O pedido diz', dir: 'O fiscal diz', linhas: [lin('Situação', p.status.replace(/^./, c => c.toUpperCase()), 'Sem registro', true), lin('Valor', R(p.total), 'Nenhuma nota', true)] } : null;
      case 'nota_duplicada': return p ? { esq: 'O pedido diz', dir: 'As notas dizem', linhas: [lin('Vendas', '1', String(v.length), true), lin('Números', p.pedido, v.map(x => x.numero).join(' e '), false), lin('Valor', R(p.total), R(M.r2(v.reduce((s, x) => s + x.vNF, 0))), true)] } : null;
      case 'virada': return { esq: 'A tabela de 2027 diz', dir: 'A nota diz', linhas: d.erros.filter(e => /ibs\.p/.test(e.campo)).slice(0, 3).map(e => lin({ pUF: 'IBS estadual', pMun: 'IBS municipal', pCBS: 'CBS' }[e.campo.split('.').at(-1)], M.fmt(e.esperado) + '%', M.fmt(e.achado) + '%', true)) };
      default: return null;
    }
  }
  return { ETAPAS, CURA, resumo, comparar };
});
