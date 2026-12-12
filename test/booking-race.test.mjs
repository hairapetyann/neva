import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes,createHash} from 'node:crypto';

test('Concurrent booking, conflicting decisions, decline and release across two server processes',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'neva-race-'));
 const origin='http://localhost:3000';
 const servers=[];
 let db;
 t.after(async()=>{
  db?.close();
  await Promise.all(servers.map(async child=>{
   if(child.exitCode!==null||child.signalCode!==null)return;
   const done=once(child,'exit');child.kill();await done;
  }));
  rmSync(dir,{recursive:true,force:true});
 });
 const urls=[];
 for(let n=0;n<2;n++){
  const child=fork(new URL('../fixtures/listen.mjs',import.meta.url),[],{
   env:{...process.env,DATA_DIR:dir,PORT:'0',APP_ORIGIN:origin,GMAIL_ADDRESS:'',GMAIL_APP_PASSWORD:'',RESEND_API_KEY:'',PUSH_CONTACT:''},
   stdio:['ignore','ignore','inherit','ipc']
  });
  servers.push(child);
  const [port]=await once(child,'message',{signal:AbortSignal.timeout(10000)});
  urls.push('http://127.0.0.1:'+port);
 }
 db=new DatabaseSync(join(dir,'neva.sqlite'));
 const tokens=Array.from({length:17},(_,index)=>{
  const token=randomBytes(32).toString('hex');
  db.prepare("INSERT INTO accounts VALUES(?,?,'s','h')").run(index+1,index+'@example.test');
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),index+1,Date.now()+60000);
  return 'neva_session='+token;
 });
 db.exec("INSERT INTO salons VALUES(1,1,'Studio','Yerevan')");
 const post=async(i,path,body,replica=i%2)=>{
  const response=await fetch(urls[replica]+'/api/'+path,{method:'POST',headers:{origin,cookie:tokens[i],'Content-Type':'application/json'},body:JSON.stringify(body)});
  return {i,status:response.status,data:await response.json()};
 };
 const window=await post(0,'openings',{salon:1,service:'Hair',master:'Anna',minutes:30,starts:Date.now()+3600000,price:5000});
 assert.equal(window.status,201);
 const opening=window.data.ids[0];
 const results=await Promise.all(tokens.slice(1).map((_,i)=>post(i+1,'visits',{opening})));
 assert.equal(results.filter(x=>x.status===201).length,1);
 assert.equal(results.filter(x=>x.status===409).length,15);
 const winner=results.find(x=>x.status===201);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM notices').get().n,1);
 assert.equal((await post(0,'visits',{id:winner.data.id,status:'declined'})).status,200);
 assert.equal((await post(winner.i,'visits',{opening})).status,409);
 const next=winner.i===1?2:1;
 const retry=await post(next,'visits',{opening});
 assert.equal(retry.status,201);
 const id=retry.data.id;
 const decisions=await Promise.all(['confirmed','declined'].map((status,i)=>post(0,'visits',{id,status},i)));
 assert.deepEqual(decisions.map(r=>r.status).sort(),[200,409]);
 const state=db.prepare('SELECT status FROM visits WHERE id=?').get(id).status;
 if(state==='confirmed')assert.equal((await post(next,'visits',{id,status:'cancelled'})).status,200);
 assert.equal((await post([1,2,3].find(n=>n!==next&&n!==winner.i),'visits',{opening})).status,201);
});
