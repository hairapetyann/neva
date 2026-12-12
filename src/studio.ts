import type {DatabaseSync} from 'node:sqlite';

function field(value: unknown) {
 return typeof value === 'string' ? value.trim().normalize('NFC') : '';
}

export function studio(db:DatabaseSync, owner:number, method:string, body:any) {
 const denied = [404,{error:'Запись не найдена'}];
 const invalid = [400,{error:'Проверьте поля формы'}];
 if(method==='GET'){
  const team=db.prepare(`SELECT e.*,a.email access_email,a.expires invite_expires,a.account IS NOT NULL connected
    FROM employees e JOIN salons s ON s.id=e.salon LEFT JOIN staff_access a ON a.employee=e.id
    WHERE s.owner=? ORDER BY e.name`).all(owner);
  const services=db.prepare(`SELECT p.*,e.name,e.salon FROM services p JOIN employees e ON e.id=p.employee
    JOIN salons s ON s.id=e.salon WHERE s.owner=? ORDER BY p.title`).all(owner);
  const history=db.prepare(`SELECT v.id,v.client,coalesce(c.name||' · '||c.phone,a.email) email,o.salon,o.starts,o.service,COALESCE((SELECT price FROM visit_prices WHERE visit=v.id),o.price) price,o.master,
    COALESCE(r.result,v.status) status,n.note
    FROM visits v JOIN openings o ON o.id=v.opening JOIN salons s ON s.id=o.salon
    JOIN accounts a ON a.id=v.client LEFT JOIN contacts c ON c.account=v.client AND c.salon=o.salon LEFT JOIN outcomes r ON r.visit=v.id
    LEFT JOIN client_notes n ON n.client=v.client AND n.salon=o.salon
    WHERE s.owner=? AND v.status='confirmed' ORDER BY o.starts DESC`).all(owner);
  return [200,{team,services,history}];
 }
 if(method!=='POST')return [405,{error:'Метод не поддерживается'}];
 const {salon,action}=body;
 if(!Number.isSafeInteger(salon)||!db.prepare('SELECT 1 FROM salons WHERE id=? AND owner=?').get(salon,owner))return denied;
 if(action==='employee'){
  const name=field(body.name), specialty=field(body.specialty);
  if(!name||name.length>100||specialty.length>100)return invalid;
  const row=db.prepare(`INSERT INTO employees(salon,staff_key,name,specialty) VALUES(?,?,?,?)
    ON CONFLICT(salon,staff_key) DO UPDATE SET name=excluded.name,specialty=excluded.specialty RETURNING id`)
    .get(salon,name.toLowerCase(),name,specialty);
  return [200,row];
 }
 if(action==='service'){
  const title=field(body.title);
  const {employee,price,minutes}=body;
  if(!title||title.length>100||![employee,price,minutes].every(Number.isSafeInteger)||
    price<0||price>100000000||minutes<5||minutes>480)return invalid;
  const row=db.prepare(`INSERT INTO services(employee,title,price,minutes)
    SELECT id,?,?,? FROM employees WHERE id=? AND salon=?
    ON CONFLICT(employee,title) DO UPDATE SET price=excluded.price,minutes=excluded.minutes,archived=0 RETURNING id`)
    .get(title,price,minutes,employee,salon);
  return row?[200,row]:denied;
 }
 if(action==='archive' && Number.isSafeInteger(body.id) && typeof body.archived==='boolean'){
  const row=db.prepare(`UPDATE services SET archived=? WHERE id=? AND employee IN
    (SELECT id FROM employees WHERE salon=?) RETURNING id`).get(Number(body.archived),body.id,salon);
  return row?[200,row]:denied;
 }
 if(action==='note' && Number.isSafeInteger(body.client) && typeof body.note==='string'){
  const note=field(body.note);
  if(note.length>500)return invalid;
  const row=db.prepare(`INSERT INTO client_notes(salon,client,note)
    SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM visits v JOIN openings o ON o.id=v.opening
      WHERE v.client=? AND o.salon=? AND v.status='confirmed')
    ON CONFLICT(salon,client) DO UPDATE SET note=excluded.note RETURNING client`)
    .get(salon,body.client,note,body.client,salon);
  return row?[200,row]:denied;
 }
 if(action==='outcome' && Number.isSafeInteger(body.id) && ['completed','absent'].includes(body.result)){
  const now=Date.now();
  const row=db.prepare(`INSERT INTO outcomes(visit,result,recorded)
    SELECT v.id,?,? FROM visits v JOIN openings o ON o.id=v.opening
    WHERE v.id=? AND v.status='confirmed' AND o.salon=? AND o.starts<=?
    ON CONFLICT(visit) DO NOTHING RETURNING visit`).get(body.result,now,body.id,salon,now);
  return row?[200,row]:[409,{error:'Визит ещё не начался или уже закрыт'}];
 }
 return invalid;
}
