import type {DatabaseSync} from 'node:sqlite';
import jpeg from 'jpeg-js';

export function publicSalon(db:DatabaseSync,id:number){
 const salon=db.prepare(`SELECT s.id,s.name,s.address,p.description,b.slug,b.logo IS NOT NULL hasLogo,b.cover IS NOT NULL hasCover FROM visible_salons s LEFT JOIN salon_brand b ON b.salon=s.id
  JOIN showcases p ON p.salon=s.id WHERE s.id=? AND p.published=1`).get(id);
 if(!salon)return null;
 const team=db.prepare('SELECT id,name,specialty,staff_key FROM employees WHERE salon=? ORDER BY name').all(id);
 const services=db.prepare(`SELECT p.employee,p.title,p.price,p.minutes FROM services p
  JOIN employees e ON e.id=p.employee WHERE e.salon=? AND p.archived=0 ORDER BY p.title`).all(id);
 const photos=db.prepare(`SELECT p.id,p.employee,p.caption FROM portfolio p JOIN employees e
  ON e.id=p.employee WHERE e.salon=? ORDER BY p.id DESC`).all(id);
 const reviews=db.prepare(`SELECT r.stars,r.comment,o.service,o.master FROM visible_reviews r
  JOIN visits v ON v.id=r.visit JOIN openings o ON o.id=v.opening
  WHERE o.salon=? ORDER BY r.created DESC LIMIT 50`).all(id);
 return {salon,team,services,photos,reviews};
}

export function settings(db:DatabaseSync,owner:number){
 const profiles=db.prepare(`SELECT p.*,b.slug FROM showcases p LEFT JOIN salon_brand b ON b.salon=p.salon JOIN salons s ON s.id=p.salon WHERE s.owner=?`).all(owner);
 const photos=db.prepare(`SELECT p.id,p.caption,p.employee,e.name,e.salon FROM portfolio p JOIN employees e
  ON e.id=p.employee JOIN salons s ON s.id=e.salon WHERE s.owner=? ORDER BY p.id DESC`).all(owner);
 const shifts=db.prepare(`SELECT h.*,e.name,e.salon,p.title FROM shifts h JOIN services p ON p.id=h.service
  JOIN employees e ON e.id=p.employee JOIN salons s ON s.id=e.salon WHERE s.owner=? ORDER BY h.id DESC`).all(owner);
 return {profiles,photos,shifts};
}

const dayMs=86400000;
function day(value:string){
 if(typeof value!=='string'||!/^\d{4}-\d\d-\d\d$/.test(value))return NaN;
 const n=Date.parse(value);
 return Number.isFinite(n)&&new Date(n).toISOString().startsWith(value)?n:NaN;
}
function minutes(value:string){
 if(typeof value!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))return NaN;
 return Number(value.slice(0,2))*60+Number(value.slice(3));
}

export function manage(db:DatabaseSync,owner:number,method:string,b:any){
 if(method==='GET')return [200,settings(db,owner)];
 const denied=[404,{error:'Объект недоступен'}];
 const invalid=[400,{error:'Проверьте параметры'}];
 if(method!=='POST'||!Number.isSafeInteger(b.salon)||
   !db.prepare('SELECT 1 FROM salons WHERE id=? AND owner=?').get(b.salon,owner))return denied;
 if(b.action==='profile'&&typeof b.description==='string'&&b.description.length<=1000&&typeof b.published==='boolean'){
  db.prepare('INSERT OR REPLACE INTO showcases VALUES(?,?,?)').run(b.salon,b.description.trim(),Number(b.published));
  return [200,{ok:true}];
 }
 if(b.action==='remove'&&Number.isSafeInteger(b.id)){
  const r=db.prepare('DELETE FROM portfolio WHERE id=? AND employee IN (SELECT id FROM employees WHERE salon=?)').run(b.id,b.salon);
  return r.changes?[200,{ok:true}]:denied;
 }
 if(b.action==='photo'){
  if(!Number.isSafeInteger(b.employee)||!db.prepare('SELECT 1 FROM employees WHERE id=? AND salon=?').get(b.employee,b.salon))return denied;
  if(typeof b.caption!=='string'||b.caption.length>120||typeof b.image!=='string')return invalid;
  const count=db.prepare('SELECT COUNT(*) n FROM portfolio WHERE employee=?').get(b.employee);
  if(Number(count?.n)>=12)return [409,{error:'У мастера уже 12 фотографий'}];
  let image;
  try{
   const {width,height,data}=jpeg.decode(Buffer.from(b.image,'base64'),{maxResolutionInMP:2,maxMemoryUsageInMB:96});
   image=jpeg.encode({width,height,data},85).data;
  }catch{return [400,{error:'Не удалось прочитать фотографию'}]}
  db.prepare('INSERT INTO portfolio(employee,caption,image) VALUES(?,?,?)').run(b.employee,b.caption.trim(),image);
  return [201,{ok:true}];
 }
 if(b.action!=='generate'||!Number.isSafeInteger(b.service))return invalid;
 const service=db.prepare(`SELECT p.*,e.staff_key FROM services p JOIN employees e ON e.id=p.employee
  WHERE p.id=? AND e.salon=? AND p.archived=0`).get(b.service,b.salon);
 if(!service)return denied;
 const first=day(b.first),last=day(b.last),start=minutes(b.start),finish=minutes(b.finish);
 const now=Date.now(),today=Math.floor((now+14400000)/dayMs)*dayMs;
 const duration=Number(service.minutes);
 if(![first,last,start,finish,b.pause].every(Number.isSafeInteger)||first<today||last<first||
    last-first>30*dayMs||last>today+365*dayMs||finish-start<duration||b.pause<0||b.pause>180||
    !Array.isArray(b.days)||!b.days.length||!b.days.every((x:number)=>Number.isInteger(x)&&x>=0&&x<=6)||
    !Array.isArray(b.off)||!b.off.every((x:string)=>day(x)>=first&&day(x)<=last))return invalid;
 const insert=db.prepare(`INSERT INTO openings(salon,service,master,starts,ends,price)
  SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM openings
  WHERE salon=? AND master=? AND starts<? AND ends>?) RETURNING id`);
 const link=db.prepare('INSERT INTO shift_openings VALUES(?,?)');
 let created=0,skipped=0;
 db.exec('SAVEPOINT generate_shift');
 try{
  const shift=db.prepare(`INSERT INTO shifts(service,first_day,last_day,weekdays,start_time,finish_time,pause,exceptions)
    VALUES(?,?,?,?,?,?,?,?)`).run(b.service,b.first,b.last,b.days.join(','),b.start,b.finish,b.pause,b.off.join(',')).lastInsertRowid;
  for(let d=first;d<=last;d+=dayMs){
   const date=new Date(d);
   if(!b.days.includes(date.getUTCDay())||b.off.includes(date.toISOString().slice(0,10)))continue;
   for(let m=start;m+duration<=finish;m+=duration+b.pause){
    const from=d+(m-240)*60000,to=from+duration*60000;
    if(from<=now)continue;
    const slot=insert.get(b.salon,service.title,service.staff_key,from,to,service.price,b.salon,service.staff_key,to,from);
    if(!slot){skipped++;continue}
    link.run(slot.id,shift);
    created++;
   }
  }
  if(!created)db.exec('ROLLBACK TO generate_shift');
  db.exec('RELEASE generate_shift');
  return [200,{created,skipped}];
 }catch(error){db.exec('ROLLBACK TO generate_shift; RELEASE generate_shift');throw error}
}
