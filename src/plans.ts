import type {DatabaseSync} from 'node:sqlite';
import {isAdmin} from './admin.ts';

function checkoutUrl(value:unknown){
 if(typeof value!=='string'||value.length>2048)return null;
 try{
  const url=new URL(value);
  return url.protocol==='https:'&&url.origin===process.env.CHECKOUT_ORIGIN&&
   !url.username&&!url.password&&!url.hash&&url.pathname!=='/'?url.href:null;
 }catch{return null}
}

export function plans(db:DatabaseSync,id:number,b:any):[number,object]{
 const admin=isAdmin(db,id);
 const denied:[number,object]=[403,{error:'Недостаточно прав'}];
 const invalid:[number,object]=[400,{error:'Проверьте данные тарифа или номер платежа'}];
 const stale:[number,object]=[409,{error:'Заявка уже обработана, тариф недоступен или платёж уже учтён'}];
 const now=Date.now();
 if(b.action==='list'){
  const tariffs=db.prepare('SELECT * FROM tariffs WHERE active=1 ORDER BY amount').all();
  const salons=db.prepare('SELECT id,name,address FROM salons WHERE owner=?').all(id);
  const requests=db.prepare(`SELECT r.*,l.url,t.title,t.amount,t.days,t.terms,s.name,s.owner,e.valid_from,e.valid_until
   FROM plan_requests r JOIN tariffs t ON t.id=r.tariff JOIN salons s ON s.id=r.salon
   LEFT JOIN checkout_links l ON l.request=r.id AND l.revoked IS NULL AND r.state='pending'
   LEFT JOIN plan_events e ON e.external_id=r.external_id WHERE s.owner=? OR ?
   ORDER BY (r.state='pending') DESC,r.id DESC`).all(id,+admin);
  for(const r of requests)r.url=checkoutUrl(r.url);
  return [200,{admin,id,tariffs,salons,requests,checkout:!!process.env.CHECKOUT_ORIGIN}];
 }
 if(b.action==='publish'){
  if(!admin)return denied;
  if(typeof b.title!=='string'||!b.title.trim()||b.title.length>80||
   typeof b.terms!=='string'||!b.terms.trim()||b.terms.length>1000||
   !Number.isInteger(b.amount)||b.amount<0||b.amount>1000000000||
   !Number.isInteger(b.days)||b.days<1||b.days>366)return invalid;
  db.prepare('INSERT INTO tariffs(title,amount,days,terms,author) VALUES(?,?,?,?,?)')
   .run(b.title.trim(),b.amount,b.days,b.terms.trim(),id);
  return [201,{ok:true}];
 }
 if(!Number.isSafeInteger(b.id))return invalid;
 if(b.action==='archive'){
  if(!admin)return denied;
  db.prepare('UPDATE tariffs SET active=0 WHERE id=?').run(b.id);
  return [200,{ok:true}];
 }
 if(b.action==='apply'){
  if(!Number.isSafeInteger(b.salon)||b.accepted!==true)return invalid;
  const created=db.prepare(`INSERT OR IGNORE INTO plan_requests(salon,tariff,created)
   SELECT s.id,t.id,? FROM salons s JOIN tariffs t ON t.id=? AND t.active=1 WHERE s.id=? AND s.owner=?`)
   .run(now,b.id,b.salon,id);
  return created.changes?[201,{ok:true}]:stale;
 }
 if(b.action==='invoice'||b.action==='revoke'){
  if(!admin)return denied;
  if(b.action==='revoke'){
   const result=db.prepare('UPDATE checkout_links SET revoked=? WHERE request=? AND revoked IS NULL').run(now,b.id);
   return result.changes?[200,{ok:true}]:stale;
  }
  const url=checkoutUrl(b.url);
  if(!url)return [400,{error:'Нужна ссылка настроенного платёжного сервиса'}];
  const result=db.prepare(`INSERT OR IGNORE INTO checkout_links(request,url,issuer,created)
   SELECT r.id,?,?,? FROM plan_requests r JOIN tariffs t ON t.id=r.tariff JOIN salons s ON s.id=r.salon
   WHERE r.id=? AND r.state='pending' AND s.owner<>? AND t.amount>0`).run(url,id,now,b.id,id);
  return result.changes?[201,{ok:true}]:stale;
 }
 if(!['cancel','reject','confirm'].includes(b.action))return invalid;
 db.exec('BEGIN IMMEDIATE');
 try{
  const r=db.prepare(`SELECT r.*,s.owner,t.days,t.amount,t.terms,t.title FROM plan_requests r JOIN salons s ON s.id=r.salon
   JOIN tariffs t ON t.id=r.tariff WHERE r.id=? AND r.state='pending'`).get(b.id);
  if(!r){db.exec('ROLLBACK');return stale}
  if(b.action==='cancel'?id!==r.owner:!admin||id===r.owner){db.exec('ROLLBACK');return denied}
  if(b.action!=='confirm'&&db.prepare('SELECT 1 FROM checkout_links WHERE request=? AND revoked IS NULL').get(b.id)){
   db.exec('ROLLBACK');return [409,{error:'Сначала попросите администратора закрыть счёт в платёжном сервисе и отозвать ссылку.'}];
  }
  let reference=null;
  if(b.action==='confirm'){
   if(typeof b.reference!=='string'||!/^[-a-zA-Z0-9_:.]{3,120}$/.test(b.reference)){db.exec('ROLLBACK');return invalid}
   reference=b.reference;
   const last=db.prepare('SELECT max(valid_until) last FROM plan_events WHERE salon=?').get(r.salon)?.last;
   const day=(ms:number)=>new Date(ms).toISOString().slice(0,10);
   const from=Math.max(Date.parse(day(now+14400000)),last?Date.parse(String(last))+86400000:0);
   const result=db.prepare('INSERT INTO plan_events VALUES(?,?,?,?,?,?,?) ON CONFLICT(external_id) DO NOTHING')
    .run(reference,r.salon,r.title,r.amount,day(from),day(from+(Number(r.days)-1)*86400000),r.terms);
   if(!result.changes){db.exec('ROLLBACK');return stale}
  }
  db.prepare('UPDATE plan_requests SET state=?,actor=?,decided=?,external_id=? WHERE id=?').run(b.action,id,now,reference,b.id);
  db.exec('COMMIT');
  return [200,{ok:true}];
 }catch(e){db.exec('ROLLBACK');throw e}
}
