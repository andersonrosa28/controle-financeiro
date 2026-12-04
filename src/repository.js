import { yieldOverview } from './yields.js';
import { portfolioInterest } from './yield-model.js';
import fs from "node:fs";
import path from "node:path";
import { db, databasePath } from "./database.js";
import { listInvestments, assertPortfolioMonthOpen } from './portfolio.js';
import { normalizeMovementFilters } from '../public/movement-filters.js';
import { randomUUID } from 'node:crypto';
import {
  addMonths,
  assertMonth,
  calculateMonthlyBudget,
  expenseAppliesToMonth,
  expenseForMonth,
  groupByCategory,
  projectGoal,
} from "./finance.js";

function number(value, field, { min = 0, allowNegative = false } = {}) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || (!allowNegative && parsed < min)) {
    throw new Error(`${field} inválido.`);
  }
  return parsed;
}

function required(value, field) {
  const text = String(value ?? "").trim();
  if (!text) throw new Error(`${field} é obrigatório.`);
  return text;
}

function checked(value) {
  return value === true || value === 1 || value === "1" || value === "true" || value === "on";
}

function categoryName(categoryId) {
  const row = db.prepare("SELECT name FROM categories WHERE id = ?").get(categoryId);
  if (!row) throw new Error("Categoria não encontrada.");
  return row.name;
}

function monthFromDate(date) {
  const value = required(date, "Data");
  const month = value.slice(0, 7);
  assertMonth(month);
  return month;
}

function isPayrollDeduction(expense) {
  return String(expense.payment_method || "").trim().toLocaleLowerCase("pt-BR") === "folha";
}

function budgetExpenseTotal(expenses) {
  return expenses
    .filter((expense) => !isPayrollDeduction(expense))
    .reduce((sum, expense) => sum + Number(expense.amount), 0);
}

function closureRow(month) {
  assertMonth(month);
  return db.prepare("SELECT * FROM month_closures WHERE month = ?").get(month);
}

export function isMonthClosed(month) {
  return closureRow(month)?.status === "closed";
}

function assertMonthOpen(month, action = "alterar dados") {
  if (isMonthClosed(month)) {
    throw new Error(`O mês ${month} está fechado. Reabra o mês antes de ${action}.`);
  }
}

function parseJson(value, fallback = {}) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function closedDashboardSnapshot(month) {
  const row = closureRow(month);
  if (!row || row.status !== "closed") return null;
  return parseJson(row.snapshot_json, null);
}

export function getAppConfig() {
  const rows = db.prepare("SELECT key, value FROM app_settings").all();
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

export function listMovementPresets() {
  return db.prepare("SELECT value FROM app_settings WHERE key LIKE 'movement_preset:%' ORDER BY key").all()
    .map(row => parseJson(row.value, null)).filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export function createMovementPreset(input) {
  const name = required(input.name, 'Nome do filtro');
  if (name.length > 60) throw new Error('Use até 60 caracteres no nome.');
  if (listMovementPresets().some(preset => preset.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) throw new Error('Já existe um filtro com esse nome. Escolha outro nome.');
  const preset = { id: randomUUID(), name, filters: normalizeMovementFilters(input.filters) };
  db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?)').run(`movement_preset:${preset.id}`, JSON.stringify(preset));
  return preset;
}

export function deleteMovementPreset(id) {
  db.prepare('DELETE FROM app_settings WHERE key = ?').run(`movement_preset:${id}`);
  return { ok: true };
}

export function updateAppConfig(input) {
  const defaultPaymentMethod = required(input.defaultPaymentMethod, "Forma de pagamento padrão");
  if (defaultPaymentMethod.length > 60) throw new Error("Forma de pagamento padrão inválida.");
  db.prepare(`
    INSERT INTO app_settings (key, value)
    VALUES ('default_payment_method', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(defaultPaymentMethod);
  return getAppConfig();
}

export function listCategories() {
  return db.prepare("SELECT id, name, color FROM categories ORDER BY name").all();
}

export function getMonthSettings(month) {
  assertMonth(month);
  let settings = db.prepare("SELECT * FROM month_settings WHERE month = ?").get(month);
  if (settings) return settings;

  const previous = db.prepare(`
    SELECT salary, net_salary, savings_target, card_limit
    FROM month_settings
    WHERE month < ?
    ORDER BY month DESC
    LIMIT 1
  `).get(month) || { salary: 0, net_salary: 0, savings_target: 0, card_limit: 0 };

  db.prepare(`
    INSERT INTO month_settings (month, salary, net_salary, savings_target, card_limit)
    VALUES (?, ?, ?, ?, ?)
  `).run(month, previous.salary, previous.net_salary, previous.savings_target, previous.card_limit);
  settings = db.prepare("SELECT * FROM month_settings WHERE month = ?").get(month);
  return settings;
}

export function updateMonthSettings(month, input) {
  assertMonth(month);
  assertMonthOpen(month, "alterar suas configurações");
  const current = getMonthSettings(month);
  const next = {
    salary: input.salary === undefined ? current.salary : number(input.salary, "Salário"),
    net_salary: input.netSalary === undefined ? current.net_salary : number(input.netSalary, "Salário líquido"),
    savings_target: input.savingsTarget === undefined ? current.savings_target : number(input.savingsTarget, "Meta de economia"),
    card_limit: input.cardLimit === undefined ? current.card_limit : number(input.cardLimit, "Limite do cartão"),
    notes: input.notes === undefined ? current.notes : String(input.notes),
  };
  if (next.net_salary > next.salary) throw new Error("O salário líquido não pode ser maior que o salário bruto.");
  db.prepare(`
    UPDATE month_settings
    SET salary = ?, net_salary = ?, savings_target = ?, card_limit = ?, notes = ?
    WHERE month = ?
  `).run(next.salary, next.net_salary, next.savings_target, next.card_limit, next.notes, month);
  return getMonthSettings(month);
}

function rawExpenses() {
  return db.prepare(`
    SELECT
      e.*,
      c.name AS category,
      c.color AS category_color
    FROM expenses e
    JOIN categories c ON c.id = e.category_id
    WHERE e.active = 1
    ORDER BY e.created_at DESC, e.id DESC
  `).all();
}

export function listExpenseTemplates({ includeInactive = false } = {}) {
  return db.prepare(`
    SELECT e.*, c.name AS category, c.color AS category_color
    FROM expenses e
    JOIN categories c ON c.id = e.category_id
    ${includeInactive ? "" : "WHERE e.active = 1"}
    ORDER BY e.kind, e.description
  `).all();
}

function listLiveExpensesForMonth(month) {
  assertMonth(month);
  const paymentMethods = new Map(db.prepare(`
    SELECT expense_id, payment_method FROM expense_payment_methods
    WHERE start_month <= ? ORDER BY start_month
  `).all(month).map(row => [row.expense_id, row.payment_method]));
  const occurrences = new Map(
    db.prepare("SELECT * FROM expense_occurrences WHERE month = ?").all(month)
      .map((row) => [row.expense_id, row]),
  );
  const linkedPeople = new Map();
  for (const row of db.prepare(`
    SELECT r.linked_expense_id AS expense_id, p.name AS person_name
    FROM receivables r
    JOIN people p ON p.id = r.person_id
    WHERE r.linked_expense_id IS NOT NULL
    ORDER BY p.name
  `).all()) {
    if (!linkedPeople.has(row.expense_id)) linkedPeople.set(row.expense_id, []);
    const names = linkedPeople.get(row.expense_id);
    if (!names.includes(row.person_name)) names.push(row.person_name);
  }
  return rawExpenses()
    .filter((expense) => expenseAppliesToMonth(expense, month))
    .map((expense) => ({
      ...expenseForMonth(expense, occurrences.get(expense.id), month),
      payment_method: paymentMethods.get(expense.id) ?? expense.payment_method,
      linked_people: linkedPeople.get(expense.id) || [],
    }))
    .sort((left, right) => right.amount - left.amount);
}

export function listExpensesForMonth(month) {
  return closedDashboardSnapshot(month)?.expenses || listLiveExpensesForMonth(month);
}

function invoiceItems(card, month) {
  return listLiveExpensesForMonth(month).filter(item => item.payment_method === card)
    .map(item => ({ id: item.id, amount: cents(item.amount), status: item.status }))
    .sort((a, b) => a.id - b.id);
}

function assertClosedInvoicesUnchanged() {
  for (const invoice of db.prepare('SELECT * FROM invoice_closures').all()) {
    if (JSON.stringify(invoiceItems(invoice.card, invoice.month)) !== invoice.items_json) {
      throw new Error(`A fatura ${invoice.card} de ${invoice.month} está fechada. Reabra a fatura no Controle de pagamentos ou escolha outro mês/cartão.`);
    }
  }
}

let invoiceSavepoint = 0;
function protectInvoices(operation) {
  const savepoint = `invoice_guard_${++invoiceSavepoint}`;
  db.exec(`SAVEPOINT ${savepoint}`);
  try {
    const result = operation();
    assertClosedInvoicesUnchanged();
    db.exec(`RELEASE ${savepoint}`);
    return result;
  } catch (error) {
    db.exec(`ROLLBACK TO ${savepoint}`);
    db.exec(`RELEASE ${savepoint}`);
    throw error;
  }
}

export function createExpense(input) {
  return protectInvoices(() => createExpenseUnchecked(input));
}

function createExpenseUnchecked(input) {
  const kind = required(input.kind, "Tipo do gasto");
  if (!['fixed', 'installment', 'one_time'].includes(kind)) throw new Error("Tipo de gasto inválido.");
  const startMonth = assertMonth(required(input.startMonth, "Mês inicial"));
  assertMonthOpen(startMonth, "adicionar um gasto");
  const categoryId = Number(input.categoryId);
  categoryName(categoryId);
  const installmentCount = kind === "installment"
    ? Math.max(1, Math.trunc(number(input.installmentCount, "Número de parcelas", { min: 1 })))
    : null;
  const endMonth = input.endMonth ? assertMonth(input.endMonth) : null;

  const result = db.prepare(`
    INSERT INTO expenses (
      description, category_id, kind, amount, payment_method, start_month,
      end_month, installment_count, reimbursable, notes, source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Lançamento manual')
  `).run(
    required(input.description, "Descrição"),
    categoryId,
    kind,
    number(input.amount, "Valor"),
    required(input.paymentMethod || "Conta", "Forma de pagamento"),
    startMonth,
    endMonth,
    installmentCount,
    input.reimbursable ? 1 : 0,
    String(input.notes || ""),
  );
  const id = Number(result.lastInsertRowid);
  if (input.status === "paid") setExpenseStatus(id, startMonth, "paid", input.paidAt);
  return db.prepare(`
    SELECT e.*, c.name AS category, c.color AS category_color
    FROM expenses e JOIN categories c ON c.id = e.category_id WHERE e.id = ?
  `).get(id);
}

export function updateExpense(id, input) {
  return protectInvoices(() => updateExpenseUnchecked(id, input));
}

function updateExpenseUnchecked(id, input) {
  const current = db.prepare("SELECT * FROM expenses WHERE id = ?").get(id);
  if (!current) throw new Error("Gasto não encontrado.");
  const paymentMethod = input.paymentMethod === undefined ? null : required(input.paymentMethod, "Forma de pagamento");
  const paymentMonth = input.paymentMethodMonth === undefined ? null : assertMonth(input.paymentMethodMonth);
  let changePayment = false;
  if (paymentMethod !== null) {
    if (!paymentMonth) {
      if (paymentMethod !== current.payment_method || db.prepare("SELECT 1 FROM expense_payment_methods WHERE expense_id = ? LIMIT 1").get(id)) {
        throw new Error("Selecione o mês da troca de cartão. Atualize a página e tente novamente.");
      }
    } else {
      assertMonthOpen(paymentMonth, "trocar o cartão");
      if (!expenseAppliesToMonth(current, paymentMonth)) throw new Error("Este gasto não pertence ao mês selecionado para a troca.");
      const previous = db.prepare(`SELECT payment_method FROM expense_payment_methods
        WHERE expense_id = ? AND start_month <= ? ORDER BY start_month DESC LIMIT 1`).get(id, paymentMonth);
      changePayment = paymentMethod !== (previous?.payment_method ?? current.payment_method);
      if (changePayment) {
        const next = db.prepare(`SELECT start_month FROM expense_payment_methods
          WHERE expense_id = ? AND start_month > ? ORDER BY start_month LIMIT 1`).get(id, paymentMonth);
        const closed = db.prepare("SELECT month FROM month_closures WHERE status = 'closed' AND month >= ?").all(paymentMonth)
          .find(row => (!next || row.month < next.start_month) && expenseAppliesToMonth(current, row.month));
        if (closed) throw new Error(`A troca alcança o mês fechado ${closed.month}. Reabra esse mês antes de trocar o cartão.`);
      }
    }
  }
  const categoryId = input.categoryId === undefined ? current.category_id : Number(input.categoryId);
  categoryName(categoryId);
  const kind = input.kind || current.kind;
  if (!['fixed', 'installment', 'one_time'].includes(kind)) throw new Error("Tipo de gasto inválido.");
  const installmentCount = kind === "installment"
    ? Math.max(1, Math.trunc(number(input.installmentCount ?? current.installment_count ?? 1, "Número de parcelas", { min: 1 })))
    : null;
  const hasLinkedReceivable = Boolean(db.prepare(`
    SELECT id FROM receivables WHERE linked_expense_id = ? LIMIT 1
  `).get(id));
  const reimbursable = input.reimbursable === undefined
    ? current.reimbursable
    : (checked(input.reimbursable) || hasLinkedReceivable ? 1 : 0);

  db.exec("SAVEPOINT expense_edit");
  try {
  db.prepare(`
    UPDATE expenses SET
      description = ?, category_id = ?, kind = ?, amount = ?, payment_method = ?,
      start_month = ?, end_month = ?, installment_count = ?, reimbursable = ?, notes = ?
    WHERE id = ?
  `).run(
    input.description === undefined ? current.description : required(input.description, "Descrição"),
    categoryId,
    kind,
    input.amount === undefined ? current.amount : number(input.amount, "Valor"),
    current.payment_method,
    input.startMonth === undefined ? current.start_month : assertMonth(input.startMonth),
    input.endMonth === undefined ? current.end_month : (input.endMonth ? assertMonth(input.endMonth) : null),
    installmentCount,
    reimbursable,
    input.notes === undefined ? current.notes : String(input.notes),
    id,
  );
  if (changePayment) db.prepare(`INSERT INTO expense_payment_methods (expense_id, start_month, payment_method)
    VALUES (?, ?, ?) ON CONFLICT(expense_id, start_month) DO UPDATE SET payment_method = excluded.payment_method`)
    .run(id, paymentMonth, paymentMethod);
  db.exec("RELEASE expense_edit");
  } catch (error) {
    db.exec("ROLLBACK TO expense_edit");
    db.exec("RELEASE expense_edit");
    throw error;
  }
  const result = db.prepare(`
    SELECT e.*, c.name AS category, c.color AS category_color
    FROM expenses e JOIN categories c ON c.id = e.category_id WHERE e.id = ?
  `).get(id);
  if (paymentMonth) result.payment_method = db.prepare(`SELECT payment_method FROM expense_payment_methods
    WHERE expense_id = ? AND start_month <= ? ORDER BY start_month DESC LIMIT 1`).get(id, paymentMonth)?.payment_method ?? result.payment_method;
  return result;
}

export function setExpenseStatus(id, month, status, paidAt = null, actualAmount = null) {
  return protectInvoices(() => setExpenseStatusUnchecked(id, month, status, paidAt, actualAmount));
}

function setExpenseStatusUnchecked(id, month, status, paidAt = null, actualAmount = null) {
  assertMonth(month);
  assertMonthOpen(month, "alterar o pagamento");
  if (!['planned', 'paid'].includes(status)) throw new Error("Status inválido.");
  const expense = db.prepare("SELECT id FROM expenses WHERE id = ?").get(id);
  if (!expense) throw new Error("Gasto não encontrado.");
  db.prepare(`
    INSERT INTO expense_occurrences (expense_id, month, actual_amount, status, paid_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(expense_id, month) DO UPDATE SET
      actual_amount = excluded.actual_amount,
      status = excluded.status,
      paid_at = excluded.paid_at
  `).run(
    id,
    month,
    actualAmount === null ? null : number(actualAmount, "Valor realizado"),
    status,
    status === "paid" ? (paidAt || `${month}-01`) : null,
  );
  return listExpensesForMonth(month).find((item) => item.id === Number(id));
}

export function archiveExpense(id) {
  return protectInvoices(() => archiveExpenseUnchecked(id));
}

function archiveExpenseUnchecked(id) {
  const result = db.prepare("UPDATE expenses SET active = 0 WHERE id = ?").run(id);
  if (!result.changes) throw new Error("Gasto não encontrado.");
  return { id: Number(id), archived: true };
}

function listLiveIncomes(month) {
  assertMonth(month);
  return db.prepare(`
    SELECT i.*, a.name AS destination_account
    FROM incomes i
    LEFT JOIN savings_accounts a ON a.id = i.destination_account_id
    WHERE substr(i.date, 1, 7) = ?
    ORDER BY i.date DESC, i.id DESC
  `).all(month);
}

export function listIncomes(month) {
  return closedDashboardSnapshot(month)?.incomes || listLiveIncomes(month);
}

export function createIncome(input) {
  const date = required(input.date, "Data");
  assertMonthOpen(monthFromDate(date), "adicionar uma entrada");
  const kind = input.kind || "other";
  if (!['freelance', 'reimbursement', 'bonus', 'other'].includes(kind)) throw new Error("Tipo de entrada inválido.");
  const status = input.status || "received";
  if (!['planned', 'received'].includes(status)) throw new Error("Status da entrada inválido.");
  const accountId = input.destinationAccountId ? Number(input.destinationAccountId) : null;
  if (accountId && !db.prepare("SELECT id FROM savings_accounts WHERE id = ?").get(accountId)) {
    throw new Error("Caixinha não encontrada.");
  }

  db.exec("BEGIN");
  try {
    const result = db.prepare(`
      INSERT INTO incomes (description, amount, date, kind, status, destination_account_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      required(input.description, "Descrição"),
      number(input.amount, "Valor"),
      date,
      kind,
      status,
      accountId,
    );
    const id = Number(result.lastInsertRowid);
    if (accountId && status === "received") {
      db.prepare(`
        INSERT INTO savings_movements (account_id, date, amount, kind, description, income_id)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        accountId,
        date,
        number(input.amount, "Valor"),
        kind === "freelance" ? "freelance" : "deposit",
        `Entrada: ${required(input.description, "Descrição")}`,
        id,
      );
    }
    db.exec("COMMIT");
    return db.prepare("SELECT * FROM incomes WHERE id = ?").get(id);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function updateIncome(id, input) {
  const current = db.prepare("SELECT * FROM incomes WHERE id = ?").get(id);
  if (!current) throw new Error("Entrada não encontrada.");
  assertMonthOpen(monthFromDate(current.date), "editar a entrada");
  const linkedPayment = db.prepare("SELECT * FROM receivable_payments WHERE income_id = ?").get(id);
  const amount = input.amount === undefined ? Number(current.amount) : number(input.amount, "Valor");
  if (linkedPayment && Math.abs(amount - Number(current.amount)) > 0.005) {
    throw new Error("O valor de um reembolso vinculado deve ser corrigido na conta a receber.");
  }
  const kind = input.kind || current.kind;
  if (!['freelance', 'reimbursement', 'bonus', 'other'].includes(kind)) throw new Error("Tipo de entrada inválido.");
  const status = input.status || current.status;
  if (!['planned', 'received'].includes(status)) throw new Error("Status da entrada inválido.");
  if (linkedPayment && status !== "received") {
    throw new Error("Corrija este recebimento pela tela Pessoas.");
  }
  const accountId = input.destinationAccountId === undefined
    ? current.destination_account_id
    : (input.destinationAccountId ? Number(input.destinationAccountId) : null);
  if (accountId && !db.prepare("SELECT id FROM savings_accounts WHERE id = ?").get(accountId)) {
    throw new Error("Caixinha não encontrada.");
  }
  const description = input.description === undefined ? current.description : required(input.description, "Descrição");
  const date = input.date === undefined ? current.date : required(input.date, "Data");
  assertMonthOpen(monthFromDate(date), "mover a entrada para essa data");

  db.exec("BEGIN");
  try {
    db.prepare(`
      UPDATE incomes
      SET description = ?, amount = ?, date = ?, kind = ?, status = ?, destination_account_id = ?
      WHERE id = ?
    `).run(description, amount, date, kind, status, accountId, id);

    const movement = db.prepare("SELECT * FROM savings_movements WHERE income_id = ?").get(id);
    if (status === "received" && accountId) {
      const movementKind = kind === "freelance" ? "freelance" : (kind === "reimbursement" ? "reimbursement" : "deposit");
      if (movement) {
        db.prepare(`
          UPDATE savings_movements
          SET account_id = ?, date = ?, amount = ?, kind = ?, description = ?
          WHERE id = ?
        `).run(accountId, date, amount, movementKind, `Entrada: ${description}`, movement.id);
      } else {
        db.prepare(`
          INSERT INTO savings_movements (account_id, date, amount, kind, description, income_id)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(accountId, date, amount, movementKind, `Entrada: ${description}`, id);
      }
    } else if (movement) {
      db.prepare("DELETE FROM savings_movements WHERE id = ?").run(movement.id);
    }
    if (linkedPayment && date !== linkedPayment.date) {
      db.prepare("UPDATE receivable_payments SET date = ? WHERE id = ?").run(date, linkedPayment.id);
    }
    db.exec("COMMIT");
    return db.prepare("SELECT * FROM incomes WHERE id = ?").get(id);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function updateIncomeStatus(id, status) {
  if (!['planned', 'received'].includes(status)) throw new Error("Status da entrada inválido.");
  const income = db.prepare("SELECT * FROM incomes WHERE id = ?").get(id);
  if (!income) throw new Error("Entrada não encontrada.");
  if (db.prepare("SELECT id FROM receivable_payments WHERE income_id = ?").get(id)) {
    throw new Error("Corrija este recebimento pela tela Pessoas.");
  }
  assertMonthOpen(monthFromDate(income.date), "alterar a entrada");
  db.exec("BEGIN");
  try {
    db.prepare("UPDATE incomes SET status = ? WHERE id = ?").run(status, id);
    if (status === "received" && income.destination_account_id) {
      const existingMovement = db.prepare("SELECT id FROM savings_movements WHERE income_id = ?").get(id);
      if (!existingMovement) {
        db.prepare(`
          INSERT INTO savings_movements (account_id, date, amount, kind, description, income_id)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          income.destination_account_id,
          income.date,
          income.amount,
          income.kind === "freelance" ? "freelance" : "deposit",
          `Entrada: ${income.description}`,
          id,
        );
      }
    }
    if (status === "planned") db.prepare("DELETE FROM savings_movements WHERE income_id = ?").run(id);
    db.exec("COMMIT");
    return db.prepare("SELECT * FROM incomes WHERE id = ?").get(id);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function deleteIncome(id) {
  const income = db.prepare("SELECT * FROM incomes WHERE id = ?").get(id);
  if (!income) throw new Error("Entrada não encontrada.");
  if (db.prepare("SELECT id FROM receivable_payments WHERE income_id = ?").get(id)) {
    throw new Error("Desfaça este recebimento pela tela Pessoas.");
  }
  assertMonthOpen(monthFromDate(income.date), "excluir a entrada");
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM savings_movements WHERE income_id = ?").run(id);
    const result = db.prepare("DELETE FROM incomes WHERE id = ?").run(id);
    if (!result.changes) throw new Error("Entrada não encontrada.");
    db.exec("COMMIT");
    return { id: Number(id), deleted: true };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function listSavingsAccounts(month = null) {
  if (month) assertMonth(month);
  return db.prepare(`
    SELECT
      a.*,
      a.opening_balance + COALESCE(SUM(m.amount), 0) AS balance
    FROM savings_accounts a
    LEFT JOIN savings_movements m
      ON m.account_id = a.id
     AND (? IS NULL OR substr(m.date, 1, 7) <= ?)
    WHERE a.active = 1
    GROUP BY a.id
    ORDER BY balance DESC
  `).all(month, month);
}

export function createSavingsAccount(input) {
  const result = db.prepare(`
    INSERT INTO savings_accounts (name, institution, opening_balance, color)
    VALUES (?, ?, ?, ?)
  `).run(
    required(input.name, "Nome"),
    String(input.institution || ""),
    number(input.openingBalance || 0, "Saldo inicial"),
    input.color || "#92D36E",
  );
  return listSavingsAccounts().find((account) => account.id === Number(result.lastInsertRowid));
}

export function listSavingsMovements(accountId, limit = 100, month = null) {
  if (month) assertMonth(month);
  return db.prepare(`
    SELECT * FROM savings_movements
    WHERE account_id = ?
      AND (? IS NULL OR substr(date, 1, 7) <= ?)
    ORDER BY date DESC, id DESC
    LIMIT ?
  `).all(accountId, month, month, Math.min(Number(limit) || 100, 500));
}

export function listAllSavingsMovements(limit = 100, month = null) {
  if (month) assertMonth(month);
  return db.prepare(`
    SELECT m.*, a.name AS account_name, a.color AS account_color
    FROM savings_movements m
    JOIN savings_accounts a ON a.id = m.account_id
    WHERE (? IS NULL OR substr(m.date, 1, 7) <= ?)
    ORDER BY m.date DESC, m.id DESC
    LIMIT ?
  `).all(month, month, Math.min(Number(limit) || 100, 500));
}

export function getGoalHistory(limit = 250, month = null) {
  if (month) assertMonth(month);
  const accounts = db.prepare(`
    SELECT id, name, institution, opening_balance, color, created_at
    FROM savings_accounts
    WHERE active = 1
    ORDER BY id
  `).all();
  const accountIds = new Set(accounts.map((account) => Number(account.id)));
  const movements = db.prepare(`
    SELECT m.*, a.name AS account_name, a.color AS account_color
    FROM savings_movements m
    JOIN savings_accounts a ON a.id = m.account_id
    WHERE a.active = 1
      AND (? IS NULL OR substr(m.date, 1, 7) <= ?)
    ORDER BY m.date, m.id
  `).all(month, month);
  const openings = accounts
    .filter((account) => Number(account.opening_balance) !== 0)
    .map((account) => ({
      id: `opening-${account.id}`,
      account_id: account.id,
      account_name: account.name,
      account_color: account.color,
      date: String(account.created_at).slice(0, 10),
      amount: Number(account.opening_balance),
      kind: "opening_balance",
      description: `Saldo inicial · ${account.name}`,
      isOpening: true,
      order: Number(account.id),
    }));
  const timeline = [
    ...openings,
    ...movements.filter((movement) => accountIds.has(Number(movement.account_id))).map((movement) => ({
      ...movement,
      amount: Number(movement.amount),
      isOpening: false,
      order: 1000000 + Number(movement.id),
    })),
  ].sort((left, right) => left.date.localeCompare(right.date) || left.order - right.order);

  let runningBalance = 0;
  const months = new Map();
  const summary = { contributions: 0, entries: 0, exits: 0, adjustments: 0, net: 0 };
  const entries = timeline.map((entry) => {
    runningBalance += Number(entry.amount);
    if (!entry.isOpening) {
      const month = entry.date.slice(0, 7);
      if (!months.has(month)) months.set(month, { month, contributions: 0, entries: 0, exits: 0, adjustments: 0, net: 0 });
      const monthSummary = months.get(month);
      const amount = Number(entry.amount);
      if (entry.kind === "month_surplus") {
        summary.contributions += amount;
        monthSummary.contributions += amount;
      }
      if (amount > 0) {
        summary.entries += amount;
        monthSummary.entries += amount;
      } else {
        summary.exits += Math.abs(amount);
        monthSummary.exits += Math.abs(amount);
      }
      if (entry.kind === "adjustment") {
        summary.adjustments += amount;
        monthSummary.adjustments += amount;
      }
      summary.net += amount;
      monthSummary.net += amount;
    }
    return { ...entry, balance_after: runningBalance };
  });

  return {
    openingBalance: openings.reduce((sum, entry) => sum + Number(entry.amount), 0),
    currentBalance: runningBalance,
    summary,
    months: [...months.values()].sort((left, right) => right.month.localeCompare(left.month)),
    entries: entries.reverse().slice(0, Math.min(Number(limit) || 250, 1000)),
  };
}

export function createSavingsMovement(accountId, input) {
  const account = listSavingsAccounts().find((item) => item.id === Number(accountId));
  if (!account) throw new Error("Caixinha não encontrada.");
  assertMonthOpen(monthFromDate(input.date), "registrar uma movimentação");
  const kind = required(input.kind, "Tipo");
  if (!['deposit', 'withdrawal', 'adjustment', 'loan_out', 'loan_repayment', 'month_surplus', 'freelance', 'reimbursement'].includes(kind)) {
    throw new Error("Tipo de movimentação inválido.");
  }
  let amount = number(input.amount, "Valor", { allowNegative: true });
  if (['withdrawal', 'loan_out'].includes(kind)) amount = -Math.abs(amount);
  if (['deposit', 'loan_repayment', 'month_surplus', 'freelance', 'reimbursement'].includes(kind)) amount = Math.abs(amount);
  if (amount === 0) throw new Error("O valor precisa ser diferente de zero.");
  const result = db.prepare(`
    INSERT INTO savings_movements (account_id, date, amount, kind, description)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    accountId,
    required(input.date, "Data"),
    amount,
    kind,
    required(input.description, "Descrição"),
  );
  return db.prepare("SELECT * FROM savings_movements WHERE id = ?").get(Number(result.lastInsertRowid));
}

export function adjustSavingsBalance(accountId, input) {
  const movementMonth = monthFromDate(input.date);
  const account = listSavingsAccounts(movementMonth).find((item) => item.id === Number(accountId));
  if (!account) throw new Error("Caixinha não encontrada.");
  const target = number(input.balance, "Novo saldo");
  const difference = target - Number(account.balance);
  if (Math.abs(difference) < 0.005) return account;
  createSavingsMovement(accountId, {
    date: required(input.date, "Data"),
    amount: difference,
    kind: "adjustment",
    description: input.description || "Ajuste manual de saldo",
  });
  return listSavingsAccounts(movementMonth).find((item) => item.id === Number(accountId));
}

export function listPeople() {
  const people = db.prepare("SELECT * FROM people ORDER BY name").all();
  const receivables = db.prepare(`
    SELECT r.*, e.description AS linked_expense
    FROM receivables r
    LEFT JOIN expenses e ON e.id = r.linked_expense_id
    ORDER BY r.created_at DESC, r.id DESC
  `).all();
  const installments = db.prepare(`
    SELECT * FROM receivable_installments ORDER BY due_month, id
  `).all();
  const payments = db.prepare(`
    SELECT
      rp.*,
      a.name AS destination_account
    FROM receivable_payments rp
    LEFT JOIN savings_accounts a ON a.id = rp.destination_account_id
    ORDER BY rp.date, rp.id
  `).all();
  const paymentsByInstallment = new Map();
  for (const payment of payments) {
    if (!paymentsByInstallment.has(payment.installment_id)) paymentsByInstallment.set(payment.installment_id, []);
    paymentsByInstallment.get(payment.installment_id).push(payment);
  }
  const byReceivable = new Map();
  for (const installment of installments) {
    if (!byReceivable.has(installment.receivable_id)) byReceivable.set(installment.receivable_id, []);
    byReceivable.get(installment.receivable_id).push({
      ...installment,
      outstanding: Number(installment.amount) - Number(installment.paid_amount),
      payments: paymentsByInstallment.get(installment.id) || [],
    });
  }
  const byPerson = new Map();
  for (const receivable of receivables) {
    const rawInstallments = byReceivable.get(receivable.id) || [];
    const itemInstallments = rawInstallments.map((installment, index) => ({
      ...installment,
      installment_number: index + 1,
      installment_total: rawInstallments.length,
    }));
    const item = {
      ...receivable,
      installments: itemInstallments,
      outstanding: itemInstallments.reduce((sum, installment) => sum + installment.outstanding, 0),
    };
    if (!byPerson.has(receivable.person_id)) byPerson.set(receivable.person_id, []);
    byPerson.get(receivable.person_id).push(item);
  }
  return people.map((person) => {
    const items = byPerson.get(person.id) || [];
    return {
      ...person,
      receivables: items,
      outstanding: items.reduce((sum, item) => sum + item.outstanding, 0),
    };
  });
}

function syncReceivableStatus(receivableId) {
  const pending = db.prepare(`
    SELECT COUNT(*) AS count FROM receivable_installments
    WHERE receivable_id = ? AND status != 'paid'
  `).get(receivableId).count;
  db.prepare("UPDATE receivables SET status = ? WHERE id = ?")
    .run(pending ? "active" : "paid", receivableId);
}

function syncReceivableInstallment(installmentId) {
  const installment = db.prepare("SELECT * FROM receivable_installments WHERE id = ?").get(installmentId);
  if (!installment) throw new Error("Parcela a receber não encontrada.");
  const paidAmount = Number(db.prepare(`
    SELECT COALESCE(SUM(amount), 0) AS total
    FROM receivable_payments
    WHERE installment_id = ?
  `).get(installmentId).total);
  const status = paidAmount <= 0.005
    ? "pending"
    : paidAmount + 0.005 >= Number(installment.amount) ? "paid" : "partial";
  db.prepare(`
    UPDATE receivable_installments SET paid_amount = ?, status = ? WHERE id = ?
  `).run(paidAmount, status, installmentId);
  syncReceivableStatus(installment.receivable_id);
}

function receivablePayment(paymentId) {
  const payment = db.prepare(`
    SELECT
      rp.*,
      ri.amount AS installment_amount,
      ri.receivable_id,
      r.description,
      p.name AS person_name,
      i.id AS linked_income_id
    FROM receivable_payments rp
    JOIN receivable_installments ri ON ri.id = rp.installment_id
    JOIN receivables r ON r.id = ri.receivable_id
    JOIN people p ON p.id = r.person_id
    LEFT JOIN incomes i ON i.id = rp.income_id
    WHERE rp.id = ?
  `).get(paymentId);
  if (!payment) throw new Error("Recebimento não encontrado.");
  return payment;
}

export function createPerson(input) {
  const result = db.prepare("INSERT INTO people (name) VALUES (?)").run(required(input.name, "Nome"));
  return db.prepare("SELECT * FROM people WHERE id = ?").get(Number(result.lastInsertRowid));
}

export function setPersonVisibility(id, hidden) {
  if (typeof hidden !== "boolean") throw new Error("Informe se a pessoa deve ficar oculta.");
  if (!db.prepare("SELECT id FROM people WHERE id = ?").get(id)) throw new Error("Pessoa não encontrada.");
  db.prepare("UPDATE people SET hidden = ? WHERE id = ?").run(hidden ? 1 : 0, id);
  return db.prepare("SELECT * FROM people WHERE id = ?").get(id);
}

export function linkExpenseToPerson(expenseId, input) {
  const expense = db.prepare("SELECT * FROM expenses WHERE id = ? AND active = 1").get(expenseId);
  if (!expense) throw new Error("Gasto não encontrado.");

  const installmentAmount = number(input.installmentAmount, "Valor a receber", { min: 0.01 });
  if (installmentAmount <= 0) throw new Error("O valor a receber deve ser maior que zero.");
  const installmentCount = Math.trunc(number(input.installmentCount || 1, "Número de parcelas", { min: 1 }));
  if (installmentCount < 1 || installmentCount > 240) {
    throw new Error("O número de parcelas deve ficar entre 1 e 240.");
  }
  const startMonth = assertMonth(required(input.startMonth, "Primeiro mês"));
  const targetMonths = Array.from({ length: installmentCount }, (_, index) => addMonths(startMonth, index));
  for (const month of targetMonths) assertMonthOpen(month, "criar uma conta a receber");

  const requestedPersonId = input.personId ? Number(input.personId) : null;
  const newPersonName = String(input.newPersonName || "").trim();
  let person = requestedPersonId
    ? db.prepare("SELECT * FROM people WHERE id = ?").get(requestedPersonId)
    : null;
  if (requestedPersonId && !person) throw new Error("Pessoa não encontrada.");
  if (!person && !newPersonName) throw new Error("Escolha ou adicione a pessoa que vai devolver o valor.");

  db.exec("BEGIN");
  try {
    if (!person) {
      person = db.prepare("SELECT * FROM people WHERE lower(name) = lower(?)").get(newPersonName);
      if (!person) {
        const result = db.prepare("INSERT INTO people (name) VALUES (?)").run(newPersonName);
        person = db.prepare("SELECT * FROM people WHERE id = ?").get(Number(result.lastInsertRowid));
      }
    }

    const existing = db.prepare(`
      SELECT id FROM receivables
      WHERE linked_expense_id = ? AND person_id = ? AND status = 'active'
      LIMIT 1
    `).get(expense.id, person.id);
    if (existing) throw new Error(`${person.name} já está vinculada(o) a este gasto.`);

    const receivableResult = db.prepare(`
      INSERT INTO receivables (person_id, description, total_amount, linked_expense_id, notes)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      person.id,
      required(input.description || expense.description, "Descrição"),
      installmentAmount * installmentCount,
      expense.id,
      String(input.notes || "Criado a partir de Lançamentos"),
    );
    const receivableId = Number(receivableResult.lastInsertRowid);
    const insertInstallment = db.prepare(`
      INSERT INTO receivable_installments (receivable_id, due_month, amount)
      VALUES (?, ?, ?)
    `);
    for (const month of targetMonths) {
      insertInstallment.run(receivableId, month, installmentAmount);
    }
    db.prepare("UPDATE expenses SET reimbursable = 1 WHERE id = ?").run(expense.id);

    db.exec("COMMIT");
    return {
      person: { id: person.id, name: person.name },
      receivableId,
      created: true,
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function createReceivable(input) {
  const personId = Number(input.personId);
  if (!db.prepare("SELECT id FROM people WHERE id = ?").get(personId)) throw new Error("Pessoa não encontrada.");
  const installmentCount = Math.max(1, Math.trunc(number(input.installmentCount || 1, "Número de parcelas", { min: 1 })));
  const installmentAmount = number(input.installmentAmount, "Valor da parcela");
  const startMonth = assertMonth(required(input.startMonth, "Primeiro mês"));
  assertMonthOpen(startMonth, "criar uma conta a receber");
  const linkedExpenseId = input.linkedExpenseId ? Number(input.linkedExpenseId) : null;
  if (linkedExpenseId && !db.prepare("SELECT id FROM expenses WHERE id = ?").get(linkedExpenseId)) {
    throw new Error("Gasto vinculado não encontrado.");
  }

  db.exec("BEGIN");
  try {
    const result = db.prepare(`
      INSERT INTO receivables (person_id, description, total_amount, linked_expense_id, notes)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      personId,
      required(input.description, "Descrição"),
      installmentAmount * installmentCount,
      linkedExpenseId,
      String(input.notes || ""),
    );
    const receivableId = Number(result.lastInsertRowid);
    const insert = db.prepare(`
      INSERT INTO receivable_installments (receivable_id, due_month, amount) VALUES (?, ?, ?)
    `);
    for (let index = 0; index < installmentCount; index += 1) {
      insert.run(receivableId, addMonths(startMonth, index), installmentAmount);
    }
    db.exec("COMMIT");
    return listPeople().find((person) => person.id === personId);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function deleteReceivable(receivableId) {
  const id = Number(receivableId);
  const item = db.prepare('SELECT * FROM receivables WHERE id = ?').get(id);
  if (!item) throw new Error('Item a receber não encontrado.');
  const installments = db.prepare('SELECT * FROM receivable_installments WHERE receivable_id = ?').all(id);
  const payments = db.prepare(`SELECT p.* FROM receivable_payments p
    JOIN receivable_installments i ON i.id = p.installment_id WHERE i.receivable_id = ?`).all(id);
  for (const installment of installments) assertMonthOpen(installment.due_month, 'excluir este item a receber');
  for (const payment of payments) {
    assertMonthOpen(monthFromDate(payment.date), 'desfazer os recebimentos deste item');
    const movements = db.prepare('SELECT date FROM savings_movements WHERE receivable_payment_id = ? OR income_id = ?').all(payment.id, payment.income_id);
    for (const movement of movements) assertMonthOpen(monthFromDate(movement.date), 'remover o movimento vinculado');
    const income = payment.income_id ? db.prepare('SELECT date FROM incomes WHERE id = ?').get(payment.income_id) : null;
    if (income) assertMonthOpen(monthFromDate(income.date), 'remover a entrada vinculada');
  }
  // A backup precedes the transaction; any failure rolls back the entire removal.
  const backup = createDatabaseBackup();
  db.exec('BEGIN');
  try {
    for (const payment of payments) {
      db.prepare('DELETE FROM savings_movements WHERE receivable_payment_id = ? OR income_id = ?').run(payment.id, payment.income_id);
      db.prepare('DELETE FROM receivable_payments WHERE id = ?').run(payment.id);
      if (payment.income_id) db.prepare('DELETE FROM incomes WHERE id = ?').run(payment.income_id);
    }
    db.prepare('DELETE FROM receivable_installments WHERE receivable_id = ?').run(id);
    db.prepare('DELETE FROM receivables WHERE id = ?').run(id);
    db.exec('COMMIT');
    return { id, deleted: true, backup: backup.filename };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function updateReceivable(receivableId, input) {
  const receivable = db.prepare(`
    SELECT r.*, p.name AS person_name
    FROM receivables r
    JOIN people p ON p.id = r.person_id
    WHERE r.id = ?
  `).get(receivableId);
  if (!receivable) throw new Error("Item a receber não encontrado.");

  const description = input.description === undefined
    ? receivable.description
    : required(input.description, "Descrição");
  const installmentAmount = number(input.installmentAmount, "Valor da parcela", { min: 0.01 });
  if (installmentAmount <= 0) throw new Error("O valor da parcela deve ser maior que zero.");
  const installmentCount = Math.trunc(number(input.installmentCount, "Número de parcelas", { min: 1 }));
  if (installmentCount < 1 || installmentCount > 240) throw new Error("O número de parcelas deve ficar entre 1 e 240.");
  const startMonth = assertMonth(required(input.startMonth, "Primeiro mês"));
  const targetMonths = Array.from({ length: installmentCount }, (_, index) => addMonths(startMonth, index));
  const targetMonthSet = new Set(targetMonths);
  const installments = db.prepare(`
    SELECT ri.*,
      EXISTS(SELECT 1 FROM receivable_payments rp WHERE rp.installment_id = ri.id) AS has_payments
    FROM receivable_installments ri
    WHERE ri.receivable_id = ?
    ORDER BY ri.due_month, ri.id
  `).all(receivable.id);
  const protectedInstallments = installments.filter((item) => item.has_payments || isMonthClosed(item.due_month));
  const outsideSchedule = protectedInstallments.find((item) => !targetMonthSet.has(item.due_month));
  if (outsideSchedule) {
    throw new Error(`A nova programação precisa incluir ${outsideSchedule.due_month}, pois essa parcela já tem recebimento ou pertence a um mês fechado.`);
  }
  const protectedByMonth = new Map(protectedInstallments.map((item) => [item.due_month, item]));
  const deletable = installments.filter((item) => !item.has_payments && !isMonthClosed(item.due_month));
  for (const month of targetMonths) {
    if (!protectedByMonth.has(month)) assertMonthOpen(month, "alterar o parcelamento");
  }

  const syncExpense = checked(input.syncExpense);
  const linkedExpense = receivable.linked_expense_id
    ? db.prepare("SELECT * FROM expenses WHERE id = ?").get(receivable.linked_expense_id)
    : null;
  if (syncExpense && !linkedExpense) {
    throw new Error("Este item não possui um lançamento vinculado para atualizar.");
  }

  db.exec("BEGIN");
  try {
    for (const installment of deletable) {
      db.prepare("DELETE FROM receivable_installments WHERE id = ?").run(installment.id);
    }
    const insertInstallment = db.prepare(`
      INSERT INTO receivable_installments (receivable_id, due_month, amount)
      VALUES (?, ?, ?)
    `);
    for (const month of targetMonths) {
      if (!protectedByMonth.has(month)) insertInstallment.run(receivable.id, month, installmentAmount);
    }

    const totalAmount = Number(db.prepare(`
      SELECT COALESCE(SUM(amount), 0) AS total
      FROM receivable_installments
      WHERE receivable_id = ?
    `).get(receivable.id).total);
    db.prepare(`
      UPDATE receivables SET description = ?, total_amount = ? WHERE id = ?
    `).run(description, totalAmount, receivable.id);

    if (syncExpense) {
      const personSuffix = ` · ${receivable.person_name}`;
      const linkedDescription = linkedExpense.description.endsWith(personSuffix)
        ? `${description}${personSuffix}`
        : description;
      db.prepare(`
        UPDATE expenses
        SET description = ?, kind = 'installment', amount = ?, start_month = ?,
            end_month = NULL, installment_count = ?
        WHERE id = ?
      `).run(linkedDescription, installmentAmount, startMonth, installmentCount, linkedExpense.id);
    }

    syncReceivableStatus(receivable.id);
    assertClosedInvoicesUnchanged();
    db.exec("COMMIT");
    return listPeople().find((person) => person.id === receivable.person_id);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function payReceivableInstallment(installmentId, input) {
  const installment = db.prepare(`
    SELECT ri.*, r.description, p.name AS person_name
    FROM receivable_installments ri
    JOIN receivables r ON r.id = ri.receivable_id
    JOIN people p ON p.id = r.person_id
    WHERE ri.id = ?
  `).get(installmentId);
  if (!installment) throw new Error("Parcela a receber não encontrada.");
  const outstanding = Number(installment.amount) - Number(installment.paid_amount);
  const amount = input.amount === undefined ? outstanding : number(input.amount, "Valor recebido");
  if (amount <= 0 || amount > outstanding + 0.005) throw new Error("O valor recebido ultrapassa o saldo da parcela.");
  const date = required(input.date, "Data");
  assertMonthOpen(monthFromDate(date), "registrar o recebimento");
  const accountId = input.destinationAccountId ? Number(input.destinationAccountId) : null;
  const addToMovements = checked(input.addToMovements);
  if (accountId && !db.prepare("SELECT id FROM savings_accounts WHERE id = ?").get(accountId)) {
    throw new Error("Caixinha não encontrada.");
  }

  db.exec("BEGIN");
  try {
    let incomeId = null;
    if (addToMovements) {
      const incomeResult = db.prepare(`
        INSERT INTO incomes (description, amount, date, kind, status, destination_account_id, source)
        VALUES (?, ?, ?, 'reimbursement', 'received', ?, 'Pagamento de conta a receber')
      `).run(`Reembolso · ${installment.person_name} · ${installment.description}`, amount, date, accountId);
      incomeId = Number(incomeResult.lastInsertRowid);
    }
    const paymentResult = db.prepare(`
      INSERT INTO receivable_payments (
        installment_id, date, amount, income_id, destination_account_id, add_to_movements
      ) VALUES (?, ?, ?, ?, ?, ?)
    `).run(installmentId, date, amount, incomeId, accountId, addToMovements ? 1 : 0);
    const paymentId = Number(paymentResult.lastInsertRowid);
    syncReceivableInstallment(installmentId);
    if (accountId) {
      db.prepare(`
        INSERT INTO savings_movements (
          account_id, date, amount, kind, description, income_id, receivable_payment_id
        ) VALUES (?, ?, ?, 'reimbursement', ?, ?, ?)
      `).run(accountId, date, amount, `Reembolso de ${installment.person_name}`, incomeId, paymentId);
    }
    db.exec("COMMIT");
    return listPeople();
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function updateReceivablePayment(paymentId, input) {
  const payment = receivablePayment(paymentId);
  assertMonthOpen(monthFromDate(payment.date), "corrigir o recebimento");
  const amount = input.amount === undefined ? Number(payment.amount) : number(input.amount, "Valor recebido");
  if (amount <= 0) throw new Error("O valor recebido deve ser maior que zero.");
  const otherPayments = Number(db.prepare(`
    SELECT COALESCE(SUM(amount), 0) AS total
    FROM receivable_payments
    WHERE installment_id = ? AND id != ?
  `).get(payment.installment_id, payment.id).total);
  if (otherPayments + amount > Number(payment.installment_amount) + 0.005) {
    throw new Error("O valor recebido ultrapassa o total da parcela.");
  }
  const date = input.date === undefined ? payment.date : required(input.date, "Data");
  assertMonthOpen(monthFromDate(date), "mover o recebimento para essa data");
  const accountId = input.destinationAccountId === undefined
    ? payment.destination_account_id
    : (input.destinationAccountId ? Number(input.destinationAccountId) : null);
  if (accountId && !db.prepare("SELECT id FROM savings_accounts WHERE id = ?").get(accountId)) {
    throw new Error("Caixinha não encontrada.");
  }
  const addToMovements = input.addToMovements === undefined
    ? Boolean(payment.add_to_movements)
    : checked(input.addToMovements);

  db.exec("BEGIN");
  try {
    let incomeId = payment.income_id ? Number(payment.income_id) : null;
    if (addToMovements) {
      if (incomeId) {
        db.prepare(`
          UPDATE incomes
          SET amount = ?, date = ?, status = 'received', destination_account_id = ?
          WHERE id = ?
        `).run(amount, date, accountId, incomeId);
      } else {
        const incomeResult = db.prepare(`
          INSERT INTO incomes (description, amount, date, kind, status, destination_account_id, source)
          VALUES (?, ?, ?, 'reimbursement', 'received', ?, 'Pagamento de conta a receber')
        `).run(`Reembolso · ${payment.person_name} · ${payment.description}`, amount, date, accountId);
        incomeId = Number(incomeResult.lastInsertRowid);
      }
    }

    db.prepare(`
      UPDATE receivable_payments
      SET date = ?, amount = ?, income_id = ?, destination_account_id = ?, add_to_movements = ?
      WHERE id = ?
    `).run(date, amount, addToMovements ? incomeId : null, accountId, addToMovements ? 1 : 0, payment.id);

    const movement = db.prepare(`
      SELECT * FROM savings_movements
      WHERE receivable_payment_id = ?
         OR (receivable_payment_id IS NULL AND income_id = ?)
      LIMIT 1
    `).get(payment.id, payment.income_id);
    if (accountId) {
      if (movement) {
        db.prepare(`
          UPDATE savings_movements
          SET account_id = ?, date = ?, amount = ?, kind = 'reimbursement', description = ?,
              income_id = ?, receivable_payment_id = ?
          WHERE id = ?
        `).run(
          accountId,
          date,
          amount,
          `Reembolso de ${payment.person_name}`,
          addToMovements ? incomeId : null,
          payment.id,
          movement.id,
        );
      } else {
        db.prepare(`
          INSERT INTO savings_movements (
            account_id, date, amount, kind, description, income_id, receivable_payment_id
          ) VALUES (?, ?, ?, 'reimbursement', ?, ?, ?)
        `).run(
          accountId,
          date,
          amount,
          `Reembolso de ${payment.person_name}`,
          addToMovements ? incomeId : null,
          payment.id,
        );
      }
    } else if (movement) {
      db.prepare("DELETE FROM savings_movements WHERE id = ?").run(movement.id);
    }
    if (!addToMovements && payment.income_id) {
      db.prepare("DELETE FROM incomes WHERE id = ?").run(payment.income_id);
    }
    syncReceivableInstallment(payment.installment_id);
    db.exec("COMMIT");
    return listPeople();
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function deleteReceivablePayment(paymentId) {
  const payment = receivablePayment(paymentId);
  assertMonthOpen(monthFromDate(payment.date), "desfazer o recebimento");
  db.exec("BEGIN");
  try {
    db.prepare(`
      DELETE FROM savings_movements
      WHERE receivable_payment_id = ? OR income_id = ?
    `).run(payment.id, payment.income_id);
    db.prepare("DELETE FROM receivable_payments WHERE id = ?").run(payment.id);
    if (payment.income_id) db.prepare("DELETE FROM incomes WHERE id = ?").run(payment.income_id);
    syncReceivableInstallment(payment.installment_id);
    db.exec("COMMIT");
    return listPeople();
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function getGoal(startMonth) {
  assertMonth(startMonth);
  const goal = db.prepare("SELECT * FROM financial_goals WHERE active = 1 LIMIT 1").get();
  const events = db.prepare("SELECT * FROM goal_events WHERE goal_id = ? ORDER BY month, id").all(goal.id).map(event => ({
    ...event,
    amount: event.planned_total == null ? event.amount : Math.max(0, event.planned_total - goal.monthly_contribution),
  }));
  const accounts = listSavingsAccounts(startMonth);
  const currentBalance = accounts.reduce((sum, account) => sum + Number(account.balance), 0)
    + listInvestments(startMonth).reduce((sum, item) => sum + item.value, 0);
  const yields = yieldOverview(accounts, listInvestments(startMonth), startMonth);
  const automatic = goal.rate_mode === 'portfolio' && yields.config.annual_rate != null;
  const projection = projectGoal({
    startingBalance: currentBalance,
    targetAmount: goal.target_amount,
    monthlyContribution: goal.monthly_contribution,
    monthlyRate: goal.monthly_rate,
    interestForMonth: automatic ? portfolioInterest(yields.rows, yields.config) : null,
    startMonth,
    events: events.filter((event) => event.status === "planned"),
  });
  return {
    ...goal,
    manual_monthly_rate: goal.monthly_rate,
    monthly_rate: automatic ? yields.monthlyRate : goal.monthly_rate,
    effective_rate_mode: automatic ? 'portfolio' : 'manual',
    yields,
    currentBalance,
    progress: currentBalance / Number(goal.target_amount),
    events,
    projection,
  };
}

export function updateGoal(input, startMonth) {
  if (input.rateMode !== undefined && !['manual', 'portfolio'].includes(input.rateMode)) throw new Error('Modo de rendimento inválido.');
  if (input.rateMode === 'portfolio' && yieldOverview([], [], startMonth).config.annual_rate == null) throw new Error('Informe o CDI de referência em Investimentos antes de usar a carteira.');
  const goal = db.prepare("SELECT * FROM financial_goals WHERE active = 1 LIMIT 1").get();
  db.prepare(`
    UPDATE financial_goals
    SET name = ?, target_amount = ?, monthly_contribution = ?, monthly_rate = ?, rate_mode = ?
    WHERE id = ?
  `).run(
    input.name === undefined ? goal.name : required(input.name, "Nome"),
    input.targetAmount === undefined ? goal.target_amount : number(input.targetAmount, "Meta patrimonial", { min: 1 }),
    input.monthlyContribution === undefined ? goal.monthly_contribution : number(input.monthlyContribution, "Aporte mensal"),
    input.monthlyRate === undefined ? goal.monthly_rate : number(input.monthlyRate, "Taxa mensal"),
    input.rateMode ?? goal.rate_mode,
    goal.id,
  );
  return getGoal(startMonth);
}

export function createGoalEvent(input, startMonth) {
  const goal = db.prepare("SELECT id FROM financial_goals WHERE active = 1 LIMIT 1").get();
  const result = db.prepare(`
    INSERT INTO goal_events (goal_id, month, amount, description, status)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    goal.id,
    assertMonth(required(input.month, "Mês")),
    number(input.amount, "Valor"),
    required(input.description, "Descrição"),
    input.status === "received" ? "received" : "planned",
  );
  return { id: Number(result.lastInsertRowid), goal: getGoal(startMonth) };
}

export function updateGoalEvent(id, input, startMonth) {
  const current = db.prepare("SELECT * FROM goal_events WHERE id = ?").get(id);
  if (!current) throw new Error("Aporte planejado não encontrado.");
  const status = input.status || current.status;
  if (!['planned', 'received'].includes(status)) throw new Error("Status do aporte inválido.");
  const month = input.month === undefined ? current.month : assertMonth(required(input.month, "Mês"));
  const plannedTotal = current.planned_total == null ? null
    : input.plannedTotal === undefined ? current.planned_total : number(input.plannedTotal, "Total planejado");
  if (plannedTotal != null && db.prepare("SELECT id FROM goal_events WHERE goal_id = ? AND month = ? AND planned_total IS NOT NULL AND id != ? AND status = 'planned'").get(current.goal_id, month, id)) {
    throw new Error("Já existe um total planejado para esse mês. Edite esse planejamento ou registre um aporte extra separado.");
  }
  db.prepare(`
    UPDATE goal_events
    SET month = ?, amount = ?, description = ?, status = ?, planned_total = ?, calculation_notes = ?
    WHERE id = ?
  `).run(
    month,
    input.amount === undefined ? current.amount : number(input.amount, "Valor"),
    input.description === undefined ? current.description : required(input.description, "Descrição"),
    status,
    plannedTotal,
    input.calculationNotes === undefined ? current.calculation_notes : String(input.calculationNotes),
    id,
  );
  return getGoal(startMonth);
}

export function deleteGoalEvent(id, startMonth) {
  const result = db.prepare("DELETE FROM goal_events WHERE id = ?").run(id);
  if (!result.changes) throw new Error("Aporte extraordinário não encontrado.");
  return getGoal(startMonth);
}

export function getMonthClosurePreview(month) {
  assertMonth(month);
  const expenses = listLiveExpensesForMonth(month);
  const incomes = listLiveIncomes(month);
  const plannedExpenses = expenses.filter((item) => item.status !== "paid");
  const plannedIncomes = incomes.filter((item) => item.status !== "received");
  const pendingReceivables = listPeople().flatMap((person) => person.receivables.flatMap((receivable) =>
    receivable.installments
      .filter((installment) => installment.due_month <= month && installment.status !== "paid")
      .map((installment) => ({
        id: installment.id,
        person: person.name,
        description: receivable.description,
        dueMonth: installment.due_month,
        outstanding: Number(installment.outstanding),
      }))));
  const carryableExpenses = plannedExpenses.filter((item) => item.kind === "one_time");

  return {
    plannedExpenses: {
      count: plannedExpenses.length,
      amount: plannedExpenses.reduce((sum, item) => sum + Number(item.amount), 0),
    },
    plannedIncomes: {
      count: plannedIncomes.length,
      amount: plannedIncomes.reduce((sum, item) => sum + Number(item.amount), 0),
    },
    pendingReceivables: {
      count: pendingReceivables.length,
      amount: pendingReceivables.reduce((sum, item) => sum + Number(item.outstanding), 0),
      items: pendingReceivables,
    },
    carryable: {
      expenseCount: carryableExpenses.length,
      expenseAmount: carryableExpenses.reduce((sum, item) => sum + Number(item.amount), 0),
      incomeCount: plannedIncomes.length,
      incomeAmount: plannedIncomes.reduce((sum, item) => sum + Number(item.amount), 0),
    },
    pendingCount: plannedExpenses.length + plannedIncomes.length + pendingReceivables.length,
  };
}

export function getMonthLifecycle(month) {
  assertMonth(month);
  const row = closureRow(month);
  if (row?.status === "closed") {
    return {
      month,
      status: "closed",
      closedAt: row.closed_at,
      nextMonth: row.next_month,
      summary: parseJson(row.summary_json),
      carried: parseJson(row.carried_json),
    };
  }
  return {
    month,
    status: "open",
    reopenedAt: row?.reopened_at || null,
    previousClosedAt: row?.closed_at || null,
    nextMonth: addMonths(month, 1),
    preview: getMonthClosurePreview(month),
  };
}

export function closeMonth(month, input = {}) {
  assertMonth(month);
  if (isMonthClosed(month)) throw new Error("Este mês já está fechado.");
  const preview = getMonthClosurePreview(month);
  if (preview.pendingCount > 0 && input.confirmPending !== true) {
    throw new Error("Confirme que revisou as pendências antes de fechar o mês.");
  }

  const dashboard = buildDashboardLive(month);
  const nextMonth = addMonths(month, 1);
  const closedAt = new Date().toISOString();
  const summary = {
    totalIncome: Number(dashboard.budget.totalIncome),
    totalExpenses: Number(dashboard.budget.totalExpenses),
    projectedSavings: Number(dashboard.budget.projectedSavings),
    savingsTarget: Number(dashboard.budget.savingsTarget),
    actualSavingsMovement: Number(dashboard.budget.actualSavingsMovement),
    savingsTotal: Number(dashboard.savings.total),
    preview,
  };
  const carried = { expenses: [], incomes: [] };
  const currentSettings = getMonthSettings(month);

  db.exec("BEGIN");
  try {
    const freezeOccurrence = db.prepare(`
      INSERT INTO expense_occurrences (expense_id, month, actual_amount, status, paid_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(expense_id, month) DO UPDATE SET
        actual_amount = excluded.actual_amount,
        status = excluded.status,
        paid_at = excluded.paid_at
    `);
    for (const expense of dashboard.expenses) {
      freezeOccurrence.run(expense.id, month, Number(expense.amount), expense.status, expense.paid_at || null);
    }

    db.prepare(`
      INSERT OR IGNORE INTO month_settings (month, salary, net_salary, savings_target, card_limit, notes)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(nextMonth, currentSettings.salary, currentSettings.net_salary, currentSettings.savings_target, currentSettings.card_limit, currentSettings.notes || "");

    if (input.carryPending === true) {
      const insertExpense = db.prepare(`
        INSERT INTO expenses (
          description, category_id, kind, amount, payment_method, start_month,
          end_month, installment_count, reimbursable, notes, source
        ) VALUES (?, ?, 'one_time', ?, ?, ?, NULL, NULL, ?, ?, ?)
      `);
      for (const expense of dashboard.expenses.filter((item) => item.kind === "one_time" && item.status !== "paid")) {
        const source = `Transferido do fechamento ${month} · gasto ${expense.id}`;
        const existing = db.prepare("SELECT id FROM expenses WHERE source = ? LIMIT 1").get(source);
        if (existing) continue;
        const result = insertExpense.run(
          expense.description,
          expense.category_id,
          Number(expense.amount),
          expense.payment_method,
          nextMonth,
          expense.reimbursable ? 1 : 0,
          expense.notes || "",
          source,
        );
        carried.expenses.push({ id: Number(result.lastInsertRowid), description: expense.description, amount: Number(expense.amount) });
      }

      const insertIncome = db.prepare(`
        INSERT INTO incomes (description, amount, date, kind, status, destination_account_id, source)
        VALUES (?, ?, ?, ?, 'planned', ?, ?)
      `);
      for (const income of dashboard.incomes.filter((item) => item.status !== "received")) {
        const source = `Transferido do fechamento ${month} · entrada ${income.id}`;
        const existing = db.prepare("SELECT id FROM incomes WHERE source = ? LIMIT 1").get(source);
        if (existing) continue;
        const result = insertIncome.run(
          income.description,
          Number(income.amount),
          `${nextMonth}-01`,
          income.kind,
          income.destination_account_id || null,
          source,
        );
        carried.incomes.push({ id: Number(result.lastInsertRowid), description: income.description, amount: Number(income.amount) });
      }
    }

    db.prepare(`
      INSERT INTO month_closures (
        month, status, closed_at, reopened_at, next_month, summary_json, snapshot_json, carried_json
      ) VALUES (?, 'closed', ?, NULL, ?, ?, ?, ?)
      ON CONFLICT(month) DO UPDATE SET
        status = 'closed', closed_at = excluded.closed_at, reopened_at = NULL,
        next_month = excluded.next_month, summary_json = excluded.summary_json,
        snapshot_json = excluded.snapshot_json, carried_json = excluded.carried_json
    `).run(
      month,
      closedAt,
      nextMonth,
      JSON.stringify(summary),
      JSON.stringify(dashboard),
      JSON.stringify(carried),
    );
    assertClosedInvoicesUnchanged();
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  return { ...getMonthLifecycle(month), nextMonth };
}

export function reopenMonth(month) {
  assertMonth(month);
  const row = closureRow(month);
  if (!row || row.status !== "closed") throw new Error("Este mês não está fechado.");
  db.prepare(`
    UPDATE month_closures SET status = 'reopened', reopened_at = ? WHERE month = ?
  `).run(new Date().toISOString(), month);
  return getMonthLifecycle(month);
}

export function createDatabaseBackup() {
  const backupDir = path.join(path.dirname(databasePath), "backups");
  fs.mkdirSync(backupDir, { recursive: true });
  const timestamp = new Date().toISOString().replaceAll(":", "-").replaceAll(".", "-");
  const filename = `finance-backup-${timestamp}.db`;
  const destination = path.join(backupDir, filename);
  db.exec("PRAGMA wal_checkpoint(FULL)");
  db.exec(`VACUUM INTO '${destination.replaceAll("'", "''")}'`);
  return { filename, path: destination, createdAt: new Date().toISOString() };
}

export function listDatabaseBackups() {
  const backupDir = path.join(path.dirname(databasePath), "backups");
  if (!fs.existsSync(backupDir)) return [];
  return fs.readdirSync(backupDir)
    .filter((name) => name.endsWith(".db"))
    .map((name) => {
      const fullPath = path.join(backupDir, name);
      const stats = fs.statSync(fullPath);
      return { filename: name, path: fullPath, size: stats.size, createdAt: stats.mtime.toISOString() };
    })
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

function monthlyReimbursements(month, people, incomes) {
  const incomeIds = new Set(incomes.map((income) => income.id));
  let pendingCents = 0;
  let receivedCents = 0;
  for (const person of people) {
    for (const receivable of person.receivables) {
      // Independent debts in Pessoas remain outside the monthly budget.
      if (!receivable.linked_expense_id) continue;
      for (const installment of receivable.installments) {
        let paidThroughMonth = 0;
        for (const payment of installment.payments) {
          const paymentMonth = payment.date.slice(0, 7);
          const amount = Math.round(Number(payment.amount) * 100);
          if (paymentMonth <= month) paidThroughMonth += amount;
          if (paymentMonth === month && !incomeIds.has(payment.income_id)) {
            receivedCents += amount;
          }
        }
        if (installment.due_month === month) {
          // A future-dated receipt must not erase an earlier month's forecast.
          pendingCents += Math.max(0, Math.round(Number(installment.amount) * 100) - paidThroughMonth);
        }
      }
    }
  }
  return { pendingReimbursements: pendingCents / 100, receivedReimbursements: receivedCents / 100 };
}

function monthSnapshot(month, people) {
  const closed = closedDashboardSnapshot(month);
  if (closed) return {
    month, income: closed.budget.totalIncome, expenses: closed.budget.totalExpenses,
    projectedSavings: closed.budget.projectedSavings,
  };
  const settings = getMonthSettings(month);
  const expenses = listExpensesForMonth(month);
  const incomes = listIncomes(month);
  const expenseTotal = budgetExpenseTotal(expenses);
  const incomeTotal = incomes.reduce((sum, item) => sum + Number(item.amount), 0);
  const budget = calculateMonthlyBudget({
    salary: settings.net_salary ?? settings.salary,
    additionalIncome: incomeTotal,
    ...monthlyReimbursements(month, people, incomes),
    expenses: expenseTotal,
    savingsTarget: settings.savings_target,
  });
  return { month, income: budget.totalIncome, expenses: expenseTotal, projectedSavings: budget.projectedSavings };
}

function buildDashboardLive(month) {
  assertMonth(month);
  const settings = getMonthSettings(month);
  const expenses = listExpensesForMonth(month);
  const incomes = listIncomes(month);
  const accounts = listSavingsAccounts(month);
  const people = listPeople();
  const goal = getGoal(month);
  const expenseTotal = budgetExpenseTotal(expenses);
  const additionalIncome = incomes.reduce((sum, item) => sum + Number(item.amount), 0);
  const actualSavingsMovement = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) AS total
    FROM savings_movements
    WHERE substr(date, 1, 7) = ? AND kind != 'adjustment'
  `).get(month).total;
  const budget = calculateMonthlyBudget({
    salary: settings.net_salary ?? settings.salary,
    additionalIncome,
    ...monthlyReimbursements(month, people, incomes),
    expenses: expenseTotal,
    savingsTarget: settings.savings_target,
    actualSavingsMovement,
  });
  const selectedCard = getAppConfig().default_payment_method || "Cartão";
  const cardExpenses = expenses
    .filter((expense) => expense.payment_method === selectedCard);
  const cardProjected = cardExpenses
    .reduce((sum, expense) => sum + Number(expense.amount), 0);
  const cardPosted = cardExpenses
    .filter((expense) => expense.status === "paid")
    .reduce((sum, expense) => sum + Number(expense.amount), 0);
  const cardLimit = Number(settings.card_limit);
  const outstandingReceivables = people.reduce((sum, person) => sum + Number(person.outstanding), 0);
  const dueThisMonth = people.reduce((sum, person) => sum + person.receivables.reduce(
    (personSum, receivable) => personSum + receivable.installments
      .filter((installment) => installment.due_month === month)
      .reduce((installmentSum, installment) => installmentSum + installment.outstanding, 0),
    0,
  ), 0);
  const outlook = Array.from({ length: 6 }, (_, index) => monthSnapshot(addMonths(month, index), people));

  return {
    month,
    settings,
    budget,
    card: {
      name: selectedCard,
      posted: cardPosted,
      pending: cardProjected - cardPosted,
      projected: cardProjected,
      limit: cardLimit,
      available: cardLimit - cardPosted,
      projectedAvailable: cardLimit - cardProjected,
      progress: cardLimit > 0 ? cardPosted / cardLimit : 0,
    },
    savings: {
      accounts,
      investments: listInvestments(month),
      total: accounts.reduce((sum, account) => sum + Number(account.balance), 0)
        + listInvestments(month).reduce((sum, item) => sum + item.value, 0),
    },
    receivables: {
      outstanding: outstandingReceivables,
      dueThisMonth,
    },
    expenses,
    incomes,
    categories: groupByCategory(expenses),
    goal,
    outlook,
    sources: [],
  };
}

export function getDashboard(month) {
  assertMonth(month);
  const snapshot = closedDashboardSnapshot(month);
  if (snapshot) return { ...snapshot, closure: getMonthLifecycle(month) };
  return { ...buildDashboardLive(month), closure: null };
}

export function getBootstrap(month) {
  return {
    investments: listInvestments(month),
    paymentLedger: getPaymentLedger(month),
    config: getAppConfig(),
    movementPresets: listMovementPresets(),
    categories: listCategories(),
    expenseTemplates: listExpenseTemplates(),
    people: listPeople(),
    accounts: listSavingsAccounts(month),
    savingsMovements: listAllSavingsMovements(100, month),
    goal: getGoal(month),
    goalHistory: getGoalHistory(250, month),
    monthLifecycle: getMonthLifecycle(month),
    backups: listDatabaseBackups(),
    dashboard: getDashboard(month),
  };
}

const cents = value => Math.round(Number(value) * 100);
const cardMethod = method => !['conta', 'dinheiro', 'folha'].includes(String(method).trim().toLocaleLowerCase('pt-BR'));

export function getPaymentLedger(startMonth) {
  assertMonth(startMonth);
  const months = Array.from({ length: 6 }, (_, index) => addMonths(startMonth, index));
  const rows = new Map();
  for (const month of months) {
    for (const expense of listExpensesForMonth(month)) {
      if (isPayrollDeduction(expense)) continue;
      const card = cardMethod(expense.payment_method);
      const key = card ? `card:${expense.payment_method}` : `expense:${expense.id}`;
      if (!rows.has(key)) rows.set(key, { key, card, expenseId: card ? null : expense.id,
        name: card ? expense.payment_method : expense.description, cells: {} });
      const row = rows.get(key);
      const cell = row.cells[month] ||= { total: 0, posted: 0, paid: 0, closed: isMonthClosed(month) };
      cell.total = (cents(cell.total) + cents(expense.amount)) / 100;
      if (expense.status === 'paid') cell.posted = (cents(cell.posted) + cents(expense.amount)) / 100;
    }
    // Keep payments/closures visible even if an open invoice's purchases change.
    const cards = db.prepare('SELECT card FROM invoice_payments WHERE month = ? UNION SELECT card FROM invoice_closures WHERE month = ?').all(month, month);
    for (const { card } of cards) {
      const key = `card:${card}`;
      if (!rows.has(key)) rows.set(key, { key, card: true, expenseId: null, name: card, cells: {} });
      rows.get(key).cells[month] ||= { total: 0, posted: 0, paid: 0, closed: isMonthClosed(month) };
    }
    for (const row of rows.values()) {
      const cell = row.cells[month];
      if (!cell) continue;
      cell.paid = row.card ? Number(db.prepare('SELECT amount FROM invoice_payments WHERE card=? AND month=?').get(row.name, month)?.amount || 0) : cell.posted;
      cell.pending = Math.max(0, cents(cell.total) - cents(cell.paid)) / 100;
      cell.settled = cell.paid > 0 && cell.pending === 0;
      cell.credit = Math.max(0, cents(cell.paid) - cents(cell.total)) / 100;
      cell.invoiceClosed = row.card && Boolean(db.prepare('SELECT 1 FROM invoice_closures WHERE card = ? AND month = ?').get(row.name, month));
    }
  }
  const totals = Object.fromEntries(months.map(month => [month, Object.fromEntries(['total', 'paid', 'pending', 'credit'].map(field => [field,
    [...rows.values()].reduce((sum, row) => sum + cents(row.cells[month]?.[field] || 0), 0) / 100,
  ]))]));
  return { months, totals, rows: [...rows.values()].sort((a, b) => Number(b.card) - Number(a.card) || a.name.localeCompare(b.name, 'pt-BR')) };
}

export function setLedgerPayment(input) {
  assertPortfolioMonthOpen(input.month);
  const row = getPaymentLedger(input.month).rows.find(row => row.key === input.key);
  const cell = row?.cells[input.month];
  if (!cell || cents(input.expectedTotal) !== cents(cell.total)) throw new Error('O valor mudou. Atualize a tela e confira novamente.');
  const mode = input.mode || (input.paid === true ? 'full' : input.paid === false ? 'clear' : null);
  if (!['full', 'add', 'set', 'clear'].includes(mode)) throw new Error('Escolha pagamento integral, parcial ou correção.');
  if (input.mode && (input.expectedPaid == null || cents(input.expectedPaid) !== cents(cell.paid))) throw new Error('O valor já pago mudou. Atualize a tela e confira novamente.');
  if (row.card) {
    let amount;
    if (mode === 'full') {
      if (cell.credit > 0) throw new Error('Há crédito neste cartão. Use Corrigir total já pago para ajustar o valor.');
      amount = cell.total;
    } else if (mode === 'clear') amount = 0;
    else {
      if (input.amount === '' || input.amount == null) throw new Error('Informe o valor pago.');
      const value = number(input.amount, 'Valor pago');
      if (Math.abs(value * 100 - cents(value)) > .00001) throw new Error('Use no máximo duas casas decimais.');
      if (mode === 'add' && value <= 0) throw new Error('O pagamento parcial deve ser maior que zero.');
      amount = (mode === 'add' ? cents(cell.paid) : 0) + cents(value);
      if (amount > cents(cell.total)) throw new Error('O pagamento ultrapassa o valor restante da fatura.');
      amount /= 100;
    }
    db.prepare(`INSERT INTO invoice_payments(card, month, amount, paid_at) VALUES(?, ?, ?, ?)
      ON CONFLICT(card, month) DO UPDATE SET amount=excluded.amount, paid_at=excluded.paid_at`)
      .run(row.name, input.month, amount, amount > 0 ? new Date().toISOString() : null);
  } else {
    if (!['full', 'clear'].includes(mode)) throw new Error('Pagamento parcial está disponível para faturas de cartão.');
    setExpenseStatus(row.expenseId, input.month, mode === 'full' ? 'paid' : 'planned', null, cell.total);
  }
  return getPaymentLedger(input.month);
}

export function setInvoiceClosure(input) {
  assertPortfolioMonthOpen(input.month);
  if (typeof input.closed !== 'boolean') throw new Error('Informe se a fatura está fechada.');
  const row = getPaymentLedger(input.month).rows.find(row => row.key === input.key);
  const cell = row?.cells[input.month];
  if (!row?.card || !cell) throw new Error('Fatura não encontrada.');
  if (cents(input.expectedTotal) !== cents(cell.total)) throw new Error('O valor mudou. Atualize a tela e confira novamente.');
  if (input.closed) {
    // Closing billing never marks the invoice as paid.
    db.prepare('INSERT OR IGNORE INTO invoice_closures(card, month, closed_at, items_json) VALUES (?, ?, ?, ?)')
      .run(row.name, input.month, new Date().toISOString(), JSON.stringify(invoiceItems(row.name, input.month)));
  } else {
    db.prepare('DELETE FROM invoice_closures WHERE card = ? AND month = ?').run(row.name, input.month);
  }
  return getPaymentLedger(input.month);
}
