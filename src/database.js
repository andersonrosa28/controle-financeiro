import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { categories } from "./seed-data.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const projectDir = path.resolve(currentDir, "..");
export const databasePath = process.env.FINANCE_DB_PATH || path.join(projectDir, "data", "finance.db");

fs.mkdirSync(path.dirname(databasePath), { recursive: true });
export const db = new DatabaseSync(databasePath);
db.exec("PRAGMA foreign_keys = ON");
db.exec("PRAGMA journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    color TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS month_settings (
    month TEXT PRIMARY KEY,
    salary REAL NOT NULL DEFAULT 0,
    net_salary REAL,
    savings_target REAL NOT NULL DEFAULT 0,
    card_limit REAL NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    description TEXT NOT NULL,
    category_id INTEGER NOT NULL REFERENCES categories(id),
    kind TEXT NOT NULL CHECK(kind IN ('fixed', 'installment', 'one_time')),
    amount REAL NOT NULL CHECK(amount >= 0),
    payment_method TEXT NOT NULL DEFAULT 'Conta',
    start_month TEXT NOT NULL,
    end_month TEXT,
    installment_count INTEGER,
    active INTEGER NOT NULL DEFAULT 1,
    reimbursable INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'Lançamento manual',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS expense_payment_methods (
    expense_id INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
    start_month TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    PRIMARY KEY (expense_id, start_month)
  );

  CREATE TABLE IF NOT EXISTS expense_occurrences (
    expense_id INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
    month TEXT NOT NULL,
    actual_amount REAL,
    status TEXT NOT NULL DEFAULT 'planned' CHECK(status IN ('planned', 'paid')),
    paid_at TEXT,
    PRIMARY KEY (expense_id, month)
  );

  CREATE TABLE IF NOT EXISTS incomes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    description TEXT NOT NULL,
    amount REAL NOT NULL CHECK(amount >= 0),
    date TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'other' CHECK(kind IN ('freelance', 'reimbursement', 'bonus', 'other')),
    status TEXT NOT NULL DEFAULT 'received' CHECK(status IN ('planned', 'received')),
    destination_account_id INTEGER REFERENCES savings_accounts(id),
    source TEXT NOT NULL DEFAULT 'Lançamento manual',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS savings_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    institution TEXT NOT NULL DEFAULT '',
    opening_balance REAL NOT NULL DEFAULT 0,
    color TEXT NOT NULL DEFAULT '#92D36E',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS savings_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER NOT NULL REFERENCES savings_accounts(id),
    date TEXT NOT NULL,
    amount REAL NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('deposit', 'withdrawal', 'adjustment', 'loan_out', 'loan_repayment', 'month_surplus', 'freelance', 'reimbursement')),
    description TEXT NOT NULL,
    income_id INTEGER REFERENCES incomes(id),
    receivable_payment_id INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS people (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS receivables (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    person_id INTEGER NOT NULL REFERENCES people(id),
    description TEXT NOT NULL,
    total_amount REAL NOT NULL,
    linked_expense_id INTEGER REFERENCES expenses(id),
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'paid')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS receivable_installments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    receivable_id INTEGER NOT NULL REFERENCES receivables(id) ON DELETE CASCADE,
    due_month TEXT NOT NULL,
    amount REAL NOT NULL,
    paid_amount REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'partial', 'paid'))
  );

  CREATE TABLE IF NOT EXISTS receivable_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    installment_id INTEGER NOT NULL REFERENCES receivable_installments(id),
    date TEXT NOT NULL,
    amount REAL NOT NULL,
    income_id INTEGER REFERENCES incomes(id),
    destination_account_id INTEGER REFERENCES savings_accounts(id),
    add_to_movements INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS financial_goals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    target_amount REAL NOT NULL,
    monthly_contribution REAL NOT NULL,
    monthly_rate REAL NOT NULL,
    active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS goal_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    goal_id INTEGER NOT NULL REFERENCES financial_goals(id) ON DELETE CASCADE,
    month TEXT NOT NULL,
    amount REAL NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'planned' CHECK(status IN ('planned', 'received'))
  );

  CREATE TABLE IF NOT EXISTS month_closures (
    month TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'closed' CHECK(status IN ('closed', 'reopened')),
    closed_at TEXT NOT NULL,
    reopened_at TEXT,
    next_month TEXT NOT NULL,
    summary_json TEXT NOT NULL,
    snapshot_json TEXT NOT NULL,
    carried_json TEXT NOT NULL DEFAULT '{}'
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

function ensureColumn(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((item) => item.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn("month_settings", "net_salary", "REAL");
ensureColumn("goal_events", "planned_total", "REAL");
ensureColumn("goal_events", "calculation_notes", "TEXT NOT NULL DEFAULT ''");
ensureColumn("people", "hidden", "INTEGER NOT NULL DEFAULT 0 CHECK(hidden IN (0, 1))");
ensureColumn("receivable_payments", "destination_account_id", "INTEGER");
ensureColumn("receivable_payments", "add_to_movements", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("savings_movements", "receivable_payment_id", "INTEGER");

// A instalação pública é independente: não executa migrações de dados pessoais.
function seed() {
  if (db.prepare("SELECT value FROM app_settings WHERE key = 'seed_version'").get()) return;
  db.exec('BEGIN');
  try {
    const insert = db.prepare('INSERT OR IGNORE INTO categories (name, color) VALUES (?, ?)');
    for (const [name, color] of categories) insert.run(name, color);
    db.prepare(`INSERT INTO financial_goals (name, target_amount, monthly_contribution, monthly_rate)
      VALUES ('Minha meta financeira', 1000000, 0, 0)`).run();
    db.prepare("INSERT INTO app_settings (key, value) VALUES ('seed_version', 'public-1')").run();
    db.prepare("INSERT INTO app_settings (key, value) VALUES ('default_payment_method', 'Conta')").run();
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
seed();
