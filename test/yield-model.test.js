import test from 'node:test';
import assert from 'node:assert/strict';
import { cdiMonthlyRate, estimateHolding, summarizeYield, portfolioInterest } from '../src/yield-model.js';
import { projectGoal } from '../src/finance.js';
import { projectionRows } from '../public/goal-model.js';
const config = { annual_rate: .12, new_money_percent: 100 };
const rule = { cdi_percent: 120, cap_amount: 10000, overflow_percent: 100, after_percent: 100 };
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
test('CDI compounds daily and tier cap only boosts eligible balance', () => {
 near(cdiMonthlyRate(.12), 1.12 ** (1/12) - 1);
 const r = estimateHolding(25000, rule, .12, '2030-12');
 near(r.income, 10000 * cdiMonthlyRate(.12,120) + 15000 * cdiMonthlyRate(.12));
 near(estimateHolding(5000,rule,.12,'2030-12').income,5000*cdiMonthlyRate(.12,120));
 near(estimateHolding(0,rule,.12,'2030-12').income,0);
});
test('uncapped CDB uses full balance until maturity month then reinvestment assumption', () => {
 const cdb = { ...rule, cdi_percent:130, cap_amount:null, maturity_month:'2031-02' };
 near(estimateHolding(20000,cdb,.12,'2031-02').income,20000*cdiMonthlyRate(.12,130));
 near(estimateHolding(20000,cdb,.12,'2031-03').income,20000*cdiMonthlyRate(.12,100));
});
test('weighted portfolio includes unconfigured holdings without fabricating yield', () => {
 const r=summarizeYield([{name:'Reserva',balance:25000,rule},{name:'Ação',balance:5000,rule:null}],config,'2030-12');
 near(r.monthlyRate,r.income/30000); assert.equal(r.unconfiguredBalance,5000);
 assert.equal(summarizeYield([],config,'2030-12').monthlyRate,0);
 assert.equal(summarizeYield([{balance:100,rule}],{...config,annual_rate:null},'2030-12').income,0);
});
test('projection compounds each tier, new money separately, and matches analytic rows', () => {
 const holdings=[{balance:10000,rule}];
 const p=projectGoal({startingBalance:10000,targetAmount:1e6,monthlyContribution:200,monthlyRate:0,
   startMonth:'2030-12',maxMonths:3,events:[{month:'2030-12',amount:500}],interestForMonth:portfolioInterest(holdings,config)});
 const rows=projectionRows(p.series);
 const firstInterest=10000*cdiMonthlyRate(.12,120)+500*cdiMonthlyRate(.12,100);
 near(rows[1].interest,firstInterest); near(rows[0].closing,10500);
 const secondInterest=10000*cdiMonthlyRate(.12,120)+(firstInterest+700)*cdiMonthlyRate(.12,100);
 near(rows[2].interest,secondInterest);
 assert.equal(holdings[0].balance,10000);
 for(const row of rows) near(row.opening+row.interest+row.extra+row.contribution,row.closing);
});
