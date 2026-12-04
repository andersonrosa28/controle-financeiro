import { db } from './database.js';
import { assertMonth } from './finance.js';
import { assertPortfolioMonthOpen } from './portfolio.js';
import { summarizeYield } from './yield-model.js';

db.exec(`
 CREATE TABLE IF NOT EXISTS yield_rules (
   kind TEXT NOT NULL CHECK(kind IN ('account','investment')), asset_id INTEGER NOT NULL,
   month TEXT NOT NULL, cdi_percent REAL NOT NULL, cap_amount REAL,
   overflow_percent REAL NOT NULL, maturity_month TEXT, after_percent REAL NOT NULL,
   PRIMARY KEY(kind, asset_id, month)
 );
 CREATE TABLE IF NOT EXISTS yield_assumptions (
   month TEXT PRIMARY KEY, annual_rate REAL NOT NULL, rate_date TEXT NOT NULL,
   new_money_percent REAL NOT NULL DEFAULT 100
 );
`);
const columns = db.prepare('PRAGMA table_info(financial_goals)').all();
if (!columns.some(c => c.name === 'rate_mode')) db.exec("ALTER TABLE financial_goals ADD COLUMN rate_mode TEXT NOT NULL DEFAULT 'manual'");

function numeric(value, label, max = 1000) {
  const n = Number(value);
  if (value === '' || value == null || !Number.isFinite(n) || n < 0 || n > max) throw new Error(`${label} inválido.`);
  return n;
}
export function yieldConfig(month) {
  assertMonth(month);
  return db.prepare('SELECT * FROM yield_assumptions WHERE month <= ? ORDER BY month DESC LIMIT 1').get(month)
    || { annual_rate: null, rate_date: '', new_money_percent: 100 };
}
export function saveYieldConfig(input) {
  assertPortfolioMonthOpen(input.month);
  const annual = numeric(input.annualRatePercent, 'CDI anual', 100) / 100;
  const newMoney = numeric(input.newMoneyPercent, 'Taxa dos novos aportes');
  const date = String(input.rateDate || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date + 'T12:00:00Z').toISOString().slice(0,10) !== date) throw new Error('Data de referência inválida.');
  db.prepare(`INSERT INTO yield_assumptions VALUES (?, ?, ?, ?) ON CONFLICT(month) DO UPDATE SET
    annual_rate=excluded.annual_rate, rate_date=excluded.rate_date, new_money_percent=excluded.new_money_percent`)
    .run(input.month, annual, date, newMoney);
  return yieldConfig(input.month);
}
export function saveYieldRule(input) {
  assertPortfolioMonthOpen(input.month);
  const kind = input.kind;
  if (!['account', 'investment'].includes(kind)) throw new Error('Tipo de patrimônio inválido.');
  const table = kind === 'account' ? 'savings_accounts' : 'investments';
  const asset = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(Number(input.assetId));
  if (!asset || (kind === 'investment' && asset.type !== 'fixed')) throw new Error('Configure CDI apenas em caixinhas e renda fixa.');
  const cap = input.capAmount === '' || input.capAmount == null ? null : numeric(input.capAmount, 'Limite', Number.MAX_SAFE_INTEGER);
  const maturity = input.maturityMonth || null;
  if (maturity) assertMonth(maturity);
  const values = [numeric(input.cdiPercent, 'Percentual do CDI'), cap, numeric(input.overflowPercent, 'Taxa do excedente'), maturity, numeric(input.afterPercent, 'Taxa após vencimento')];
  db.prepare(`INSERT INTO yield_rules VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(kind, asset_id, month) DO UPDATE SET
    cdi_percent=excluded.cdi_percent, cap_amount=excluded.cap_amount, overflow_percent=excluded.overflow_percent,
    maturity_month=excluded.maturity_month, after_percent=excluded.after_percent`).run(kind, Number(input.assetId), input.month, ...values);
  return { saved: true };
}
export function yieldOverview(accounts, investments, month) {
  const rules = db.prepare(`SELECT r.* FROM yield_rules r WHERE month = (SELECT MAX(q.month) FROM yield_rules q
    WHERE q.kind=r.kind AND q.asset_id=r.asset_id AND q.month <= ?)`).all(month);
  const holdings = [...accounts.map(a => ({ kind: 'account', id: a.id, name: a.name, balance: Number(a.balance) })),
    ...investments.map(i => ({ kind: 'investment', id: i.id, name: i.name, balance: Number(i.value) }))]
    .map(item => ({ ...item, rule: rules.find(r => r.kind === item.kind && r.asset_id === item.id) || null }));
  return summarizeYield(holdings, yieldConfig(month), month);
}
