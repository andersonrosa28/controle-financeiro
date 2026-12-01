import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'meu-caixa-public-test-'));
process.env.FINANCE_DB_PATH = path.join(temp, 'test.db');
const { db } = await import('../src/database.js');
const r = await import('../src/repository.js');
const p = await import('../src/portfolio.js');
const { commitStatementImport } = await import('../src/statement-import.js');
const month = '2030-01';

test('instalação pública e fluxos com dados inteiramente fictícios', async t => {
  try {
    await t.test('todas as tabelas financeiras começam vazias', () => {
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
      for (const { name } of tables) {
        if (['categories', 'app_settings', 'financial_goals'].includes(name)) continue;
        assert.equal(db.prepare(`SELECT count(*) AS count FROM ${name}`).get().count, 0, name);
      }
      assert.equal(r.getGoal(month).target_amount, 10000);
      assert.equal(r.getGoal(month).monthly_contribution, 0);
      assert.equal(r.getGoal(month).monthly_rate, 0);
      assert.equal(r.getGoal(month).events.length, 0);
      assert.equal(r.getDashboard(month).budget.totalIncome, 0);
      assert.equal(r.getBootstrap(month).people.length, 0);
    });
    const categoryId = r.listCategories()[0].id;
    let expense, person, account;
    await t.test('salário e cartão definidos pelo novo usuário', () => {
      r.updateMonthSettings(month, { salary: 5000, netSalary: 4000, savingsTarget: 500 });
      r.updateAppConfig({ defaultPaymentMethod: 'Cartão Teste' });
      expense = r.createExpense({ description: 'Compra fictícia', categoryId, kind: 'installment', amount: 200, installmentCount: 3, startMonth: month, paymentMethod: 'Cartão Teste', status: 'paid' });
      assert.equal(r.getDashboard(month).budget.availableToSpend, 3300);
      assert.equal(r.getDashboard(month).card.name, 'Cartão Teste');
      assert.equal(r.listExpensesForMonth('2030-03')[0].amount, 200);
      assert.equal(r.listExpensesForMonth('2030-04').length, 0);
    });
    await t.test('pessoa e reembolso vinculado ajustam o orçamento sem duplicar gasto', () => {
      person = r.createPerson({ name: 'Pessoa de teste' });
      r.linkExpenseToPerson(expense.id, { personId: person.id, installmentAmount: 50, installmentCount: 3, startMonth: month });
      assert.equal(r.getDashboard(month).budget.pendingReimbursements, 50);
      assert.equal(r.getDashboard(month).budget.availableToSpend, 3350);
      r.setPersonVisibility(person.id, true);
      assert.equal(r.listPeople()[0].hidden, 1);
      r.setPersonVisibility(person.id, false);
    });
    await t.test('pagamento parcial preserva gasto integral e não cria entrada', () => {
      const key = 'card:Cartão Teste';
      const ledger = r.setLedgerPayment({ key, month, mode: 'add', amount: 75, expectedTotal: 200, expectedPaid: 0 });
      assert.equal(ledger.totals[month].total, 200);
      assert.equal(ledger.totals[month].paid, 75);
      assert.equal(ledger.totals[month].pending, 125);
      assert.equal(r.listIncomes(month).length, 0);
    });
    await t.test('fechar fatura impede novas compras mas permite quitar o restante', () => {
      const key = 'card:Cartão Teste';
      r.setInvoiceClosure({ key, month, closed: true, expectedTotal: 200 });
      assert.throws(() => r.createExpense({ description: 'Bloqueada', categoryId, kind: 'one_time', amount: 10, startMonth: month, paymentMethod: 'Cartão Teste' }), /fechad/i);
      const ledger = r.setLedgerPayment({ key, month, mode: 'full', expectedTotal: 200, expectedPaid: 75 });
      assert.equal(ledger.totals[month].pending, 0);
      r.setInvoiceClosure({ key, month, closed: false, expectedTotal: 200 });
    });
    await t.test('caixinha e investimento entram no patrimônio sem seed pessoal', () => {
      account = r.createSavingsAccount({ name: 'Reserva de teste', institution: 'Instituição fictícia', openingBalance: 100 });
      p.createInvestment({ name: 'Ativo fictício', institution: 'Instituição fictícia', type: 'fixed', value: 200, month });
      assert.equal(r.getDashboard(month).savings.total, 300);
    });
    await t.test('aporte futuro altera a projeção sem alterar saldo real', () => {
      r.updateGoal({ targetAmount: 1000, monthlyContribution: 100, monthlyRate: 0 }, month);
      r.createGoalEvent({ description: 'Extra fictício', amount: 400, month: '2030-02' }, month);
      const goal = r.getGoal(month);
      assert.equal(goal.projection.series.find(row => row.month === '2030-02').balance, 800);
      assert.equal(r.getDashboard(month).savings.total, 300);
    });
    await t.test('importação aceita compras iguais e repetir a mesma confirmação é idempotente', () => {
      const row = { action: 'new', description: 'Transporte fictício', amount: 20, categoryId, paymentMethod: 'Cartão Teste', startMonth: month, kind: 'one_time', status: 'paid' };
      const input = { batchId: 'public-test-batch-0001', rows: [row, row] };
      const result = commitStatementImport(input);
      assert.equal(result.created, 2);
      assert.deepEqual(commitStatementImport(input), result);
      assert.equal(r.listExpensesForMonth(month).filter(item => item.description === row.description).length, 2);
    });
    await t.test('backup consistente e reabertura preservam registros', () => {
      const backup = r.createDatabaseBackup();
      assert.ok(backup.filename.endsWith('.db'));
      const before = db.prepare('SELECT count(*) AS count FROM expenses').get().count;
      const probe = spawnSync(process.execPath, ['--input-type=module', '-e', "const {db}=await import('./src/database.js'); console.log(JSON.stringify({ ...db.prepare('SELECT count(*) AS count FROM expenses').get(), ...db.prepare('SELECT target_amount FROM financial_goals WHERE active=1').get() })); db.close();"], { cwd: new URL('..', import.meta.url), env: process.env, encoding: 'utf8' });
      assert.equal(probe.status, 0, probe.stderr);
      assert.equal(JSON.parse(probe.stdout).count, before);
      assert.equal(JSON.parse(probe.stdout).target_amount, 1000);
      assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    });
  } finally { db.close(); fs.rmSync(temp, { recursive: true, force: true }); }
});
