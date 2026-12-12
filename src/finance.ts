import type {DatabaseSync} from 'node:sqlite';

const invalid=[400,{error:'Проверьте дату, сумму и описание'}];
const conflict=[409,{error:'Данные изменились. Обновите отчёт.'}];
const live='l.reversal IS NULL AND NOT EXISTS(SELECT 1 FROM ledger r WHERE r.reversal=l.id)';
const today=()=>new Date(Date.now()+14400000).toISOString().slice(0,10);
function validDay(day:string){
 return typeof day==='string'&&/^\d{4}-\d\d-\d\d$/.test(day)&&Number.isFinite(Date.parse(day))
  &&new Date(day).toISOString().slice(0,10)===day;
}

function report(db:DatabaseSync,salon:number,month:string){
 const entries=db.prepare(`SELECT l.*,e.name employeeName,
   EXISTS(SELECT 1 FROM ledger r WHERE r.reversal=l.id) reversed
   FROM ledger l LEFT JOIN employees e ON e.id=l.employee
   WHERE l.salon=? AND l.day LIKE ? ORDER BY l.day DESC,l.id DESC`).all(salon,month+'%');
 const periods=db.prepare('SELECT * FROM period_events WHERE salon=? AND month=? ORDER BY id DESC').all(salon,month);
 const eligible=db.prepare(`SELECT v.id,o.service,o.master,COALESCE((SELECT price FROM visit_prices WHERE visit=v.id),o.price) price,o.starts,
   COALESCE(SUM(CASE WHEN l.kind='payment' THEN l.amount ELSE 0 END),0) paid,
   COALESCE(SUM(CASE WHEN l.kind='refund' THEN l.amount ELSE 0 END),0) refunded
   FROM visits v JOIN openings o ON o.id=v.opening JOIN outcomes x ON x.visit=v.id AND x.result='completed'
   LEFT JOIN ledger l ON l.visit=v.id AND substr(l.day,1,7)<=? AND ${live}
   WHERE o.salon=? AND strftime('%Y-%m',o.starts/1000,'unixepoch','+4 hours')<=?
   GROUP BY v.id ORDER BY o.starts DESC`).all(month,salon,month);
 const visits=eligible.filter(v=>new Date(Number(v.starts)+14400000).toISOString().slice(0,7)===month);
 const employees=db.prepare('SELECT id,name FROM employees WHERE salon=? ORDER BY name').all(salon);
 const rules=db.prepare(`SELECT r.* FROM pay_rules r JOIN employees e ON e.id=r.employee
   WHERE e.salon=? AND r.month=? ORDER BY r.id DESC`).all(salon,month);
 const payroll=employees.map(person=>{
  const rate=rules.find(r=>r.employee===person.id);
  let net=0,paid=0;
  for(const item of entries){
   if(item.employee!==person.id||item.reversed||item.reversal)continue;
   if(item.kind==='payout')paid+=Number(item.amount);
   if(item.kind==='payment')net+=Number(item.amount);
   if(item.kind==='refund')net-=Number(item.amount);
  }
  const accrued=rate?Number(rate.base)+Math.round(net*Number(rate.percent)/100):null;
  return {...person,net,paid,base:rate?.base,percent:rate?.percent,accrued};
 });
 const plans=db.prepare('SELECT * FROM plan_events WHERE salon=? ORDER BY valid_from DESC').all(salon);
 return [200,{entries,periods,eligible,visits,payroll,plans,rules}];
}

function record(db:DatabaseSync,user:number,b:any){
 const {salon,month,action}=b;
 const note=typeof b.note==='string'?b.note.trim():'';
 if(!note||note.length>250)return invalid;
 const closed=!!db.prepare('SELECT closed FROM period_events WHERE salon=? AND month=? ORDER BY id DESC LIMIT 1').get(salon,month)?.closed;
 if(action==='close'||action==='reopen'){
  if(closed===(action==='close'))return conflict;
  db.prepare('INSERT INTO period_events(salon,author,recorded,month,closed,reason) VALUES(?,?,?,?,?,?)')
   .run(salon,user,Date.now(),month,Number(!closed),note);
  return [200,{ok:true}];
 }
 if(closed)return [409,{error:'Период закрыт. Сначала откройте его с указанием причины.'}];
 if(action==='rate'){
  if(![b.employee,b.base,b.percent].every(Number.isSafeInteger)||b.base<0||b.base>1000000000||b.percent<0||b.percent>100)return invalid;
  const result=db.prepare(`INSERT INTO pay_rules(employee,month,base,percent,author,recorded,reason)
    SELECT id,?,?,?,?,?,? FROM employees WHERE id=? AND salon=?`)
    .run(month,b.base,b.percent,user,Date.now(),note,b.employee,salon);
  return result.changes?[200,{ok:true}]:invalid;
 }
 if(typeof b.request!=='string'||!/^[a-zA-Z0-9-]{12,80}$/.test(b.request))return invalid;
 if(db.prepare('SELECT id FROM ledger WHERE salon=? AND request=?').get(salon,b.request))return conflict;
 let {day,kind,amount,visit,employee}=b;
 let reversal=null;
 if(action==='reverse'&&Number.isSafeInteger(b.id)){
  const original=db.prepare(`SELECT * FROM ledger l WHERE l.id=? AND l.salon=? AND ${live}`).get(b.id,salon);
  if(!original)return conflict;
  ({day,kind,amount,visit,employee}=original);
  reversal=b.id;
 }else if(action!=='record')return invalid;
 if(!validDay(day)||day.slice(0,7)!==month||day>today()||!Number.isSafeInteger(amount)||amount<=0||amount>1000000000)return invalid;
 if(kind==='payment'||kind==='refund'){
  if(!Number.isSafeInteger(visit))return invalid;
  const row=db.prepare(`SELECT COALESCE((SELECT price FROM visit_prices WHERE visit=v.id),o.price) price,o.starts,e.id employee FROM visits v JOIN openings o ON o.id=v.opening
   JOIN outcomes x ON x.visit=v.id AND x.result='completed'
   JOIN employees e ON e.salon=o.salon AND e.staff_key=o.master WHERE v.id=? AND o.salon=?`).get(visit,salon);
  if(!row||new Date(Number(row.starts)+14400000).toISOString().slice(0,10)>day)return invalid;
  employee=row.employee;
  const balance=db.prepare(`SELECT COALESCE(SUM(CASE WHEN kind='payment' THEN amount ELSE -amount END),0) total
    FROM ledger l WHERE visit=? AND ${live}`).get(visit);
  const next=Number(balance?.total)+amount*(kind==='payment'?1:-1)*(reversal?-1:1);
  if(next<0||next>Number(row.price))return [409,{error:'Сумма с учётом возвратов должна быть от нуля до цены визита'}];
 }else if(kind==='payout'){
  if(!Number.isSafeInteger(employee)||!db.prepare('SELECT 1 FROM employees WHERE salon=? AND id=?').get(salon,employee))return invalid;
  visit=null;
 }else if(kind==='expense'){
  visit=null;employee=null;
 }else return invalid;
 const row=db.prepare(`INSERT INTO ledger(salon,author,recorded,request,day,kind,amount,visit,employee,note,reversal)
  VALUES(?,?,?,?,?,?,?,?,?,?,?) RETURNING id`).get(salon,user,Date.now(),b.request,day,kind,amount,visit,employee,note,reversal);
 return [201,row];
}

export function finance(db:DatabaseSync,user:number,b:any){
 if(!Number.isSafeInteger(b.salon)||!db.prepare('SELECT 1 FROM salons WHERE id=? AND owner=?').get(b.salon,user))
  return [403,{error:'Доступ только для владельца салона'}];
 if(typeof b.month!=='string'||!validDay(b.month+'-01'))return invalid;
 if(b.action==='report')return report(db,b.salon,b.month);
 db.exec('BEGIN IMMEDIATE');
 try{
  const result=record(db,user,b);
  db.exec('COMMIT');
  return result;
 }catch(error){db.exec('ROLLBACK');throw error}
}
