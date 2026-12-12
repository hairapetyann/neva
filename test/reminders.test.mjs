import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {deliver,reminders} from '../src/reminders.ts';
const hour=3600000;
function setup(t){
 const now=Date.now();
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec(readFileSync('src/schema.sql','utf8'));
 db.exec(`INSERT INTO accounts VALUES(1,'owner','a','b'),(2,'client@example.org','c','d');
 INSERT INTO salons VALUES(1,1,'Salon','Yerevan');
 INSERT INTO openings VALUES(1,1,'A','Anna',${now+25*hour},${now+26*hour},5000),
 (2,1,'A','Anna',${now+50*hour},${now+51*hour},5000);
 INSERT INTO visits VALUES(1,1,2,'confirmed',0);`);
 const set=(hours,enabled=true,user=2)=>reminders(db,user,'POST',{visit:1,hours,enabled},now,true)[0];
 return {now,db,set};
}
test('Only client can opt in, repeated saves and concurrent runs send once',async t=>{
 const {db,now,set}=setup(t);
 const sent=[];
 const send=async to=>sent.push(to);
 assert.equal(set(24,true,1),404);
 assert.equal(set(3),400);
 assert.equal(set(24),200);
 assert.equal(set(24),200);
 await deliver(db,send,()=>now);
 assert.equal(sent.length,0);
 await Promise.all([1,2].map(()=>deliver(db,send,()=>now+hour)));
 await deliver(db,send,()=>now+hour);
 assert.deepEqual(sent,['client@example.org']);
});
test('Disabled and cancelled reminders never send',async t=>{
 const {db,now,set}=setup(t);
 set(24);set(24,false);set(2);
 let count=0;
 const send=async()=>count++;
 await deliver(db,send,()=>now+hour);
 db.exec("UPDATE visits SET status='cancelled'");
 await deliver(db,send,()=>now+23*hour);
 assert.equal(count,0);
});
test('Confirmed reschedule moves reminders and mail failure retries after five minutes',async t=>{
 const {db,now,set}=setup(t);
 set(24);
 db.exec(`INSERT INTO visits VALUES(2,2,2,'pending',${now+hour});
 INSERT INTO transfers(proposal,original) VALUES(2,1);
 UPDATE visits SET status='confirmed' WHERE id=2`);
 let tries=0;
 const send=async()=>{if(++tries===1)throw Error('test')};
 for(const delta of [hour,26*hour,26*hour+1,26*hour+300000])
  await deliver(db,send,()=>now+delta);
 assert.equal(tries,2);
 assert.equal(db.prepare('SELECT visit FROM visit_reminders WHERE sent IS NOT NULL').get().visit,2);
});
test('Calendar uses UTC, folds UTF-8 and escapes line breaks',()=>{
 const src=readFileSync('src/booking.html','utf8').split('<script>')[1].split('</script>')[0];
 new Function(src);
 const calendar=new Function('location',src.slice(src.indexOf('function calendar('),src.indexOf('function visitTools('))+';return calendar')({hostname:'localhost'});
 const event=calendar({id:1,service:'Уход'.repeat(40),name:'Studio',address:'A\nB',master:'Anna',starts:0,ends:3600000});
 assert.ok(event.includes('DTEND:19700101T010000Z'));
 assert.ok(event.includes('LOCATION:A\\nB'));
 assert.ok(event.split('\r\n').every(line=>Buffer.byteLength(line)<=75));
});
