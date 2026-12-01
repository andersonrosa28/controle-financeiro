import { createHash } from 'node:crypto';
import { db } from './database.js';
import { addMonths, assertMonth } from './finance.js';
import { createExpense, listExpensesForMonth, isMonthClosed, setExpenseStatus } from './repository.js';

db.exec(`CREATE TABLE IF NOT EXISTS statement_import_batches (
  id TEXT PRIMARY KEY, payload_hash TEXT NOT NULL, result_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`);

export function reviewStatementRows(rows) {
  const months = new Map();
  return rows.map(row => {
    const month = assertMonth(row.startMonth);
    if (!months.has(month)) months.set(month, listExpensesForMonth(month));
    // This is only a manual selector, never a similarity/duplicate warning.
    const existingExpenses = months.get(month)
      .filter(item => item.payment_method === row.paymentMethod && item.status !== 'paid')
      .map(item => ({ id: item.id, description: item.description, amount: item.amount, payment_method: item.payment_method, month }));
    return { ...row, existingExpenses };
  });
}

export function commitStatementImport(input) {
  if (!/^[a-zA-Z0-9-]{16,80}$/.test(input.batchId || '')) throw new Error('Identificador de revisão inválido.');
  if (!Array.isArray(input.rows) || !input.rows.length || input.rows.length > 150) throw new Error('Selecione de 1 a 150 gastos.');
  const hash = createHash('sha256').update(JSON.stringify(input.rows)).digest('hex');
  const previous = db.prepare('SELECT * FROM statement_import_batches WHERE id = ?').get(input.batchId);
  if (previous) {
    if (previous.payload_hash !== hash) throw new Error('Esta revisão já foi importada. Abra uma nova importação.');
    return JSON.parse(previous.result_json);
  }
  const result = { created: 0, confirmed: 0, ids: [] };
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const row of input.rows) {
      const month = assertMonth(row.startMonth);
      if (isMonthClosed(month)) throw new Error(`O mês ${month} está fechado.`);
      if (!['new', 'confirm'].includes(row.action)) throw new Error('Ação inválida na revisão.');
      const amount = Number(row.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.00001) throw new Error('Revise os valores: use números positivos com até dois decimais.');
      if (!String(row.description || '').trim() || String(row.description).length > 300) throw new Error('Revise a descrição do gasto.');
      if (!String(row.paymentMethod || '').trim() || String(row.paymentMethod).length > 80) throw new Error('Selecione o cartão.');
      if (row.action === 'confirm') {
        const existing = listExpensesForMonth(month).find(item => item.id === Number(row.existingId));
        if (!existing || existing.payment_method !== row.paymentMethod) throw new Error('O lançamento escolhido não está neste cartão/mês. Revise a seleção.');
        // Never silently overwrite a prior confirmation or actual amount.
        if (existing.status === 'paid') throw new Error(`“${existing.description}” já está na fatura. Ignore este item.`);
        if (Math.round(existing.amount * 100) !== Math.round(amount * 100)) throw new Error('O valor difere do lançamento existente. Corrija-o em Editar antes de confirmar.');
        setExpenseStatus(existing.id, month, 'paid', `${month}-01`, amount);
        result.confirmed++; result.ids.push(existing.id); continue;
      }
      if (!['paid', 'planned'].includes(row.status)) throw new Error('Status inválido.');
      const count = row.kind === 'installment' ? Number(row.installmentCount) : 1;
      if (!Number.isInteger(count) || count < 1 || count > 240) throw new Error('Use de 1 a 240 parcelas restantes, incluindo este mês.');
      const endMonth = row.kind === 'fixed' && row.endMonth ? assertMonth(row.endMonth) : null;
      if (endMonth && endMonth < month) throw new Error('O mês final não pode vir antes do inicial.');
      const end = row.kind === 'installment' ? addMonths(month, count - 1) : endMonth || (row.kind === 'one_time' ? month : null);
      const futureClosed = db.prepare("SELECT month FROM month_closures WHERE status = 'closed' AND month >= ? AND (? IS NULL OR month <= ?) LIMIT 1").get(month, end, end);
      if (futureClosed) throw new Error(`Este gasto alcança o mês fechado ${futureClosed.month}. Ajuste o período.`);
      const expense = createExpense({ ...row, amount, endMonth, installmentCount: count, reimbursable: false });
      db.prepare("UPDATE expenses SET source = 'Importação de gastos (revisada)' WHERE id = ?").run(expense.id);
      if (row.personName?.trim()) {
        const name = row.personName.trim();
        if (name.length > 100) throw new Error('Nome da pessoa muito longo.');
        let person = db.prepare('SELECT id FROM people WHERE lower(name) = lower(?)').get(name);
        if (!person) person = { id: Number(db.prepare('INSERT INTO people (name) VALUES (?)').run(name).lastInsertRowid) };
        const receivable = db.prepare('INSERT INTO receivables (person_id, description, total_amount, linked_expense_id, notes) VALUES (?, ?, ?, ?, ?)')
          .run(person.id, row.description, amount * count, expense.id, 'Vínculo autorizado na revisão da fatura.');
        for (let i = 0; i < count; i++) db.prepare('INSERT INTO receivable_installments (receivable_id, due_month, amount) VALUES (?, ?, ?)').run(Number(receivable.lastInsertRowid), addMonths(month, i), amount);
        db.prepare('UPDATE expenses SET reimbursable = 1 WHERE id = ?').run(expense.id);
      }
      result.created++; result.ids.push(expense.id);
    }
    db.prepare('INSERT INTO statement_import_batches (id, payload_hash, result_json) VALUES (?, ?, ?)').run(input.batchId, hash, JSON.stringify(result));
    db.exec('COMMIT');
    return result;
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
