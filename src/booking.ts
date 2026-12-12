import {market,inbox} from './market.ts';
import {studio} from './studio.ts';
import type {DatabaseSync} from 'node:sqlite';

export function booking(db:DatabaseSync, user:number, method:string, path:string, body:any) {
 if(path==='/api/market')return market(db,user,method,body);
 if(path==='/api/inbox')return inbox(db,user,method,body);
 if(path==='/api/studio')return studio(db,user,method,body);
 const now=Date.now();
 const joins=' FROM visits v JOIN openings o ON o.id=v.opening JOIN salons s ON s.id=o.salon ';
 const active="(v.status='confirmed' OR (v.status='pending' AND v.expires>?))";
 const available=` FROM openings o JOIN salons s ON s.id=o.salon WHERE o.starts>? AND o.id NOT IN (SELECT opening FROM closed_openings) AND NOT EXISTS
 (SELECT 1 FROM visits v WHERE v.opening=o.id AND ${active}) AND NOT EXISTS
 (SELECT 1 FROM visits d JOIN openings old ON old.id=d.opening WHERE d.client=? AND d.status='declined'
 AND old.salon=o.salon AND old.master=o.master AND old.starts=o.starts)`;
 if(method==='GET' && path==='/api/openings')
  return [200,db.prepare('SELECT o.*,s.name,s.address'+available+' ORDER BY o.starts').all(now,now,user)];
 if(method==='GET' && path==='/api/visits')
  return [200,db.prepare(`SELECT v.id,o.salon,o.service,o.master,o.price,o.starts,s.name,s.address,
   CASE WHEN v.status='pending' AND v.expires<=? THEN 'expired' ELSE COALESCE((SELECT result FROM outcomes WHERE visit=v.id),v.status) END status,
   s.owner=? AS managing,v.client=? AS mine ${joins} WHERE v.client=? OR s.owner=? ORDER BY o.starts`).all(now,user,user,user,user)];
 if(path==='/api/schedule' && method==='GET'){
  const catalog=db.prepare(`SELECT e.salon,e.name master,p.title service,p.price,p.minutes
   FROM services p JOIN employees e ON e.id=p.employee JOIN salons s ON s.id=e.salon
   WHERE s.owner=? AND p.archived=0 ORDER BY e.name,p.title`).all(user);
  return [200,{catalog}];
 }
 if(path==='/api/schedule' && method==='POST' && Number.isSafeInteger(body.close)){
  const result=db.prepare('INSERT INTO closed_openings SELECT o.id'+available+' AND s.owner=? AND o.id=?')
   .run(now,now,user,user,body.close);
  return result.changes?[200,{ok:true}]:[409,{error:'Окно недоступно или уже занято'}];
 }
 if(method!=='POST')return [405,{error:'Метод не поддерживается'}];
 if(path==='/api/openings'){
  const {salon,service,master,starts,minutes,price}=body;
  if(![service,master].every(x=>typeof x==='string'&&x.trim()&&x.length<=100)||
   ![salon,starts,minutes,price].every(Number.isSafeInteger)||starts<=now||starts>now+366*86400000||
   minutes<5||minutes>480||price<0||price>100000000)return [400,{error:'Проверьте параметры окна'}];
  const {count=1,breakMinutes=0}=body;
  if(!Number.isInteger(count)||count<1||count>32||!Number.isInteger(breakMinutes)||breakMinutes<0||breakMinutes>180)
   return [400,{error:'Проверьте количество окон и перерыв'}];
  const staff=master.trim().normalize('NFC').toLowerCase();
  const insert=db.prepare(`INSERT INTO openings(salon,service,master,starts,ends,price)
   SELECT id,?,?,?,?,? FROM salons WHERE id=? AND owner=? AND NOT EXISTS
   (SELECT 1 FROM openings WHERE salon=? AND master=? AND starts<? AND ends>?
   AND id NOT IN (SELECT opening FROM closed_openings)) RETURNING id`);
  const ids=[];
  db.exec('BEGIN IMMEDIATE');
  try{
   for(let index=0;index<count;index++){
    const start=starts+index*(minutes+breakMinutes)*60000;
    const end=start+minutes*60000;
    if(count>1 && Math.floor((starts+14400000)/86400000)!==Math.floor((end-1+14400000)/86400000)){
     db.exec('ROLLBACK');
     return [400,{error:'Серия выходит за пределы дня по Еревану'}];
    }
    const row=insert.get(service.trim(),staff,start,end,price,salon,user,salon,staff,end,start);
    if(!row){
     db.exec('ROLLBACK');
     return [409,{error:'Расписание пересекается с другим окном или салон недоступен. Серия не опубликована.'}];
    }
    ids.push(row.id);
   }
   db.prepare('INSERT OR IGNORE INTO employees(salon,staff_key,name) VALUES(?,?,?)').run(salon,staff,master.trim());
   db.prepare(`INSERT OR IGNORE INTO services(employee,title,price,minutes)
     SELECT id,?,?,? FROM employees WHERE salon=? AND staff_key=?`)
     .run(service.trim(),price,minutes,salon,staff);
   db.exec('COMMIT');
   return [201,{id:ids[0],ids}];
  }catch(error){db.exec('ROLLBACK');throw error}
 }
 if(path==='/api/visits' && Number.isSafeInteger(body.opening)){
  const row=db.prepare('INSERT INTO visits(opening,client,status,expires) SELECT o.id,?,\'pending\',?'+available+' AND o.id=? AND s.owner<>? RETURNING id')
   .get(user,now+1800000,now,now,user,body.opening,user);
  return row?[201,row]:[409,{error:'Это время недоступно'}];
 }
 if(path==='/api/visits' && Number.isSafeInteger(body.id) && ['confirmed','declined','cancelled'].includes(body.status)){
  const own=body.status==='cancelled';
  const row=db.prepare(`UPDATE visits SET status=? WHERE id=? AND id IN
   (SELECT v.id ${joins} WHERE ${own?'v.client':'s.owner'}=? AND o.starts>? AND
   ${own?active:"v.status='pending' AND v.expires>?"}) RETURNING id`).get(body.status,body.id,user,now,now);
  return row?[200,row]:[409,{error:'Действие недоступно'}];
 }
 return [400,{error:'Проверьте запрос'}];
}
