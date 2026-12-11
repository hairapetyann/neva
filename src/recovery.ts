import {randomBytes,createHash,scrypt} from 'node:crypto';
import {promisify} from 'node:util';
import type {DatabaseSync} from 'node:sqlite';
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const derive=promisify(scrypt);
export async function recover(db:DatabaseSync,path:string,input:any,origin:string){
 const now=Date.now();
 if(path==='/forgot'){
  if(!process.env.RESEND_API_KEY||!process.env.MAIL_FROM)return [503,{error:'Отправка писем пока не настроена'}];
  const email=String(input.email||'').trim().toLowerCase();
  if(!/^\S+@\S+\.\S+$/.test(email)||email.length>254)return [400,{error:'Проверьте email'}];
  db.prepare('DELETE FROM resets WHERE expires<=?').run(now);
  const account=db.prepare('SELECT id FROM accounts WHERE email=?').get(email);
  if(account&&!db.prepare('SELECT 1 FROM resets WHERE account=? AND expires>?').get(account.id,now+14*60000)){
   const token=randomBytes(32).toString('hex');
   db.prepare('INSERT INTO resets VALUES(?,?,?)').run(hash(token),account.id,now+15*60000);
   void fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:process.env.MAIL_FROM,to:[email],subject:'Néva · Восстановление пароля',text:'Ссылка действует 15 минут: '+origin+'/recovery#'+token})}).then(r=>{if(!r.ok)throw Error()}).catch(()=>{db.prepare('DELETE FROM resets WHERE token=?').run(hash(token));console.error('Password reset email delivery failed')});
  }
  return [200,{ok:true}];
 }
 if(typeof input.token!=='string'||!/^([a-f0-9]{64})$/.test(input.token)||typeof input.password!=='string'||input.password.length<12||input.password.length>256)return [400,{error:'Проверьте ссылку и пароль (от 12 символов)'}];
 const token=hash(input.token);
 const lookup=db.prepare('SELECT account FROM resets WHERE token=? AND expires>?');
 if(!lookup.get(token,now))return [400,{error:'Ссылка недействительна'}];
 const salt=randomBytes(16).toString('hex'), key=await derive(input.password,salt,64) as Buffer;
 db.exec('BEGIN IMMEDIATE');
 try{
  const row=lookup.get(token,Date.now());
  if(!row){db.exec('ROLLBACK');return [400,{error:'Ссылка недействительна'}]}
  db.prepare('UPDATE accounts SET salt=?,hash=? WHERE id=?').run(salt,key.toString('hex'),row.account);
  db.prepare('DELETE FROM sessions WHERE account=?').run(row.account);
  db.prepare('DELETE FROM resets WHERE account=?').run(row.account);
  db.exec('COMMIT');return [200,{ok:true}];
 }catch(e){db.exec('ROLLBACK');throw e}
}
