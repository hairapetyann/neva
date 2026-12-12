import {randomBytes,createHash} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {mailProvider,sendMessage} from './mail.ts';

const hash=(code:string)=>createHash('sha256').update(code).digest('hex');
const denied=[403,{error:'Доступ к этому профилю закрыт'}];
const conflict=[409,{error:'Статус изменился. Обновите расписание.'}];
const assigned=` FROM staff_access a JOIN employees e ON e.id=a.employee
 JOIN salons s ON s.id=e.salon JOIN openings o ON o.salon=e.salon AND o.master=e.staff_key `;

export async function staff(db:DatabaseSync,user:number,method:string,b:any,origin:string){
 const now=Date.now();
 const day=Math.floor((now+14400000)/86400000);
 if(method==='GET'){
  const profiles=db.prepare(`SELECT e.id,e.name,e.specialty,s.name salon,coalesce(p.decision,1) decision,coalesce(p.finish,1) finish,s.address
   FROM staff_access a JOIN employees e ON a.employee=e.id JOIN salons s ON s.id=e.salon LEFT JOIN permissions p ON p.employee=e.id
   WHERE a.account=?`).all(user);
  const rows=db.prepare(`SELECT e.id employee,o.id opening,o.service,o.starts,o.ends,COALESCE((SELECT price FROM visit_prices WHERE visit=v.id),o.price) price,
   v.id visit,COALESCE(r.result,v.status,'free') status,v.expires,
   CASE WHEN v.status='confirmed' AND coalesce((SELECT identity FROM permissions WHERE employee=e.id),1) THEN coalesce((SELECT r.name FROM passengers t JOIN relatives r ON r.id=t.relative WHERE t.visit=v.id),(SELECT name FROM contacts WHERE account=v.client),c.email) END client,
   (SELECT old.starts FROM transfers t JOIN visits orig ON orig.id=t.original
    JOIN openings old ON old.id=orig.opening WHERE t.proposal=v.id) previous
   ${assigned}
   LEFT JOIN visits v ON v.opening=o.id AND
    (v.status='confirmed' OR (v.status='pending' AND v.expires>?))
   LEFT JOIN outcomes r ON r.visit=v.id LEFT JOIN accounts c ON c.id=v.client
   WHERE a.account=? AND o.id NOT IN (SELECT opening FROM unavailable)
    AND (o.starts>? OR v.id IS NOT NULL) ORDER BY o.starts`).all(now,user,now);
  if(!profiles.length)return [200,{profiles,rows}];
  const tasks=db.prepare('SELECT t.employee,t.task FROM shift_tasks t JOIN staff_access a ON a.employee=t.employee AND a.account=t.account WHERE t.account=? AND t.day=?').all(user,day);
  return [200,{profiles,rows,tasks,day}];
 }
 if(method!=='POST')return [405,{error:'Метод не поддерживается'}];
 if(b.action==='checklist'){
  if(!Number.isSafeInteger(b.employee)||!Number.isInteger(b.task)||b.task<0||b.task>3||typeof b.done!=='boolean'||b.day!==day)return conflict;
  if(!db.prepare('SELECT 1 FROM staff_access WHERE employee=? AND account=?').get(b.employee,user))return denied;
  db.prepare(b.done?'INSERT OR IGNORE INTO shift_tasks VALUES(?,?,?,?)':'DELETE FROM shift_tasks WHERE employee=? AND account=? AND day=? AND task=?').run(b.employee,user,day,b.task);
  return [200,{ok:true}];
 }
 if(b.action==='accept'){
  const code=typeof b.code==='string'?b.code.trim():'';
  const result=db.prepare(`UPDATE staff_access SET account=?,digest=NULL WHERE digest=? AND account IS NULL
    AND expires>? AND email=(SELECT email FROM accounts WHERE id=?) RETURNING employee`)
    .get(user,hash(code),now,user);
  return result?[200,result]:[403,{error:'Проверьте код, срок приглашения и адрес аккаунта'}];
 }
 if(b.action==='invite'||b.action==='revoke'){
  if(!Number.isSafeInteger(b.employee))return denied;
  const employee=db.prepare(`SELECT e.name,s.name salon FROM employees e JOIN salons s ON s.id=e.salon
    WHERE s.owner=? AND e.id=?`).get(user,b.employee);
  if(!employee)return denied;
  if(b.action==='revoke'){
   db.prepare('DELETE FROM staff_access WHERE employee=?').run(b.employee);
   return [200,{ok:true}];
  }
  const email=typeof b.email==='string'?b.email.trim().toLowerCase():'';
  if(!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)||email.length>254)
   return [400,{error:'Проверьте адрес мастера'}];
  if(!mailProvider())return [503,{error:'Настройте отправку писем'}];
  const code=randomBytes(18).toString('hex');
  const digest=hash(code);
  const inserted=db.prepare(`INSERT INTO staff_access(employee,email,digest,expires,issued)
   VALUES(?,?,?,?,?) ON CONFLICT(employee) DO UPDATE SET email=excluded.email,digest=excluded.digest,
   expires=excluded.expires,issued=excluded.issued WHERE staff_access.account IS NULL AND staff_access.issued<=?`)
   .run(b.employee,email,digest,now+86400000,now,now-60000);
  if(!inserted.changes)return [409,{error:'Мастер уже подключён или письмо отправлено менее минуты назад'}];
  try{
   await sendMessage(email,{subject:'Néva · Приглашение мастера',
    text:`Салон «${employee.salon}» приглашает вас в профиль «${employee.name}». Войдите в Néva с этим адресом или зарегистрируйтесь как клиент. Откройте «Кабинет мастера» и вставьте код в течение 24 часов.\n${origin}/staff\n\n${code}`});
   return [200,{ok:true}];
  }catch{
   db.prepare('DELETE FROM staff_access WHERE digest=?').run(digest);
   return [502,{error:'Не удалось отправить приглашение. Проверьте почтовый сервис.'}];
  }
 }
 if(!Number.isSafeInteger(b.visit))return denied;
 const permitted=`SELECT v.id ${assigned} JOIN visits v ON v.opening=o.id
  WHERE a.account=? AND v.client<>? AND v.id=? AND coalesce((SELECT ${['confirmed','declined'].includes(b.action)?'decision':'finish'} FROM permissions WHERE employee=e.id),1)`;
 if(['confirmed','declined'].includes(b.action)){
  const result=db.prepare(`UPDATE visits SET status=? WHERE status='pending' AND expires>?
    AND id IN (${permitted} AND o.starts>?) RETURNING id`).get(b.action,now,user,user,b.visit,now);
  return result?[200,result]:conflict;
 }
 if(['completed','absent'].includes(b.action)){
  const result=db.prepare(`INSERT INTO outcomes(visit,result,recorded)
    SELECT id,?,? FROM visits WHERE status='confirmed' AND id IN (${permitted} AND o.starts<=?)
    ON CONFLICT(visit) DO NOTHING RETURNING visit`).get(b.action,now,user,user,b.visit,now);
  return result?[200,result]:conflict;
 }
 return [400,{error:'Неизвестное действие'}];
}
