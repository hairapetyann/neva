import type {DatabaseSync} from 'node:sqlite';

export function booking(db:DatabaseSync, user:number, method:string, path:string, body:any) {
 const now=Date.now();
 const joins=' FROM visits v JOIN openings o ON o.id=v.opening JOIN salons s ON s.id=o.salon ';
 const active="(v.status='confirmed' OR (v.status='pending' AND v.expires>?))";
 const available=` FROM openings o JOIN salons s ON s.id=o.salon WHERE o.starts>? AND NOT EXISTS
 (SELECT 1 FROM visits v WHERE v.opening=o.id AND (${active} OR (v.client=? AND v.status='declined')))`;
 if(method==='GET' && path==='/api/openings')
  return [200,db.prepare('SELECT o.*,s.name,s.address'+available+' ORDER BY o.starts').all(now,now,user)];
 if(method==='GET' && path==='/api/visits')
  return [200,db.prepare(`SELECT v.id,o.service,o.master,o.price,o.starts,s.name,s.address,
   CASE WHEN v.status='pending' AND v.expires<=? THEN 'expired' ELSE v.status END status,
   s.owner=? AS managing,v.client=? AS mine ${joins} WHERE v.client=? OR s.owner=? ORDER BY o.starts`).all(now,user,user,user,user)];
 if(method!=='POST')return [405,{error:'Метод не поддерживается'}];
 if(path==='/api/openings'){
  const {salon,service,master,starts,minutes,price}=body;
  if(![service,master].every(x=>typeof x==='string'&&x.trim()&&x.length<=100)||
   ![salon,starts,minutes,price].every(Number.isSafeInteger)||starts<=now||starts>now+366*86400000||
   minutes<5||minutes>480||price<0||price>100000000)return [400,{error:'Проверьте параметры окна'}];
  const end=starts+minutes*60000;
  const row=db.prepare(`INSERT INTO openings(salon,service,master,starts,ends,price)
   SELECT id,?,?,?,?,? FROM salons WHERE id=? AND owner=? AND NOT EXISTS
   (SELECT 1 FROM openings WHERE salon=? AND master=? AND starts<? AND ends>?) RETURNING id`)
   .get(service.trim(),master.trim().normalize('NFC').toLowerCase(),starts,end,price,salon,user,salon,master.trim().normalize('NFC').toLowerCase(),end,starts);
  return row?[201,row]:[409,{error:'Окно пересекается с расписанием или салон недоступен'}];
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
