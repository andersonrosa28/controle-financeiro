import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'receivable-delete-'));
process.env.FINANCE_DB_PATH=path.join(dir,'test.db');
const {db}=await import('../src/database.js');
const r=await import('../src/repository.js');
after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true});});
let sequence=0;
function fixture({payment=false}={}) {
 const person=r.createPerson({name:`Pessoa fictícia ${++sequence}`});
 const category=db.prepare('SELECT id FROM categories LIMIT 1').get().id;
 const expense=Number(db.prepare("INSERT INTO expenses(description,category_id,kind,amount,start_month) VALUES ('Gasto fictício',?,'one_time',100,'2030-01')").run(category).lastInsertRowid);
 const account=r.createSavingsAccount({name:`Reserva fictícia ${sequence}`,openingBalance:500});
 const created=r.createReceivable({personId:person.id,description:'Item de teste',installmentCount:2,installmentAmount:100,startMonth:'2030-01',linkedExpenseId:expense});
 const item=created.receivables[0];
 if(payment)r.payReceivableInstallment(item.installments[0].id,{amount:40,date:'2030-01-10',destinationAccountId:account.id,addToMovements:true});
 return {person,expense,account,item};
}
function counts(){return ['receivables','receivable_installments','receivable_payments','incomes','savings_movements'].map(t=>db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n);}
test('delete pending item and installments, retain person/linked expense and create recoverable backup',()=>{
 const f=fixture();const result=r.deleteReceivable(f.item.id);
 assert.ok(fs.existsSync(path.join(dir,'backups',result.backup)));
 assert.equal(db.prepare('SELECT id FROM receivables WHERE id=?').get(f.item.id),undefined);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM receivable_installments WHERE receivable_id=?').get(f.item.id).n,0);
 assert.ok(db.prepare('SELECT id FROM people WHERE id=?').get(f.person.id));
 assert.ok(db.prepare('SELECT id FROM expenses WHERE id=?').get(f.expense));
 assert.equal(r.listPeople().find(p=>p.id===f.person.id).outstanding,0);
 assert.throws(()=>r.deleteReceivable(f.item.id),/não encontrado/);
});
test('delete partial payment reverses only linked income and saving movement',()=>{
 const f=fixture({payment:true});const unrelated=fixture({payment:true});
 const otherBefore=db.prepare('SELECT * FROM receivable_payments WHERE installment_id=?').all(unrelated.item.installments[0].id);
 const before=counts();r.deleteReceivable(f.item.id);const after=counts();
 assert.deepEqual(after,before.map((n,i)=>n-[1,2,1,1,1][i]));
 assert.equal(r.listSavingsAccounts().find(a=>a.id===f.account.id).balance,500);
 assert.equal(r.listSavingsAccounts().find(a=>a.id===unrelated.account.id).balance,540);
 assert.deepEqual(db.prepare('SELECT * FROM receivable_payments WHERE installment_id=?').all(unrelated.item.installments[0].id),otherBefore);
 assert.ok(db.prepare('SELECT id FROM expenses WHERE id=?').get(f.expense));
});
test('closed month blocks entire deletion without partial mutation',()=>{
 const f=fixture({payment:true});const before=counts();
 db.prepare("INSERT INTO month_closures(month,status,next_month,closed_at,summary_json,snapshot_json) VALUES('2030-01','closed','2030-02','2030-01-31','{}','{}')").run();
 assert.throws(()=>r.deleteReceivable(f.item.id),/fechado/);assert.deepEqual(counts(),before);
 db.prepare("DELETE FROM month_closures WHERE month='2030-01'").run();
});
test('transaction rolls back linked reversals on deletion failure',()=>{
 const f=fixture({payment:true});const before=counts();
 db.exec(`CREATE TRIGGER fail_removal BEFORE DELETE ON receivables WHEN OLD.id=${f.item.id} BEGIN SELECT RAISE(ABORT,'test rollback'); END;`);
 assert.throws(()=>r.deleteReceivable(f.item.id),/test rollback/);assert.deepEqual(counts(),before);
 assert.equal(r.listSavingsAccounts().find(a=>a.id===f.account.id).balance,540);
 db.exec('DROP TRIGGER fail_removal');
});
