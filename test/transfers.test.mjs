import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {booking} from '../src/booking.ts';

function setup(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec(readFileSync('src/schema.sql','utf8'));
 for(const id of [1,2,3])db.prepare("INSERT INTO accounts VALUES(?,?,'salt','hash')").run(id,'user'+id);
 db.exec("INSERT INTO salons VALUES(1,1,'Studio','Yerevan')");
 const post=(user,body,path='visits')=>booking(db,user,'POST','/api/'+path,body);
 const get=(user,path='visits')=>booking(db,user,'GET','/api/'+path,{})[1];
 for(let i=0;i<4;i++){
  const slot={salon:1,master:i===3?'Eva':'Anna',service:'Hair',price:4000,starts:Date.now()+86400000+i*3600000,minutes:30};
  assert.equal(post(1,slot,'openings')[0],201);
 }
 const original=post(2,{opening:1})[1].id;
 assert.equal(post(1,{id:original,status:'confirmed'})[0],200);
 return {db,post,get,original};
}
test('Only the salon can confirm a transfer, preserving the original until then',t=>{
 const {post,get,original}=setup(t);
 assert.equal(post(3,{opening:2,original})[0],409);
 assert.equal(post(2,{opening:4,original})[0],409);
 const proposal=post(2,{opening:2,original})[1].id;
 assert.equal(post(2,{opening:3,original})[0],409);
 assert.equal(post(3,{opening:2})[0],409);
 assert.equal(post(2,{id:proposal,status:'confirmed'})[0],409);
 assert.equal(get(2)[0].status,'confirmed');
 assert.equal(post(1,{id:proposal,status:'confirmed'})[0],200);
 assert.deepEqual(get(2).map(v=>v.status),['cancelled','confirmed']);
 assert.equal(post(3,{opening:1})[0],201);
});
test('Declined, withdrawn, expired and busy targets preserve the existing visit',t=>{
 const {db,post,get,original}=setup(t);
 const proposal=post(2,{opening:2,original})[1].id;
 assert.equal(post(1,{id:proposal,status:'declined'})[0],200);
 assert.equal(post(2,{opening:2,original})[0],409);
 const next=post(2,{opening:3,original})[1].id;
 assert.equal(post(2,{id:next,status:'cancelled'})[0],200);
 const expired=post(2,{opening:3,original})[1].id;
 db.prepare('UPDATE visits SET expires=0 WHERE id=?').run(expired);
 assert.equal(post(1,{id:expired,status:'confirmed'})[0],409);
 assert.equal(post(3,{opening:3})[0],201);
 assert.equal(post(2,{opening:3,original})[0],409);
 assert.equal(get(2)[0].status,'confirmed');
});
test('Cancellation releases both times and refreshes private waiting lists',t=>{
 const {post,get,original}=setup(t);
 const proposal=post(2,{opening:2,original})[1].id;
 for(const opening of [1,2])assert.equal(post(3,{opening,enabled:true},'waiting')[0],200);
 assert.equal(get(3,'waiting').list.length,1);
 assert.equal(get(2,'waiting').list.length,0);
 assert.deepEqual(get(3,'waiting').matches.map(o=>o.id),[3]);
 assert.equal(post(2,{id:original,status:'cancelled'})[0],200);
 assert.equal(post(1,{id:proposal,status:'confirmed'})[0],409);
 assert.deepEqual(get(3,'waiting').matches.map(o=>o.id),[1,2,3]);
 post(3,{opening:1,enabled:false},'waiting');
 assert.equal(get(3,'waiting').matches.length,0);
});
