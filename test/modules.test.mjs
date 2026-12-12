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
test('Phone bookings share inventory with web and retain salon contacts',t=>{
 const {db,act,visit}=setup(t);
 const customer={name:'Ирина',phone:'+374 99 123456',opening:1};
 const reserve=data=>act(1,'calendar','reserve',{...customer,...data});
 assert.equal(act(3,'calendar','reserve',customer)[0],403);
 const [status,row]=reserve({});
 assert.equal(status,201);
 assert.equal(reserve({})[0],409);
 assert.equal(visit(1)[0],409);
 assert.equal(act(1,'calendar','list')[1].rows[0].phone,'+37499123456');
 assert.equal(act(2,'calendar','list')[0],403);
 assert.equal(act(1,'chat','read',{visit:row.id})[0],403);
 assert.equal(act(1,'calendar','cancel',{visit:row.id})[0],200);
 assert.equal(visit(1)[0],201);
 assert.equal(reserve({})[0],409);
 assert.equal(reserve({opening:2})[0],201);
 assert.equal(db.prepare('SELECT count(*) n FROM contacts').get().n,1);
 assert.match(booking(db,1,'GET','/api/studio',{})[1].history[0].email,/Ирина/);
});
test('Only booking participants can read and write, cancellation leaves history read-only',t=>{
 const {act,visit,db}=setup(t);
 const id=visit(1)[1].id;
 const chat=(user,action,text)=>act(user,'chat',action,{text,visit:id});
 assert.equal(chat(2,'send','Hello')[0],201);
 assert.equal(chat(3,'read')[0],403);
 assert.equal(chat(3,'send','Other')[0],403);
 assert.equal(chat(1,'list')[1][0].unread,1);
 assert.equal(chat(1,'read')[1].rows[0].body,'Hello');
 assert.equal(chat(1,'list')[1][0].unread,0);
 booking(db,2,'POST','/api/visits',{id,status:'cancelled'});
 assert.equal(chat(2,'send','More')[0],403);
 assert.equal(chat(2,'read')[1].writable,false);
});
test('Location publication requires salon visibility and ownership; switches enforced by API',t=>{
 const {act,db}=setup(t);
 const point={lat:40.18,lon:44.51};
 assert.equal(act(2,'nearby','set',point)[0],403);
 assert.equal(act(1,'nearby','set',{...point,lat:95})[0],400);
 assert.equal(act(1,'nearby','set',point)[0],200);
 assert.equal(act(3,'nearby','set',{...point,salon:2})[0],200);
 assert.equal(act(2,'nearby','list')[1].length,1);
 for(const name of features(db)){
  assert.equal(act(1,name,'switch',{enabled:false})[0],403);
  assert.equal(act(3,name,'switch',{enabled:false})[0],200);
  assert.equal(act(1,name,'list')[0],403);
  assert.equal(act(3,name,'switch',{enabled:true})[0],200);
 }
 assert.equal(act(2,'nearby','list')[1][0].lat,point.lat);
});
test('All language variants preserve executable scripts and registration role values',()=>{
 for(const file of readdirSync('src').filter(x=>x.endsWith('.html'))){
  const html=readFileSync('src/'+file,'utf8');
  for(const lang of ['ru','hy','en']){
   const translated=localize(html,'neva_lang='+lang);
   assert.ok(translated.includes('lang="'+lang+'"'),file);
   new Function(translated.split('<script>')[1].split('</script>')[0]);
   if(file==='account.html'){
    assert.ok(translated.includes({ru:'Регистрация',en:'Sign up',hy:'Գրանցում'}[lang]));
    assert.ok(translated.includes('value="business"'));
   }
  }
 }
});
