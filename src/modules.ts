import type {DatabaseSync} from 'node:sqlite';
import {isAdmin} from './admin.ts';
const names=['calendar','chat','nearby'];
type Result=[number,object];
const bad:Result=[400,{error:'Проверьте данные'}];
const denied:Result=[403,{error:'Нет доступа'}];
const conflict:Result=[409,{error:'Время уже недоступно. Обновите календарь.'}];
const busy="(v.status='confirmed' OR (v.status='pending' AND v.expires>?))";
export function features(db:DatabaseSync){
 const rows=db.prepare('SELECT module FROM module_settings WHERE enabled=0').all();
 return names.filter(n=>!rows.some(r=>r.module===n));
}
export function modules(db:DatabaseSync,user:number,b:any):Result{
 const now=Date.now();
 if(b.action==='switch'){
  if(!isAdmin(db,user))return denied;
  if(!names.includes(b.module)||typeof b.enabled!=='boolean')return bad;
  db.prepare('INSERT OR REPLACE INTO module_settings VALUES(?,?,?,?)').run(b.module,+b.enabled,user,now);
  return [200,{ok:true}];
 }
 if(!features(db).includes(b.module))return [403,{error:'Раздел отключён администратором'}];
 if(b.module==='chat'){
  const participants=b.workspace==='business'?'s.owner=?':b.workspace==='client'?'v.client=?':'s.owner=? OR v.client=?';
  const args=b.workspace==='business'||b.workspace==='client'?[user,now]:[user,user,now];
  const scope=` FROM visits v JOIN openings o ON o.id=v.opening JOIN salons s ON s.id=o.salon
   WHERE v.client>0 AND (${participants}) AND (v.status='confirmed' OR (v.status='pending' AND v.expires>?) OR EXISTS(SELECT 1 FROM messages m WHERE m.visit=v.id))`;
  if(b.action==='list')return [200,db.prepare(`SELECT v.id,v.status,s.name,o.service,o.starts,o.master,
   (SELECT count(*) FROM messages m WHERE m.visit=v.id AND m.author<>? AND m.seen=0) unread,
   (SELECT max(created) FROM messages m WHERE m.visit=v.id) latest ${scope} ORDER BY latest DESC,o.starts DESC`).all(user,...args)];
  if(!Number.isSafeInteger(b.visit))return bad;
  const row=db.prepare(`SELECT v.status,v.expires ${scope} AND v.id=?`).get(...args,b.visit);
  if(!row)return denied;
  const writable=row.status==='confirmed'||(row.status==='pending'&&Number(row.expires)>now);
  if(b.action==='send'){
   if(!writable)return denied;
   if(typeof b.text!=='string'||!b.text.trim()||b.text.length>900)return bad;
   if(db.prepare('SELECT 1 FROM messages WHERE author=? AND created>? LIMIT 1 OFFSET 29').get(user,now-60000))
    return [429,{error:'Повторите через минуту'}];
   db.prepare('INSERT INTO messages(visit,author,body,created) VALUES(?,?,?,?)').run(b.visit,user,b.text.trim(),now);
   return [201,{ok:true}];
  }
  if(b.action==='read'){
   const rows=db.prepare('SELECT id,body,created,author=? mine FROM messages WHERE visit=? ORDER BY id').all(user,b.visit);
   if(rows.length)db.prepare('UPDATE messages SET seen=1 WHERE visit=? AND author<>? AND id<=? AND seen=0').run(b.visit,user,rows.at(-1)!.id);
   return [200,{rows,writable}];
  }
  return bad;
 }
 if(b.module==='nearby'&&b.action==='list')return [200,db.prepare(`SELECT s.id,s.name,s.address,p.lat,p.lon FROM visible_salons s
  JOIN showcases c ON c.salon=s.id AND c.published=1 JOIN map_points p ON p.salon=s.id ORDER BY s.name`).all()];
 if(!Number.isSafeInteger(b.salon)||!db.prepare('SELECT 1 FROM salons WHERE id=? AND owner=?').get(b.salon,user))return denied;
 if(b.module==='nearby'){
  if(b.action==='get')return [200,db.prepare('SELECT lat,lon FROM map_points WHERE salon=?').get(b.salon)||{}];
  if(b.action==='clear')db.prepare('DELETE FROM map_points WHERE salon=?').run(b.salon);
  else if(b.action==='set'&&Number.isFinite(b.lat)&&Number.isFinite(b.lon)&&Math.abs(b.lat)<=90&&Math.abs(b.lon)<=180)
   db.prepare('INSERT OR REPLACE INTO map_points VALUES(?,?,?)').run(b.salon,b.lat,b.lon);
  else return bad;
  return [200,{ok:true}];
 }
 if(b.action==='list'){
  if(typeof b.day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(b.day)||!Number.isFinite(Date.parse(b.day)))return bad;
  const start=Date.parse(b.day)-14400000;
  const rows=db.prepare(`SELECT o.id,o.master,o.service,o.starts,o.ends,coalesce(p.price,o.price) price,v.id visit,
   coalesce(x.result,v.status,'free') status,coalesce((SELECT r.name FROM passengers t JOIN relatives r ON r.id=t.relative WHERE t.visit=v.id),c.name) name,c.phone,a.email,c.account guest
   FROM openings o LEFT JOIN visits v ON v.opening=o.id AND ${busy}
   LEFT JOIN outcomes x ON x.visit=v.id LEFT JOIN visit_prices p ON p.visit=v.id
   LEFT JOIN contacts c ON c.account=v.client AND c.salon=o.salon
   LEFT JOIN accounts a ON a.id=v.client AND a.id>0 AND v.status='confirmed'
   WHERE o.salon=? AND o.starts>=? AND o.starts<? AND o.id NOT IN (SELECT opening FROM unavailable)
   ORDER BY o.starts,o.master`).all(now,b.salon,start,start+86400000);
  const contacts=db.prepare('SELECT name,phone FROM contacts WHERE salon=? ORDER BY name').all(b.salon);
  return [200,{rows,contacts}];
 }
 if(b.action==='cancel'&&Number.isSafeInteger(b.visit)){
  const result=db.prepare(`UPDATE visits SET status='cancelled' WHERE id=? AND status='confirmed'
   AND client IN (SELECT account FROM contacts WHERE salon=?) AND opening IN (SELECT id FROM openings WHERE salon=? AND starts>?)`).run(b.visit,b.salon,b.salon,now);
  return result.changes?[200,{ok:true}]:conflict;
 }
 if(b.action!=='reserve'||!Number.isSafeInteger(b.opening)||typeof b.name!=='string'||!b.name.trim()||b.name.length>80||typeof b.phone!=='string')return bad;
 const phone=b.phone.replace(/[ ()-]/g,'');
 if(!/^\+?\d{7,15}$/.test(phone))return bad;
 db.exec('BEGIN IMMEDIATE');
 try{
  const slot=db.prepare(`SELECT o.* FROM openings o WHERE o.id=? AND o.salon=? AND o.starts>?
   AND NOT EXISTS(SELECT 1 FROM unavailable WHERE opening=o.id)
   AND NOT EXISTS(SELECT 1 FROM visits v WHERE v.opening=o.id AND ${busy})`).get(b.opening,b.salon,now,now);
  if(!slot){db.exec('ROLLBACK');return conflict}
  let account=db.prepare('SELECT account FROM contacts WHERE salon=? AND phone=?').get(b.salon,phone)?.account;
  if(!account){
   // Negative IDs are local CRM contacts without valid login addresses or credentials.
   account=db.prepare("INSERT INTO accounts SELECT min(0,coalesce(min(id),0))-1,'local:'||(min(0,coalesce(min(id),0))-1),'','' FROM accounts RETURNING id").get()!.id;
   db.prepare('INSERT INTO contacts VALUES(?,?,?,?)').run(account,b.salon,b.name.trim(),phone);
  }else if(!db.prepare('SELECT 1 FROM contacts WHERE account=? AND name=?').get(account,b.name.trim())){
   db.exec('ROLLBACK');return [409,{error:'Телефон уже есть в базе. Выберите сохранённый контакт.'}];
  }
  const result=db.prepare("INSERT INTO visits(opening,client,status,expires) VALUES(?,?,'confirmed',0) RETURNING id").get(b.opening,account)!;
  db.prepare('INSERT INTO visit_prices VALUES(?,NULL,?)').run(result.id,slot.price);
  db.exec('COMMIT');return [201,result];
 }catch(e){db.exec('ROLLBACK');throw e}
}
