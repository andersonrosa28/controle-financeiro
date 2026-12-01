import test from 'node:test';
import assert from 'node:assert/strict';
import { projectGoal } from '../src/finance.js';
import { projectionRows } from '../public/goal-model.js';
const settings = { startingBalance: 1000, targetAmount: 100000, monthlyContribution: 200, monthlyRate: .01, startMonth: '2030-12', maxMonths: 2 };

test('reference-month total includes regular contribution once and independent extras', () => {
  const projection = projectGoal({ ...settings, events: [
    { month: '2030-12', planned_total: 2000, amount: 1800, status: 'planned' },
    { month: '2030-12', amount: 500, status: 'planned' },
  ] });
  const rows = projectionRows(projection.series);
  assert.deepEqual(rows[0], { month: '2030-12', opening: 1000, contribution: 200, extra: 2300, interest: 0, closing: 3500, initial: true });
  assert.equal(rows[1].opening, 3500);
  assert.equal(rows[1].interest, 35);
  assert.equal(rows[1].closing, 3735);
  for (const [index, row] of rows.entries()) {
    assert.equal(row.closing, projection.series[index].balance);
    assert.ok(Math.abs(row.opening + row.contribution + row.extra + row.interest - row.closing) < 1e-8);
  }
});

test('switching from previous month to event month never drops the pending event', () => {
  const events = [{ month: '2030-12', amount: 500 }];
  const previous = projectGoal({ ...settings, startMonth: '2030-11', monthlyContribution: 0, monthlyRate: 0, events });
  const reference = projectGoal({ ...settings, monthlyContribution: 0, monthlyRate: 0, events });
  assert.equal(previous.series[1].balance, 1500);
  assert.equal(reference.series[0].balance, 1500);
});

test('reference only adds explicit pending events, not paid or past events or implicit monthly yield', () => {
  const projection = projectGoal({ ...settings, events: [
    { month: '2030-11', amount: 500 },
    { month: '2030-12', amount: 700, status: 'received' },
    { month: '2030-12', amount: 300 },
  ] });
  assert.equal(projection.series[0].balance, 1300);
  assert.equal(projection.series[0].contribution, 0);
  assert.equal(projectGoal(settings).series[0].balance, 1000);
});

test('total smaller than monthly contribution is not exceeded; goal can be reached in reference month', () => {
  const projection = projectGoal({ ...settings, targetAmount: 1100, events: [{ month: '2030-12', planned_total: 100 }] });
  assert.equal(projection.months, 0);
  assert.equal(projection.projectedMonth, '2030-12');
  assert.equal(projection.series[0].balance, 1100);
  assert.equal(projection.series[0].contribution, 100);
  assert.equal(projection.series[0].extra, 0);
});
