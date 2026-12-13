import {quote,discounts} from './discounts.ts';
import {reminders} from './reminders.ts';
import {finance} from './finance.ts';
import {manage} from './salon.ts';
import {market,inbox} from './market.ts';
import {studio} from './studio.ts';
import type {DatabaseSync} from 'node:sqlite';

const active="(v.status='confirmed' OR (v.status='pending' AND v.expires>?))";
const inventory=` FROM openings o JOIN visible_salons s ON s.id=o.salon WHERE o.starts>? AND o.id NOT IN (SELECT opening FROM unavailable) AND NOT EXISTS
 (SELECT 1 FROM visits v WHERE v.opening=o.id AND ${active}) AND NOT EXISTS
 (SELECT 1 FROM visits d JOIN openings old ON old.id=d.opening WHERE d.client=? AND d.status='declined'
 AND old.salon=o.salon AND old.master=o.master AND old.starts=o.starts)`;

export const available=inventory.replace('visible_salons','bookable_salons');

export function booking(db:DatabaseSync, user:number, method:string, path:string, body:any) {
 if(path==='/api/discounts'&&method==='POST'){
  if(body.action==='quote'){
   const now=Date.now();
   if(!Number.isSafeInteger(body.opening)||!db.prepare('SELECT o.id'+available+' AND o.id=? AND s.owner<>?')
    .get(now,now,user,body.opening,user))return [409,{error:'Это время недоступно. Выберите другое окно.'}];
  }
  return discounts(db,user,body);
 }
 if(path==='/api/reminders')return reminders(db,user,method,body);
 if(path==='/api/finance'&&method==='POST')return finance(db,user,body);
 if(path==='/api/manage')return manage(db,user,method,body);
 if(path==='/api/market')return market(db,user,method,body);
 if(path==='/api/inbox')return inbox(db,user,method,body);
 if(path==='/api/studio')return studio(db,user,method,body);
 const now=Date.now();
 const joins=' FROM visits v JOIN openings o ON o.id=v.opening JOIN salons s ON s.id=o.salon ';
 // Workspace only narrows the authenticated user's existing access.
 const role=body?.workspace;
 const scoped=role==='business'||role==='client';
 const slots=role==='business'?' AND s.owner=?':role==='client'?' AND s.owner<>?':'';
 const visits=role==='business'?'s.owner=?':role==='client'?'v.client=?':'v.client=? OR s.owner=?';
 if(method==='GET' && path==='/api/openings')
  return [200,db.prepare('SELECT o.*,s.name,s.address,(SELECT published FROM showcases WHERE salon=s.id) published'+(role==='business'?inventory:available)+slots+' ORDER BY o.starts').all(now,now,user,...(scoped?[user]:[]))];
 if(method==='GET' && path==='/api/visits')
  return [200,db.prepare(`SELECT v.id,v.opening,v.expires,(SELECT original FROM transfers WHERE proposal=v.id) AS original,
   o.salon,o.service,o.master,COALESCE((SELECT price FROM visit_prices WHERE visit=v.id),o.price) price,o.starts,o.ends,s.name,s.address,
   CASE WHEN v.status='pending' AND v.expires<=? THEN 'expired' ELSE COALESCE((SELECT result FROM outcomes WHERE visit=v.id),v.status) END status,
   (SELECT r.name FROM passengers p JOIN relatives r ON r.id=p.relative WHERE p.visit=v.id) person,v.client<0 AS manual,s.owner=? AS managing,v.client=? AS mine ${joins} WHERE ${visits} ORDER BY o.starts`).all(now,user,user,user,...(scoped?[]:[user]))];
 if(path==='/api/waiting'){
  if(method==='GET'){
   const list=db.prepare(`SELECT w.opening,o.salon,o.master,o.service,s.name
    FROM waiting w JOIN openings o ON o.id=w.opening JOIN salons s ON s.id=o.salon
    WHERE w.account=?`).all(user);
   const matches=db.prepare(`SELECT o.id,o.salon,o.master,o.service,o.starts,o.price,s.name ${available}
    AND EXISTS(SELECT 1 FROM waiting w JOIN openings source ON source.id=w.opening
     WHERE w.account=? AND source.salon=o.salon AND source.master=o.master AND source.service=o.service)
    ORDER BY o.starts`).all(now,now,user,user);
   const services=db.prepare(`SELECT MIN(o.id) opening,o.salon,o.master,o.service,s.name
    FROM openings o JOIN bookable_salons s ON s.id=o.salon WHERE s.owner<>? AND o.starts>?
    AND o.id NOT IN (SELECT opening FROM unavailable)
    GROUP BY o.salon,o.master,o.service ORDER BY s.name,o.master,o.service`).all(user,now);
   return [200,{list,matches,services}];
  }
  if(method!=='POST'||!Number.isSafeInteger(body.opening)||typeof body.enabled!=='boolean')
   return [400,{error:'Проверьте параметры ожидания'}];
  if(!body.enabled){
   db.prepare('DELETE FROM waiting WHERE account=? AND opening=?').run(user,body.opening);
   return [200,{ok:true}];
  }
  const source=db.prepare(`SELECT o.* FROM openings o JOIN bookable_salons s ON s.id=o.salon
   WHERE o.id=? AND s.owner<>? AND (EXISTS(SELECT 1 FROM visits WHERE opening=o.id AND client=?)
   OR (o.starts>? AND o.id NOT IN (SELECT opening FROM unavailable)))`).get(body.opening,user,user,now);
  if(!source)return [404,{error:'Услуга не найдена'}];
  db.prepare(`INSERT INTO waiting(account,opening) SELECT ?,? WHERE NOT EXISTS
   (SELECT 1 FROM waiting w JOIN openings o ON o.id=w.opening WHERE w.account=?
    AND o.salon=? AND o.master=? AND o.service=?)`).run(user,body.opening,user,source.salon,source.master,source.service);
  return [200,{ok:true}];
 }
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
 if(path==='/api/visits' && (Number.isSafeInteger(body.opening)||Array.isArray(body.items))){
  const batch=Array.isArray(body.items);
  const requests=batch?body.items:[body];
  if(!requests.length||requests.length>12||requests.some((r:any)=>!Number.isSafeInteger(r?.opening)||
    (batch&&(r.original!==undefined||!Number.isSafeInteger(r.expected)))))return [400,{error:'Проверьте список услуг'}];
  db.exec('BEGIN IMMEDIATE');
  const fail=(error:string)=>{db.exec('ROLLBACK');return [409,{error}]};
  try{
   const ids=[];
   const intervals:any[]=[];
   for(const item of requests){
    let expires=now+1800000;
    let person=item.relative;
    if(item.original!==undefined){
     const original=Number.isSafeInteger(item.original) && db.prepare(`SELECT o.starts,
      (SELECT relative FROM passengers WHERE visit=v.id) relative ${joins}
      JOIN openings target ON target.id=? AND target.salon=o.salon AND target.service=o.service AND target.master=o.master
      WHERE v.id=? AND v.client=? AND v.status='confirmed' AND o.starts>?
      AND NOT EXISTS(SELECT 1 FROM transfers t JOIN visits p ON p.id=t.proposal
       WHERE t.original=v.id AND p.status='pending' AND p.expires>?)`)
      .get(item.opening,item.original,user,now,now);
     if(!original)return fail('Перенос уже запрошен или запись недоступна');
     expires=Math.min(expires,Number(original.starts));
     person=original.relative;
    }else if(person!=null&&(!Number.isSafeInteger(person)||!db.prepare('SELECT 1 FROM relatives WHERE id=? AND owner=? AND archived=0').get(person,user))){
     return fail('Выберите профиль заново');
    }
    const slot=db.prepare('SELECT starts,ends,salon FROM openings WHERE id=?').get(item.opening);
    if(!slot||intervals.some(r=>r.salon!==slot.salon||((person??0)===r.person&&r.starts<slot.ends&&r.ends>slot.starts)))
     return fail('Выберите один салон и непересекающиеся услуги для каждого человека');
    intervals.push({...slot,person:person??0});
    const row=db.prepare(`INSERT INTO visits(opening,client,status,expires)
     SELECT o.id,?,'pending',MIN(?,o.starts) ${available} AND o.id=? AND s.owner<>? RETURNING id`)
     .get(user,expires,now,now,user,item.opening,user);
    if(!row)return fail('Это время недоступно');
    const price=quote(db,user,item);
    if(!price||(item.expected!==undefined&&item.expected!==price.price))return fail('Цена или промокод изменились. Проверьте условия ещё раз.');
    db.prepare('INSERT INTO visit_prices VALUES(?,?,?)').run(row.id,price.discount,price.price);
    if(person!=null)db.prepare('INSERT INTO passengers VALUES(?,?)').run(row.id,person);
    if(item.original!==undefined)db.prepare('INSERT INTO transfers VALUES(?,?)').run(row.id,item.original);
    ids.push(row.id);
   }
   db.exec('COMMIT');
   return [201,batch?{ids}:{id:ids[0]}];
  }catch(error){db.exec('ROLLBACK');throw error}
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
