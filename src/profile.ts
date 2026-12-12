import jpeg from 'jpeg-js';
import type {DatabaseSync} from 'node:sqlite';
import {randomInt,createHash} from 'node:crypto';
import {sendMessage,mailProvider} from './mail.ts';
import {isAdmin} from './admin.ts';
const digest=(id:number,code:string)=>createHash('sha256').update(id+':'+code).digest('hex');

export async function profile(db:DatabaseSync,id:number,session:string,b:any,send=sendMessage,ready=!!mailProvider()):Promise<[number,object]>{
 const now=Date.now();
 const row=db.prepare(`SELECT a.email,p.name,p.phone,p.city,p.verified FROM accounts a
 LEFT JOIN profiles p ON p.account=a.id WHERE a.id=?`).get(id)!;
 const bad:[number,object]=[400,{error:'Проверьте данные'}];
 if(b.action==='portrait'){
  if(b.image===null)db.prepare('DELETE FROM portraits WHERE account=?').run(id);
  else{
   if(typeof b.image!=='string'||b.image.length>150000)return bad;
   let data;
   try{
    const pic=jpeg.decode(Buffer.from(b.image,'base64'),{maxResolutionInMP:0.2,maxMemoryUsageInMB:24});
    if(pic.width!==pic.height||pic.width>384)return bad;
    data=jpeg.encode(pic,88).data;
   }catch{return bad}
   db.prepare('INSERT OR REPLACE INTO portraits VALUES(?,?)').run(id,data);
  }
  return [200,{ok:true}];
 }
 if(b.action==='readPortrait'){
  const pic=db.prepare('SELECT image FROM portraits WHERE account=?').get(id);
  return [200,{image:pic?Buffer.from(pic.image as Uint8Array).toString('base64'):null}];
 }
 if(b.action==='get'){
  const other=db.prepare('SELECT count(*) n FROM sessions WHERE account=? AND expires>? AND token<>?').get(id,now,session);
  return [200,{...row,other:other?.n,admin:isAdmin(db,id),ready}];
 }
 if(b.action==='logoutOthers'){
  db.prepare('DELETE FROM sessions WHERE account=? AND token<>?').run(id,session);
  return [200,{ok:true}];
 }
 if(b.action==='save'){
  if(![b.name,b.phone,b.city].every(s=>typeof s==='string'&&s.length<=80)||
   (b.phone.trim()&&!/^\+?[0-9]{7,15}$/.test(b.phone.replace(/[ ()-]/g,''))))return bad;
  db.prepare(`INSERT INTO profiles(account,name,phone,city) VALUES(?,?,?,?) ON CONFLICT(account)
    DO UPDATE SET name=excluded.name,phone=excluded.phone,city=excluded.city`).run(id,b.name.trim(),b.phone.trim(),b.city.trim());
  return [200,{ok:true}];
 }
 if(row.verified)return [409,{error:'Почта уже подтверждена'}];
 if(b.action==='send'){
  if(!ready)return [503,{error:'Отправка почты не настроена'}];
  const code=String(randomInt(100000,1000000));
  const key=digest(id,code);
  const changed=db.prepare(`INSERT INTO verification_codes(account,digest,created) VALUES(?,?,?)
   ON CONFLICT(account) DO UPDATE SET digest=excluded.digest,created=excluded.created,attempts=0
   WHERE verification_codes.created<=?`).run(id,key,now,now-60000);
  if(!changed.changes)return [429,{error:'Запросите новый код через минуту'}];
  try{
   await send(String(row.email),{subject:'Néva · Подтверждение почты',text:'Код подтверждения Néva: '+code+'. Действует 10 минут. Никому его не сообщайте.',
    html:'<div style="padding:28px;background:#fcebf1;color:#392330;font:16px Arial"><h2>Néva</h2>Введите код в профиле<p style="font-size:30px;letter-spacing:6px">'+code+'</p>Код действует 10 минут. Никому его не сообщайте.</div>'});
  }catch{return [503,{error:'Ошибка отправки. Повторите через минуту.'}]}
  return [200,{ok:true}];
 }
 if(b.action==='verify'&&typeof b.code==='string'&&/^\d{6}$/.test(b.code)){
  const check=db.prepare(`UPDATE verification_codes SET attempts=attempts+1 WHERE account=? AND attempts<5
    AND created>? RETURNING digest`).get(id,now-600000);
  if(check?.digest!==digest(id,b.code))return [400,{error:'Код неверен или истёк. После пяти попыток запросите новый.'}];
  db.prepare('INSERT INTO profiles(account,verified) VALUES(?,?) ON CONFLICT(account) DO UPDATE SET verified=excluded.verified').run(id,now);
  db.prepare('DELETE FROM verification_codes WHERE account=?').run(id);
  return [200,{ok:true}];
 }
 return bad;
}

export function support(db:DatabaseSync,id:number,b:any):[number,object]{
 const staff=b.staff===true;
 const denied:[number,object]=[403,{error:'Нет доступа к обращению'}];
 if(staff&&!isAdmin(db,id))return denied;
 const now=Date.now();
 const bad:[number,object]=[400,{error:'Проверьте тему и текст обращения'}];
 if(b.action==='list'){
  const rows=db.prepare('SELECT * FROM tickets WHERE (? OR owner=?) ORDER BY closed,updated DESC,id DESC').all(+staff,id);
  return [200,{rows}];
 }
 if(b.action==='create'||b.action==='reply'){
  if(typeof b.message!=='string'||!b.message.trim()||b.message.length>1500)return bad;
  if(db.prepare('SELECT 1 FROM ticket_messages WHERE author=? AND recorded>? LIMIT 1 OFFSET 9').get(id,now-60000))return [429,{error:'Повторите через минуту'}];
 }
 let ticket=b.ticket;
 if(b.action==='create'){
  if(staff||!['Запись','Жалоба','Аккаунт','Другое'].includes(b.category)||typeof b.subject!=='string'||!b.subject.trim()||b.subject.length>120)return bad;
 }else{
  if(!Number.isSafeInteger(ticket))return bad;
  const row=db.prepare('SELECT * FROM tickets WHERE id=? AND (owner=? OR ?)').get(ticket,id,+staff);
  if(!row)return denied;
  if(b.action==='read')return [200,{messages:db.prepare('SELECT message,staff,recorded FROM ticket_messages WHERE ticket=? ORDER BY id').all(ticket)}];
  if(b.action==='close'&&typeof b.closed==='boolean'){
   db.prepare('UPDATE tickets SET closed=?,updated=? WHERE id=?').run(+b.closed,now,ticket);
   return [200,{ok:true}];
  }
  if(b.action!=='reply'||row.closed)return bad;
 }
 db.exec('BEGIN IMMEDIATE');
 try{
  if(b.action==='create')ticket=db.prepare('INSERT INTO tickets(owner,category,subject,updated) VALUES(?,?,?,?)').run(id,b.category,b.subject.trim(),now).lastInsertRowid;
  db.prepare('INSERT INTO ticket_messages(ticket,author,message,recorded,staff) VALUES(?,?,?,?,?)').run(ticket,id,b.message.trim(),now,+staff);
  db.prepare('UPDATE tickets SET updated=? WHERE id=?').run(now,ticket);
  db.exec('COMMIT');return [200,{ticket}];
 }catch(e){db.exec('ROLLBACK');throw e}
}
