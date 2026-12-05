import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlyYieldSeries, summarizeYield, estimateHolding } from '../src/yield-model.js';
import { yieldChart } from '../public/yield-view.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
const config={annual_rate:.12,new_money_percent:100};
const capped={cdi_percent:120,cap_amount:10000,overflow_percent:100,after_percent:100};
test('monthly chart sums income only, compounds each holding and preserves inputs',()=>{
 const holdings=[{name:'Reserva',balance:10000,rule:capped},{name:'Sem taxa',balance:5000,rule:null}];
 const before=structuredClone(holdings);
 const rows=monthlyYieldSeries(holdings,config,'2030-12',12);
 assert.equal(rows.length,12);assert.equal(rows[1].month,'2031-01');assert.equal(rows.at(-1).month,'2031-11');
 near(rows[0].income,summarizeYield(holdings,config,'2030-12').income);
 near(rows[1].income,estimateHolding(10000+rows[0].income,capped,.12,'2031-01').income);
 near(rows.at(-1).accumulated,rows.reduce((sum,row)=>sum+row.income,0));
 assert.ok(rows.every(row=>row.income<1000));assert.deepEqual(holdings,before);
 // Goal monthly contribution, target, manual rate and planned events are not inputs.
 near(monthlyYieldSeries(holdings,{...config,new_money_percent:900},'2030-12')[1].income,rows[1].income);
});
test('CDB switches after maturity month, including reinvested income',()=>{
 const rule={...capped,cap_amount:null,cdi_percent:130,maturity_month:'2031-02'};
 const rows=monthlyYieldSeries([{balance:20000,rule}],config,'2031-02',2);
 near(rows[0].income,estimateHolding(20000,rule,.12,'2031-02').income);
 near(rows[1].income,estimateHolding(20000+rows[0].income,rule,.12,'2031-03').income);
 assert.ok(rows[1].income<rows[0].income);
});
test('missing CDI is unavailable, zero yield is zero, privacy removes chart geometry and amounts',()=>{
 assert.deepEqual(monthlyYieldSeries([],{annual_rate:null},'2030-12'),[]);
 assert.ok(monthlyYieldSeries([{balance:20000,rule:capped}],{annual_rate:0},'2030-12').every(r=>r.income===0));
 assert.throws(()=>monthlyYieldSeries([],config,'2030-13'));
 const report=summarizeYield([{balance:20000,rule:capped}],config,'2030-12');
 const hidden=yieldChart(report,'2030-12',()=> 'R$ ••••',String,true);
 assert.ok(hidden.includes('Rendimentos ocultos'));assert.ok(!hidden.includes('--bar-height'));assert.ok(!hidden.includes('yield-bar-value'));
 const visible=yieldChart(report,'2030-12',value=>value.toFixed(2),String);
 assert.equal((visible.match(/class="yield-month"/g)||[]).length,12);
});
