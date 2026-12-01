import { db } from './database.js';
import { assertMonth } from './finance.js';

db.exec(`
  CREATE TABLE IF NOT EXISTS investments (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, institution TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('fixed','stock','fii')), source_key TEXT UNIQUE
  );
  CREATE TABLE IF NOT EXISTS investment_positions (
    investment_id INTEGER NOT NULL REFERENCES investments(id), month TEXT NOT NULL,
    value REAL NOT NULL CHECK(value >= 0), quantity REAL, note TEXT NOT NULL DEFAULT '',
    PRIMARY KEY(investment_id, month)
  );
  CREATE TABLE IF NOT EXISTS invoice_payments (
    card TEXT NOT NULL, month TEXT NOT NULL, amount REAL NOT NULL CHECK(amount >= 0),
    paid_at TEXT, PRIMARY KEY(card, month)
  );
  CREATE TABLE IF NOT EXISTS invoice_closures (
    card TEXT NOT NULL, month TEXT NOT NULL, closed_at TEXT NOT NULL,
    items_json TEXT NOT NULL, PRIMARY KEY(card, month)
  );
`);

export function assertPortfolioMonthOpen(month) {
  assertMonth(month);
  if (db.prepare("SELECT status FROM month_closures WHERE month = ?").get(month)?.status === 'closed') {
    throw new Error('Reabra o mês antes de alterar seus registros.');
  }
}

function validNumber(value) {
  if (value === '' || value == null || !Number.isFinite(Number(value)) || Number(value) < 0) throw new Error('Informe um valor válido, igual ou maior que zero.');
  return Number(value);
}

export function listInvestments(month) {
  assertMonth(month);
  return db.prepare(`SELECT i.*, p.month AS position_month, p.value, p.quantity, p.note
    FROM investments i JOIN investment_positions p ON p.investment_id = i.id
    WHERE p.month = (SELECT MAX(q.month) FROM investment_positions q WHERE q.investment_id = i.id AND q.month <= ?)
    ORDER BY i.type, i.name`).all(month);
}

export function saveInvestmentPosition(id, input) {
  assertPortfolioMonthOpen(input.month);
  if (!db.prepare('SELECT id FROM investments WHERE id = ?').get(Number(id))) throw new Error('Investimento não encontrado.');
  const value = Math.round(validNumber(input.value) * 100) / 100;
  const quantity = input.quantity === '' || input.quantity == null ? null : validNumber(input.quantity);
  db.prepare(`INSERT INTO investment_positions (investment_id, month, value, quantity, note) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(investment_id, month) DO UPDATE SET value=excluded.value, quantity=excluded.quantity, note=excluded.note`)
    .run(Number(id), input.month, value, quantity, String(input.note || '').trim());
  return listInvestments(input.month).find(item => item.id === Number(id));
}

export function createInvestment(input) {
  assertPortfolioMonthOpen(input.month);
  const name = String(input.name || '').trim();
  const institution = String(input.institution || '').trim();
  if (!name || !institution || !['fixed', 'stock', 'fii'].includes(input.type)) throw new Error('Informe nome, instituição e tipo do investimento.');
  db.exec('BEGIN');
  try {
    const result = db.prepare('INSERT INTO investments (name, institution, type, source_key) VALUES (?, ?, ?, ?)')
      .run(name, institution, input.type, input.sourceKey || null);
    const position = saveInvestmentPosition(Number(result.lastInsertRowid), input);
    db.exec('COMMIT');
    return position;
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
