import type {DatabaseSync} from 'node:sqlite';
import {mailProvider,sendMessage} from './mail.ts';

export function reminders(db:DatabaseSync,user:number,method:string,b:any,now=Date.now(),ready=!!mailProvider()){
 if(method==='GET'){
  const items=db.prepare(`SELECT r.visit,r.hours,r.sent,r.attempts,r.next_try FROM visit_reminders r
   JOIN visits v ON v.id=r.visit JOIN openings o ON o.id=v.opening
   WHERE v.client=? AND v.status='confirmed' AND r.enabled=1 AND o.starts>?`).all(user,now);
  return [200,{ready,items}];
 }
 if(method!=='POST'||!Number.isSafeInteger(b.visit)||![2,24].includes(b.hours)||typeof b.enabled!=='boolean')
  return [400,{error:'Проверьте настройки напоминания'}];
 if(b.enabled&&!ready)return [503,{error:'Почта пока не настроена'}];
 const row=db.prepare(`SELECT o.starts FROM visits v JOIN openings o ON o.id=v.opening
  WHERE v.id=? AND v.client=? AND v.status='confirmed' AND o.starts>?
  AND NOT EXISTS(SELECT 1 FROM outcomes WHERE visit=v.id)`).get(b.visit,user,now);
 if(!row)return [404,{error:'Нет предстоящего подтверждённого визита'}];
 const due=Number(row.starts)-b.hours*3600000;
 if(b.enabled&&due<=now)return [409,{error:'Время напоминания уже прошло'}];
 db.prepare(`INSERT INTO visit_reminders(visit,hours,enabled,next_try) VALUES(?,?,?,?)
 ON CONFLICT(visit,hours) DO UPDATE SET enabled=excluded.enabled`).run(b.visit,b.hours,Number(b.enabled),due);
 return [200,{ok:true}];
}

// Lease one due reminder at a time. Recheck the booking before every send.
export async function deliver(db:DatabaseSync,send=sendMessage,clock=Date.now){
 for(let i=0;i<30;i++){
  const now=clock();
  const job=db.prepare(`UPDATE visit_reminders SET attempts=attempts+1,next_try=?
    WHERE rowid=(SELECT r.rowid FROM visit_reminders r JOIN visits v ON v.id=r.visit
     JOIN openings o ON o.id=v.opening WHERE r.enabled=1 AND r.sent IS NULL AND r.attempts<3
     AND r.next_try<=? AND v.status='confirmed' AND o.starts>?
     AND o.starts-r.hours*3600000>?
     AND NOT EXISTS(SELECT 1 FROM outcomes WHERE visit=v.id)
     ORDER BY r.next_try LIMIT 1) RETURNING visit,hours`).get(now+300000,now,now,now-1800000);
  if(!job)return;
  const visit=db.prepare(`SELECT a.email,o.starts FROM visits v JOIN accounts a ON a.id=v.client
   JOIN openings o ON o.id=v.opening WHERE v.id=?`).get(job.visit)!;
  const when=new Date(Number(visit.starts)).toLocaleString('ru-RU',{timeZone:'Asia/Yerevan',dateStyle:'long',timeStyle:'short'});
  const link=new URL('/booking',process.env.APP_ORIGIN||'http://localhost:3000').href;
  try{
   await send(String(visit.email),{subject:'Néva · Напоминание о визите',
    text:'Ваш визит запланирован на '+when+' по времени Еревана.\n\nПроверить запись или отключить напоминания: '+link});
  }catch{console.warn('Néva: ошибка доставки напоминания');continue}
  db.prepare('UPDATE visit_reminders SET sent=? WHERE visit=? AND hours=?').run(clock(),job.visit,job.hours);
 }
}
