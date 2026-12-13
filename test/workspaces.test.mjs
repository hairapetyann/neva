import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {booking} from '../src/booking.ts';
import {modules} from '../src/modules.ts';

test('A salon owner who books elsewhere sees separate visits, openings, messages and notifications',t=>{
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec(readFileSync('src/schema.sql','utf8'));
 for(const id of [1,2,3])db.prepare("INSERT INTO accounts VALUES(?,?,'salt','hash')").run(id,'user'+id);
 db.exec("INSERT INTO salons VALUES(1,1,'A','Yerevan'),(2,2,'B','Yerevan')");
 const post=(user,path,data)=>{
  const [code,result]=booking(db,user,'POST','/api/'+path,data);
  assert.ok(code<300,JSON.stringify(result));return result;
 };
 const get=(path,workspace)=>booking(db,1,'GET','/api/'+path,{workspace})[1];
 const open=(id,hours)=>post(id,'openings',{salon:id,master:'Anna',service:'Cut',minutes:30,price:5000,starts:Date.now()+hours*3600000});
 const work=post(3,'visits',{opening:open(1,1).id});
 const personal=post(1,'visits',{opening:open(2,2).id});
 post(2,'visits',{id:personal.id,status:'confirmed'});
 open(1,4);open(2,5);
 for(const [workspace,row,other,salon] of [['business',work,personal,1],['client',personal,work,2]]){
  assert.deepEqual(get('visits',workspace).map(x=>x.id),[row.id]);
  assert.deepEqual(get('openings',workspace).map(x=>x.salon),[salon]);
  const chat=(action,visit)=>modules(db,1,{module:'chat',workspace,action,visit});
  assert.deepEqual(chat('list')[1].map(x=>x.id),[row.id]);
  assert.equal(chat('read',other.id)[0],403);
  assert.equal(chat('read',row.id)[0],200);
  assert.equal(get('inbox',workspace).unread,1);
 }
 post(1,'inbox',{through:get('inbox','client').items[0].id,workspace:'client'});
 assert.equal(get('inbox','client').unread,0);
 assert.equal(get('inbox','business').unread,1);
 assert.equal(get('inbox','business').items[0].event,'requested');
 assert.equal(get('inbox','client').items[0].event,'confirmed');
});

import {runInNewContext} from 'node:vm';
const navigation=readFileSync('src/navigation.js','utf8');
async function navigate(url,mode,owner=true){
 let redirected;
 const links=[];
 const node=()=>({dataset:{},setAttribute(){},append(item){if(item.href)links.push(item.href)}});
 const document={head:node(),body:node(),documentElement:{lang:'ru'},createElement:node,getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[]};
 const location=new URL(url,'https://example.test');
 location.replace=path=>redirected=path;
 const user=owner?{accountType:'business',roles:['business','owner']}:{accountType:'client',roles:['client']};
 await runInNewContext(navigation,{location,document,URLSearchParams,window:{addEventListener(){}},
  sessionStorage:{setItem(k,v){mode=v},getItem(){return mode}},
  fetch:async path=>({ok:true,json:async()=>path==='/api/me'?user:{enabled:['calendar','nearby','chat']}})});
 return {links,mode,redirected};
}
test('Stored mode and links never override the authenticated account type',async()=>{
 for(const url of ['/home','/profile','/booking#saved','/discover','/tools?tab=chat&workspace=client','/studio']){
  const business=await navigate(url,'client',true);
  assert.ok(business.links.includes('/finance'),url);
  assert.ok(!business.links.includes('/discover'),url);
  const client=await navigate(url,'business',false);
  assert.ok(client.links.includes('/discover'),url);
  assert.ok(!client.links.includes('/finance'),url);
 }
 for(const file of ['account.html','home.html','navigation.js','profile.html']){
  assert.doesNotMatch(readFileSync('src/'+file,'utf8'),/nevaMode|id="switch"|api\/business-profile/);
 }
});
