import {runInNewContext} from 'node:vm';
// Local-only release smoke test. No production data or external mail.
import {mkdtempSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const dir=mkdtempSync(join(tmpdir(),'neva-release-'));
const origin='http://localhost:3000';
Object.assign(process.env,{PORT:'0',DATA_DIR:dir,APP_ORIGIN:origin,GMAIL_ADDRESS:'',GMAIL_APP_PASSWORD:'',RESEND_API_KEY:'',MAIL_FROM:'',PUSH_CONTACT:''});
const {server}=await import('../src/server.ts');
if(!server.listening)await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port;
try{
 for(const path of ['/','/home','/navigation.js','/languages.js','/operations','/tools?tab=calendar','/api/modules','/booking','/studio','/staff','/admin','/plans','/manage','/profile','/salon','/finance','/recovery','/discover','/cabinet.css','/landscape.webp','/sw.js','/manifest.webmanifest','/icon-192.png','/icon-512.png','/health']){
  const r=await fetch(base+path);
  assert.equal(r.status,200,path);
  assert.ok((await r.arrayBuffer()).byteLength);
 }
 const post=(path,body,cookie='')=>fetch(base+path,{method:'POST',headers:{origin,cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const r=await post('/register',{email:'owner@example.test',password:'testing-123456',accountType:'business'});
 assert.equal(r.status,201);
 const cookie=r.headers.get('set-cookie').split(';')[0];
 const get=(path,session,extra={})=>fetch(base+path,{headers:{cookie:session,...extra},redirect:'manual'});
 const client=await post('/register',{email:'client@example.test',password:'testing-123456',accountType:'client'});
 assert.equal(client.status,201);
 const personal=client.headers.get('set-cookie').split(';')[0];
 assert.deepEqual((await (await get('/api/me',cookie)).json()).roles,['business']);
 assert.deepEqual((await (await get('/api/me',personal)).json()).roles,['client']);
 for(const url of ['/discover','/salon?id=1','/operations?family=1','/booking']){
  assert.equal((await get(url,cookie)).headers.get('location'),'/home',url);
 }
 for(const url of ['/finance','/studio','/manage','/tools?tab=calendar']){
  assert.equal((await get(url,personal)).headers.get('location'),'/home',url);
 }
 assert.equal((await get('/booking?queue=managed',personal)).headers.get('location'),'/booking#appointments');
 assert.equal((await get('/booking',personal)).status,200);
 assert.equal((await post('/api/salons',{name:'No',address:'No'},personal)).status,403);
 assert.equal((await post('/api/business-profile',{},personal)).status,403);
 assert.equal((await post('/api/visits',{opening:1},cookie)).status,403);
 assert.equal((await post('/api/modules',{module:'chat',action:'list',workspace:'client'},cookie)).status,403);
 assert.equal((await get('/api/visits',cookie,{'X-Neva-Workspace':'client'})).status,403);
 assert.equal((await get('/api/visits',personal,{'X-Neva-Workspace':'business'})).status,403);
 assert.equal((await get('/api/waiting',cookie)).status,403);
 assert.equal((await get('/api/waiting',personal)).status,200);
 const create=await post('/api/salons',{name:'Test Salon',address:'Yerevan'},cookie);
 assert.ok(create.ok);
 const {id}=await create.json();
 assert.equal((await get("/booking",cookie)).headers.get("location"),"/booking?queue=managed#appointments");
 assert.equal((await get("/booking?queue=managed",cookie)).status,200);
 assert.deepEqual((await (await get("/api/me",cookie)).json()).roles,["business","owner"]);
 const call=async(path,body)=>{
  const r=await post('/api/'+path,body,cookie);assert.ok(r.ok,path+' '+r.status);return r.json();
 };
 const salon=id??(await (await fetch(base+'/api/salons',{headers:{cookie}})).json()).salons[0].id;
 await call('discounts',{salon,action:'create',code:'TEST',percent:10});
 assert.equal((await call('discounts',{salon,action:'list'}))[0].code,'TEST');
 assert.equal((await call('plans',{action:'list'})).salons.length,1);
 assert.equal((await call('push',{action:'status'})).enabled,false);
 // Exercise the actual translated owner menu against the temporary HTTP server.
 for(const lang of ['hy','ru','en']){
  const session=cookie+'; neva_lang='+lang;
  const page=await (await get('/home',session)).text();
  class Node {
   style={};replaceChildren(){this.children=[]}children=[];dataset={};classList={add(){}};
   append(child){if(child.parent)child.parent.children=child.parent.children.filter(c=>c!==child);child.parent=this;this.children.push(child)}
   prepend(child){this.children.unshift(child)}
   getAttribute(key){return this[key]}
   setAttribute(key,value){this[key]=value}
  }
  const nodes={},node=id=>nodes[id]??=new Node();
  const document={getElementById:node,createElement:()=>new Node(),createElementNS:()=>new Node(),body:node('body'),querySelector:node,documentElement:{lang}};
  const script=page.split('<script>')[1].split('</script>')[0];
  node('unit').value=salon;
  const context={document,location:{hash:''},window:{addEventListener(){}},fetch:(path,opts)=>opts?.body?post(path,JSON.parse(opts.body),session):get(path,session,opts?.headers)};
  await runInNewContext(script.slice(0,script.lastIndexOf('start().catch'))+'start()',context);
  await node('unit').onchange();
  assert.equal(node('reportBody').children[0].children[2].children.length,7);
  const groups=node('tiles').children;
  assert.deepEqual(groups.map(g=>g.children.length-1),[4,5,4]);
  const links=groups.flatMap(g=>g.children.slice(1)).concat(node('metrics').children,node('agenda'),...node('next').children[0].children[1].children,node('salons').children[0].children.slice(2));
  assert.equal(new Set(links.slice(0,16).map(a=>a.href)).size,16);
  for(const href of [...links.map(a=>a.href),'/profile#help']){
   assert.ok(href.startsWith('/'),href);
   const url=new URL(href,base);
   const r=await get(href,session);
   assert.equal(r.status,200,href);
   const text=await r.text();
   const target=url.hash.slice(1)||url.searchParams.get('tab');
   if(target)assert.ok(text.includes('id="'+target+'"'),href);
   new Function(text.split('<script>')[1].split('</script>')[0]);
  }
 }
 for(const action of ['studio','manage','schedule','inbox','visits','openings']){
  const response=await get('/api/'+action,cookie,{'X-Neva-Workspace':'business'});
  assert.equal(response.status,200,action);
 }
 const change=await fetch(base+'/api/salons/'+salon,{method:'PUT',headers:{origin,cookie,'Content-Type':'application/json'},body:JSON.stringify({name:'Test Salon',address:'Yerevan 2'})});
 assert.equal(change.status,200);
 assert.equal((await (await get('/api/salons/'+salon,cookie)).json()).address,'Yerevan 2');
 const employee=(await call('studio',{action:'employee',salon,name:'Anna',specialty:'Hair'})).id;
 await call('studio',{action:'service',salon,employee,title:'Cut',minutes:40,price:5000});
 const day=new Date(Date.now()+14400000).toISOString().slice(0,10);
 await call('modules',{module:'calendar',salon,action:'list',day});
 await call('modules',{module:'nearby',salon,action:'set',lat:40.17,lon:44.52});
 assert.equal((await call('modules',{module:'nearby',salon,action:'get'})).lon,44.52);
 await call('modules',{module:'chat',action:'list',workspace:'business'});
 const info=await call('operations',{salon,action:'overview',days:30,calendarDays:true});
 assert.equal(info.dashboard.daily.length,30);
 assert.equal(info.dashboard.daily.reduce((n,x)=>n+x.total,0),info.analytics.total);
 await call('finance',{salon,action:'report',month:day.slice(0,7)});
 console.log('Owner dashboard links, branch editing and business APIs: OK');
 const setupPage=await get('/setup',cookie);
 assert.equal(setupPage.status,200);
 assert.equal((await get('/setup',personal)).status,303);
 const tomorrow=new Date(Date.now()+14400000+86400000).toISOString().slice(0,10);
 const setup={slug:'test-iris',name:'Iris',master:'Lena',address:'Center',category:'Nails',description:'Demo',services:[{title:'Nails',minutes:30,price:4000},{title:'Polish',minutes:20,price:2000}],first:tomorrow,last:tomorrow,start:'10:00',finish:'12:00',days:[0,1,2,3,4,5,6],index:0,publish:true};
 assert.equal((await post('/api/setup',setup,personal)).status,403);
 assert.equal((await post('/api/setup',{...setup,days:[]},cookie)).status,400);
 assert.equal((await (await get('/api/salons',cookie)).json()).salons.length,1);
 assert.equal((await call('setup',{slug:setup.slug,check:true})).available,true);
 const launch=await call('setup',setup);
 assert.equal(launch.created,4);
 const taggedTarget=(await get('/b/test-iris?utm_source=telegram',personal)).headers.get('location');
 assert.equal(taggedTarget,'/salon?id='+launch.salon+'&utm_source=telegram');
 assert.equal((await get(taggedTarget,personal)).status,200);
 const summary=await call('operations',{salon:launch.salon,action:'overview',days:7,calendarDays:true});
 assert.deepEqual(summary.dashboard.channels,[{source:'telegram',views:1}]);
 assert.equal(summary.dashboard.profile.slug,setup.slug);
 assert.equal(summary.dashboard.available,4);
 assert.equal((await get('/b/test-iris',personal)).headers.get('location'),'/salon?id='+launch.salon);
 assert.equal((await get('/b/test-iris',cookie)).headers.get('location'),'/manage?salon='+launch.salon+'#preview');
 assert.equal((await post('/api/setup',setup,cookie)).status,409);
 const pageData=await (await get('/api/public/'+launch.salon,personal)).json();
 assert.equal(pageData.services.length,2);
 const draft=await call('setup',{...setup,slug:'test-draft',publish:false});
 assert.equal((await get('/b/test-draft',personal)).status,404);
 assert.equal((await get('/api/public/'+draft.salon,personal)).status,404);
 const draftSlot=(await (await get('/api/openings',cookie)).json()).find(o=>o.salon===draft.salon);
 assert.ok(draftSlot);
 assert.ok(!(await (await get('/api/openings',personal)).json()).some(o=>o.salon===draft.salon));
 assert.equal((await post('/api/visits',{opening:draftSlot.id},personal)).status,409);
 for(const lang of ['ru','hy','en']){
  const translated=await (await get('/setup',cookie+'; neva_lang='+lang)).text();
  new Function(translated.split('<script>')[1].split('</script>')[0]);
 }
 const dirData=await (await get('/api/directory',personal)).json();
 assert.ok(!dirData.services.some(s=>s.salon===draft.salon));
 const sid=dirData.services.find(s=>s.salon===launch.salon&&s.service==='Nails').serviceId;
 const slots=dirData.slots.filter(x=>x.serviceId===sid);
 assert.equal(slots.length,4);
 assert.ok((await post('/api/visits',{opening:slots[0].id},personal)).ok);
 console.log('Guided setup, draft isolation, slug conflicts, publication and booking: OK');
 const times=[];
 await Promise.all(Array.from({length:10},async()=>{
  for(let n=0;n<30;n++){
   const start=performance.now();
   const r=await fetch(base+(n%2?'/api/directory':'/api/visits'),{headers:{cookie}});
   assert.equal(r.status,200);await r.json();times.push(performance.now()-start);
  }
 }));
 times.sort((a,b)=>a-b);
 console.log('Local requests:',times.length,'concurrency: 10, p95 ms:',times[Math.ceil(times.length*.95)-1].toFixed(1));
 execFileSync(process.execPath,['src/backup.mjs']);
 const folder=join(dir,'backups');
 const snapshot=join(folder,readdirSync(folder)[0]);
 const target=join(dir,'restored');
 execFileSync(process.execPath,['src/restore.mjs',snapshot,target]);
 const copy=new DatabaseSync(join(target,'neva.sqlite'));
 try{
  assert.equal(copy.prepare('SELECT count(*) n FROM sessions').get().n,0);
  copy.exec("BEGIN; UPDATE salons SET name='restored'; ROLLBACK;");
  assert.equal(copy.prepare('SELECT name FROM salons').get().name,'Test Salon');
  assert.equal(copy.prepare('SELECT code FROM discounts').get().code,'TEST');
  assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 }finally{copy.close()}
 console.log('Pages, assets, authenticated API, backup read/write: OK');
}finally{
 await new Promise(resolve=>server.close(resolve));
 try{rmSync(dir,{recursive:true,force:true})}catch{console.warn('Temporary test database retained:',dir)}
}
