import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {booking} from '../src/booking.ts';
import {modules,features} from '../src/modules.ts';
import {localize} from '../src/locale.ts';
function setup(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 const schema=readFileSync('src/schema.sql','utf8');
 db.exec(schema);db.exec(schema);
 const start=Date.now()+3600000;
 db.exec(`INSERT INTO accounts VALUES(1,'owner','x','y'),(2,'customer','x','y'),(3,'other','x','y');
 INSERT INTO admins VALUES(3);
 INSERT INTO salons VALUES(1,1,'Néva','Yerevan'),(2,3,'Other','Yerevan');
 INSERT INTO showcases VALUES(1,'',1),(2,'',0);
 INSERT INTO employees VALUES(1,1,'anna','Anna','Hair');
 INSERT INTO openings VALUES(1,1,'Hair','anna',${start},${start+60000},2000),(2,1,'Hair','anna',${start+60000},${start+120000},2000)`);
 const day=new Date(start+14400000).toISOString().slice(0,10);
 const act=(user,module,action,data={})=>modules(db,user,{module,action,day,salon:1,...data});
 const visit=opening=>booking(db,2,'POST','/api/visits',{opening});
 return {db,act,visit};
}
import {operations} from '../src/operations.ts';
import {staff} from '../src/staff.ts';
import {daily} from '../src/automatic.mjs';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('Family batches validate ownership, price and availability atomically',t=>{
 const {db}=setup(t);
 const send=items=>booking(db,2,'POST','/api/visits',{items});
 const a={opening:1,expected:2000},b={opening:2,expected:2000,relative:1};
 operations(db,3,{action:'relative',name:'Other'});
 assert.notEqual(send([a,b])[0],201);
 operations(db,2,{action:'relative',name:'Anna'});
 b.relative=2;
 assert.equal(send([a,{...b,expected:1}])[0],409);
 assert.equal(send([a,a])[0],409);
 assert.equal(db.prepare('select count(*) n from visits').get().n,0);
 assert.equal(send([a,b])[1].ids.length,2);
 assert.equal(booking(db,2,'GET','/api/visits',{})[1][1].person,'Anna');
});
test('Leave blocks available slots and conflicts with pending visits',t=>{
 const {db,visit}=setup(t);
 const {starts,ends}=db.prepare('SELECT * FROM openings WHERE id=1').get();
 const block=()=>operations(db,1,{salon:1,action:'absence',employee:1,starts,ends,kind:'leave'});
 assert.equal(block()[0],200);
 assert.equal(visit(1)[0],409);
 db.exec('INSERT INTO openings SELECT 3,salon,service,master,starts,ends,price FROM openings WHERE id=1');
 assert.equal(db.prepare('SELECT count(*) n FROM openings').get().n,2);
 operations(db,1,{salon:1,action:'removeAbsence',id:1});
 assert.equal(visit(1)[0],201);
 assert.equal(block()[0],409);
});
test('Permission checks, isolated stock, idempotent consumption and analytics',async t=>{
 const {db,visit}=setup(t);
 db.exec("INSERT INTO staff_access VALUES(1,3,'other',NULL,0,0);INSERT INTO services VALUES(1,1,'Hair',2000,5,0)");
 const op=(user,action,b={})=>operations(db,user,{action,salon:1,...b});
 assert.equal(op(3,'overview')[0],403);
 const rights={employee:1,decision:false,finish:false,identity:false,stock:true,stats:false};
 assert.equal(op(3,'rights',rights)[0],403);
 assert.equal(op(1,'rights',rights)[0],200);
 assert.equal(op(3,'overview')[1].analytics,undefined);
 assert.equal(op(3,'material',{name:'Gel',unit:'ml',minimum:2})[0],200);
 assert.equal(op(3,'move',{salon:2,material:1,quantity:9,reason:'test'})[0],403);
 op(3,'move',{material:1,quantity:9,reason:'test'});
 op(1,'recipe',{service:1,material:1,quantity:3});
 visit(1);visit(2);
 const act=async action=>(await staff(db,3,'POST',{visit:1,action},''))[0];
 assert.equal(await act('confirmed'),409);
 db.exec("UPDATE visits SET status='confirmed';UPDATE openings SET starts=starts-7200000,ends=ends-7200000");
 assert.equal((await staff(db,3,'GET',{},''))[1].rows[0].client,null);
 assert.equal(await act('completed'),409);
 op(1,'rights',{...rights,finish:true,stats:true});
 assert.equal(await act('completed'),200);
 assert.equal(await act('completed'),409);
 db.exec("INSERT INTO outcomes VALUES(2,'absent',1)");
 const report=op(3,'overview')[1];
 assert.equal(report.items[0].balance,6);
 assert.equal(report.analytics.total,2000);
 assert.equal(report.analytics.absent,1);
 db.exec('DELETE FROM staff_access');
 assert.equal(op(3,'overview')[0],403);
 assert.equal(db.prepare('SELECT count(*) n FROM permissions').get().n,0);
});
test('Daily snapshot is readable, runs once and keeps manual copies',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'neva-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const db=new DatabaseSync(join(dir,'neva.sqlite'));
 db.exec('CREATE TABLE test AS SELECT 42 AS value');db.close();
 const now=Date.UTC(2026,0,1);
 assert.ok(await daily(dir,now));assert.equal(await daily(dir,now),false);
 const folder=join(dir,'backups');
 writeFileSync(join(folder,'manual.sqlite'),'');
 for(let i=1;i<=14;i++)await daily(dir,now+i*86400000);
 assert.equal(readdirSync(folder).length,15);
 assert.ok(readdirSync(folder).includes('manual.sqlite'));
 const restored=new DatabaseSync(join(folder,'daily-2026-01-15.sqlite'));
 assert.equal(restored.prepare('SELECT value FROM test').get().value,42);restored.close();
});
test('English and Armenian labels preserve search terms and option values across all pages',()=>{
 for(const file of readdirSync('src').filter(f=>f.endsWith('.html'))){
  const source=readFileSync('src/'+file,'utf8');
  for(const lang of ['en','hy']){
   const page=localize(source,'neva_lang='+lang);
   assert.deepEqual(page.match(/ value="[^"]*"/g),source.match(/ value="[^"]*"/g),file);
   const labels=page.replace(/const (?:synonyms|artKind)=.*$/gm,'').replace(/ value="[^"]*"/g,'');
   assert.doesNotMatch(labels,/[а-яё]/i,file);
  }
 }
});
