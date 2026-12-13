import type {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
type Reply=[number,object];
const denied:Reply=[403,{error:'Нет доступа'}];
const bad:Reply=[400,{error:'Проверьте данные'}];
const conflict:Reply=[409,{error:'Период занят или содержит активную запись'}];
const integer=Number.isSafeInteger;
const label=(s:any)=>typeof s==='string'&&s.trim().length>0&&s.length<=80;
const fields=['decision','finish','identity','stock','stats'];

export function operations(db:DatabaseSync,user:number,b:any):Reply{
 const now=Date.now();
 if(b.action==='family'){
  db.prepare('INSERT OR IGNORE INTO referral_codes VALUES(?,?)').run(user,randomBytes(12).toString('hex'));
  const people=db.prepare('SELECT id,name FROM relatives WHERE owner=? AND archived=0 ORDER BY id').all(user);
  const code=db.prepare('SELECT code FROM referral_codes WHERE owner=?').get(user)!.code;
  const counts=db.prepare(`SELECT COUNT(*) joined,coalesce(sum(exists(select 1 from visits v join outcomes x on x.visit=v.id
   where v.client=r.invitee and x.result='completed')),0) active FROM referrals r WHERE referrer=?`).get(user);
  return [200,{people,code,...counts}];
 }
 if(b.action==='relative'&&label(b.name)){
  db.prepare('INSERT INTO relatives(owner,name) VALUES(?,?)').run(user,b.name.trim());return [201,{ok:true}];
 }
 if(b.action==='archive'&&integer(b.id)){
  db.prepare('UPDATE relatives SET archived=1 WHERE id=? AND owner=?').run(b.id,user);return [200,{ok:true}];
 }
 if(b.action==='branches'){
  return [200,db.prepare(`SELECT DISTINCT s.id,s.name,s.address,s.owner=? owner FROM salons s
   LEFT JOIN employees e ON e.salon=s.id LEFT JOIN staff_access a ON a.employee=e.id
   LEFT JOIN permissions p ON p.employee=e.id
   WHERE s.owner=? OR (a.account=? AND (p.stock OR p.stats))`).all(user,user,user)];
 }
 if(!integer(b.salon))return bad;
 const salon=b.salon;
 const owner=!!db.prepare('SELECT 1 FROM salons WHERE id=? AND owner=?').get(salon,user);
 const grant=db.prepare(`SELECT MAX(p.stock) stock,MAX(p.stats) stats FROM permissions p
  JOIN staff_access a ON a.employee=p.employee JOIN employees e ON e.id=a.employee
  WHERE a.account=? AND e.salon=?`).get(user,salon)!;
 const stock=owner||!!grant.stock,stats=owner||!!grant.stats;
 if(!stock&&!stats)return denied;
 if(b.action==='overview'){
  const result:any={owner,stock,stats};
  if(owner){
   result.team=db.prepare(`SELECT e.id,e.name,p.decision,p.finish,p.identity,p.stock,p.stats FROM employees e
    LEFT JOIN permissions p ON p.employee=e.id WHERE e.salon=?`).all(salon);
   result.absences=db.prepare(`SELECT a.*,e.name FROM absences a JOIN employees e ON e.id=a.employee
    WHERE e.salon=? AND a.ends>? ORDER BY a.starts`).all(salon,now);
  }
  if(stock){
   result.items=db.prepare(`SELECT m.*,coalesce(sum(d.delta),0) balance FROM materials m LEFT JOIN movements d ON d.material=m.id
    WHERE m.salon=? GROUP BY m.id ORDER BY m.name`).all(salon);
   result.moves=db.prepare(`SELECT d.*,m.name,m.unit FROM movements d JOIN materials m ON m.id=d.material
    WHERE m.salon=? ORDER BY d.id DESC LIMIT 100`).all(salon);
   result.services=db.prepare('SELECT s.id,s.title,e.name FROM services s JOIN employees e ON e.id=s.employee WHERE e.salon=? AND s.archived=0').all(salon);
   result.recipes=db.prepare('SELECT r.* FROM recipes r JOIN materials m ON m.id=r.material WHERE m.salon=? AND r.quantity>0').all(salon);
  }
  if(stats){
   const days=[7,30,90,365].includes(b.days)?b.days:30;
   const from=b.calendarDays===true?Math.floor((now+14400000)/86400000)*86400000-14400000-(days-1)*86400000:now-days*86400000;
   const rows=db.prepare(`SELECT o.master,o.service,coalesce(p.price,o.price) price,o.starts,o.ends,v.client,x.result,
    EXISTS(SELECT 1 FROM visits prev JOIN outcomes y ON y.visit=prev.id JOIN openings old ON old.id=prev.opening
     WHERE prev.client=v.client AND old.salon=o.salon AND y.result='completed' AND old.starts<o.starts) returningClient
    FROM openings o LEFT JOIN visits v ON v.opening=o.id AND v.status='confirmed'
    LEFT JOIN outcomes x ON x.visit=v.id LEFT JOIN visit_prices p ON p.visit=v.id
    WHERE o.salon=? AND o.starts>=? AND o.starts<=? AND o.id NOT IN (SELECT opening FROM unavailable)`).all(salon,from,now);
   const done=rows.filter(x=>x.result==='completed');
   const clients=new Set(done.map(x=>x.client)).size;
   const repeat=new Set(done.filter(x=>x.returningClient).map(x=>x.client)).size;
   const sum=(xs:any[])=>xs.reduce((n,r)=>n+Number(r.price),0);
   const split=(key:string)=>Array.from(new Set(rows.map(r=>r[key])),name=>{
    const group=rows.filter(r=>r[key]===name),completed=group.filter(r=>r.result==='completed');
    const minutes=(xs:any[])=>xs.reduce((n,r)=>n+r.ends-r.starts,0);
    return {name,completed:completed.length,total:sum(completed),occupancy:Math.round(100*minutes(group.filter(r=>r.client))/minutes(group))};
   });
   if(owner&&b.calendarDays===true){
    const daily=Array.from({length:days},(_,i)=>({starts:from+i*86400000,total:0,count:0}));
    for(const row of done){
     const bucket=daily[Math.floor((row.starts-from)/86400000)];
     bucket.total+=Number(row.price);bucket.count++;
    }
    const rating=db.prepare(`SELECT count(*) n,round(avg(r.stars),1) stars FROM visible_reviews r
     JOIN visits v ON v.id=r.visit JOIN openings o ON o.id=v.opening WHERE o.salon=? AND r.created BETWEEN ? AND ?`).get(salon,from,now);
    const profile=db.prepare(`SELECT s.published,b.slug FROM showcases s LEFT JOIN salon_brand b ON b.salon=s.salon WHERE s.salon=?`).get(salon);
    const available=db.prepare(`SELECT count(*) n FROM openings o WHERE salon=? AND starts>?
     AND id NOT IN (SELECT opening FROM unavailable)
     AND NOT EXISTS(SELECT 1 FROM visits v WHERE v.opening=o.id AND (v.status='confirmed' OR (v.status='pending' AND v.expires>?)))`).get(salon,now,now);
    const channels=db.prepare('SELECT source,sum(views) views FROM channel_views WHERE salon=? AND day_start BETWEEN ? AND ? GROUP BY source').all(salon,from,now);
    result.dashboard={daily,rating,profile,channels,available:available!.n};
   }
   result.analytics={clients,repeat,completed:done.length,absent:rows.filter(x=>x.result==='absent').length,
    total:sum(done),average:done.length?Math.round(sum(done)/done.length):0,masters:split('master'),services:split('service')};
  }
  return [200,result];
 }
 const hasEmployee=integer(b.employee)&&db.prepare('SELECT 1 FROM employees WHERE id=? AND salon=?').get(b.employee,salon);
 if(b.action==='rights'){
  if(!owner||!hasEmployee)return denied;
  if(!fields.every(f=>typeof b[f]==='boolean'))return bad;
  db.prepare('INSERT OR REPLACE INTO permissions VALUES(?,?,?,?,?,?)').run(b.employee,...fields.map(f=>Number(b[f])));
 }else if(b.action==='absence'){
  if(!owner||!hasEmployee)return denied;
  if(!['break','day','leave'].includes(b.kind)||![b.starts,b.ends].every(integer)||b.starts>=b.ends||b.ends<=now||b.ends-b.starts>366*86400000)return bad;
  const inserted=db.prepare(`INSERT INTO absences(employee,starts,ends,kind)
   SELECT e.id,?,?,? FROM employees e WHERE e.id=? AND e.salon=? AND NOT EXISTS(
    SELECT 1 FROM openings o JOIN visits v ON v.opening=o.id WHERE o.salon=e.salon AND o.master=e.staff_key
    AND o.starts<? AND o.ends>? AND (v.status='confirmed' OR (v.status='pending' AND v.expires>?)))
   AND NOT EXISTS(SELECT 1 FROM absences a WHERE a.employee=e.id AND a.starts<? AND a.ends>?)`)
   .run(b.starts,b.ends,b.kind,b.employee,salon,b.ends,b.starts,now,b.ends,b.starts);
  if(!inserted.changes)return conflict;
 }else if(b.action==='removeAbsence'&&integer(b.id)&&owner){
  db.prepare('DELETE FROM absences WHERE id=? AND employee IN (SELECT id FROM employees WHERE salon=?)').run(b.id,salon);
 }else if(stock&&b.action==='material'&&label(b.name)&&label(b.unit)&&integer(b.minimum)&&b.minimum>=0){
  if(!db.prepare('INSERT OR IGNORE INTO materials(salon,name,unit,minimum) VALUES(?,?,?,?)').run(salon,b.name.trim(),b.unit.trim(),b.minimum).changes)
   return [409,{error:'Такой материал уже существует'}];
 }else if(stock&&integer(b.material)&&integer(b.quantity)&&Math.abs(b.quantity)<=1e9){
  if(!db.prepare('SELECT 1 FROM materials WHERE id=? AND salon=?').get(b.material,salon))return denied;
  if(b.action==='move'&&b.quantity&&label(b.reason)){
   db.prepare('INSERT INTO movements(material,delta,reason,actor,recorded) VALUES(?,?,?,?,?)').run(b.material,b.quantity,b.reason.trim(),user,now);
  }else if(b.action==='recipe'&&owner&&integer(b.service)&&b.quantity>=0){
   if(!db.prepare('SELECT 1 FROM services s JOIN employees e ON e.id=s.employee WHERE s.id=? AND e.salon=?').get(b.service,salon))return denied;
   db.prepare('INSERT OR REPLACE INTO recipes VALUES(?,?,?)').run(b.service,b.material,b.quantity);
  }else return bad;
 }else return bad;
 return [200,{ok:true}];
}
