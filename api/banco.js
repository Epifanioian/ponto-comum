// Banco de dados em um arquivo só (SQLite, que já vem no Node). Guarda casos, travas e o histórico de quem fez o quê.
const emite = process.emitWarning; process.emitWarning = (a, ...r) => /SQLite/.test(a?.message || a) ? undefined : emite.call(process, a, ...r); // o SQLite do Node ainda avisa que é novo
let Banco = null; try { Banco = require('node:sqlite').DatabaseSync; } catch (e) { /* Node antigo: a página segue salvando no navegador */ }
process.emitWarning = emite;

class Recusa extends Error { constructor(st, msg, extra) { super(msg); this.st = st; this.extra = extra; } }
const ESTADOS = ['a fazer', 'fazendo', 'feito'], txt = (v, n) => String(v ?? '').trim().slice(0, n);

// O histórico é escrito pelo servidor, comparando o antes e o depois. A tela não escolhe o que fica registrado.
function mudancas(a, d) {
  if (!a) return [`abriu o caso "${d.nome}"`];
  const L = [];
  for (const t of d.tarefas || []) { const v = (a.tarefas || []).find(x => x.id === t.id); if (!v) continue; if (v.est !== t.est) L.push(`moveu "${t.texto}" para ${ESTADOS[t.est]}`); if (v.quem !== t.quem) L.push(t.quem ? `passou "${t.texto}" para ${t.quem}` : `tirou o responsável de "${t.texto}"`); }
  if (!!a.ok !== !!d.ok) L.push(`${d.ok ? 'resolveu' : 'reabriu'} o caso "${d.nome}"`);
  return L.length ? L : [`atualizou o caso "${d.nome}"`];
}
function valida(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) throw new Recusa(400, 'caso inválido');
  for (const k of ['lote', 'regra', 'nome']) if (typeof c[k] !== 'string' || !c[k] || c[k].length > 400) throw new Recusa(400, `caso sem ${k}`);
  if (c.tarefas !== undefined && !(Array.isArray(c.tarefas) && c.tarefas.length <= 30 && c.tarefas.every(t => t && typeof t.id === 'string' && typeof t.texto === 'string' && [0, 1, 2].includes(t.est)))) throw new Recusa(400, 'tarefas inválidas');
  if (c.ok && (c.tarefas || []).some(t => t.est !== 2)) throw new Recusa(422, 'o caso só fecha com todas as tarefas feitas');
}

function abrir(arquivo) {
  if (!Banco) return null;
  const db = new Banco(arquivo);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS casos (id TEXT PRIMARY KEY, lote TEXT NOT NULL, versao INTEGER NOT NULL, dados TEXT NOT NULL, apagado_em TEXT);
    CREATE TABLE IF NOT EXISTS travas (id INTEGER PRIMARY KEY AUTOINCREMENT, lote TEXT NOT NULL, campo TEXT NOT NULL, op TEXT NOT NULL, trecho TEXT NOT NULL, de TEXT NOT NULL, em TEXT NOT NULL, quem TEXT NOT NULL, desligada_em TEXT);
    CREATE UNIQUE INDEX IF NOT EXISTS trava_unica ON travas (lote, campo, op) WHERE desligada_em IS NULL;
    CREATE TABLE IF NOT EXISTS historico (id INTEGER PRIMARY KEY AUTOINCREMENT, quando TEXT NOT NULL, quem TEXT NOT NULL, acao TEXT NOT NULL);`);
  const q = s => db.prepare(s), agora = () => new Date().toISOString();
  const S = { caso: q('SELECT * FROM casos WHERE id = ?'), casos: q('SELECT * FROM casos WHERE apagado_em IS NULL ORDER BY rowid'), novo: q('INSERT INTO casos (id, lote, versao, dados) VALUES (?, ?, 1, ?)'), muda: q('UPDATE casos SET versao = versao + 1, dados = ? WHERE id = ?'), apaga: q('UPDATE casos SET versao = versao + 1, apagado_em = ? WHERE id = ?'),
    travas: q('SELECT id, lote, campo, op, trecho, de, em, quem FROM travas WHERE desligada_em IS NULL ORDER BY id'), igual: q('SELECT id FROM travas WHERE lote = ? AND campo = ? AND op = ? AND desligada_em IS NULL'), liga: q('INSERT INTO travas (lote, campo, op, trecho, de, em, quem) VALUES (?, ?, ?, ?, ?, ?, ?)'), desliga: q('UPDATE travas SET desligada_em = ? WHERE id = ? AND desligada_em IS NULL'),
    anota: q('INSERT INTO historico (quando, quem, acao) VALUES (?, ?, ?)'), hist: q('SELECT * FROM historico ORDER BY id DESC LIMIT ?'), rev: q('SELECT COALESCE(MAX(id), 0) n FROM historico') };
  const nome = quem => txt(quem, 40) || 'Sem nome', anotar = (quem, acao) => { S.anota.run(agora(), nome(quem), txt(acao, 600)); };
  // Tudo ou nada: a mudança e o registro dela entram juntos.
  const junto = f => { db.exec('BEGIN IMMEDIATE'); try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const sai = l => ({ id: l.id, v: l.versao, dados: JSON.parse(l.dados) });
  return {
    rev: () => S.rev.get().n,
    estado: () => ({ rev: S.rev.get().n, casos: S.casos.all().map(sai), travas: S.travas.all(), historico: S.hist.all(40) }),
    travas: () => S.travas.all(),
    // v é a versão que a pessoa estava vendo. Se outra pessoa mudou antes, ninguém sobrescreve: devolve a versão atual.
    salvarCaso: (id, v, dados, quem) => junto(() => {
      valida(dados); const l = S.caso.get(id);
      if (l && (l.apagado_em || l.versao !== v)) throw new Recusa(409, 'outra pessoa mudou este caso antes', { atual: l.apagado_em ? null : sai(l) });
      if (!l && v) throw new Recusa(409, 'este caso não existe mais', { atual: null });
      const j = JSON.stringify(dados); if (l) S.muda.run(j, id); else S.novo.run(id, dados.lote, j);
      for (const m of mudancas(l && JSON.parse(l.dados), dados)) anotar(quem, m);
      return { v: l ? l.versao + 1 : 1 };
    }),
    apagarCaso: (id, v, quem) => junto(() => { const l = S.caso.get(id); if (!l || l.apagado_em) return {}; if (l.versao !== v) throw new Recusa(409, 'outra pessoa mudou este caso antes', { atual: sai(l) }); S.apaga.run(agora(), id); anotar(quem, `substituiu o caso "${JSON.parse(l.dados).nome}" por um novo`); return {}; }),
    ligarTrava: (t, quem, frase) => junto(() => { const ja = S.igual.get(t.lote, t.campo, t.op); if (ja) return { id: ja.id }; const r = S.liga.run(t.lote, t.campo, t.op, txt(t.trecho, 300), txt(t.de, 200), txt(t.em, 10), nome(quem)); anotar(quem, `ligou a trava: ${frase}`); return { id: Number(r.lastInsertRowid) }; }),
    desligarTrava: (id, quem, frase) => junto(() => { if (S.desliga.run(agora(), id).changes) anotar(quem, `desligou a trava: ${frase}`); return {}; }),
    anotar, fechar: () => db.close(),
  };
}
module.exports = { abrir, Recusa, disponivel: !!Banco };
