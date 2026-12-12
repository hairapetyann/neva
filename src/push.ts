import {generateKeyPairSync,sign} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';

function identity(db:DatabaseSync){
 const query=db.prepare('SELECT * FROM push_identity WHERE id=1');
 const existing=query.get();
 if(existing)return existing;
 const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const {x,y}=pair.publicKey.export({format:'jwk'});
 const key=Buffer.concat([Buffer.from([4]),Buffer.from(x!,'base64url'),Buffer.from(y!,'base64url')]).toString('base64url');
 db.prepare('INSERT OR IGNORE INTO push_identity VALUES(1,?,?)').run(pair.privateKey.export({format:'pem',type:'pkcs8'}).toString(),key);
 return query.get()!;
}
function endpointAllowed(value:unknown){
 if(typeof value!=='string'||value.length>4096)return false;
 try{
  const url=new URL(value);
  return url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&!url.hash&&url.pathname.length>1&&
   ['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(url.hostname);
 }catch{return false}
}
function contact(){
 const email=process.env.PUSH_CONTACT||process.env.GMAIL_ADDRESS;
 if(email&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return 'mailto:'+email;
 if(process.env.APP_ORIGIN?.startsWith('https://'))return new URL(process.env.APP_ORIGIN).origin;
 return '';
}
export function push(db:DatabaseSync,session:string,b:any):[number,object]{
 if(b.action==='status')return [200,{ready:!!contact(),key:identity(db).public_key,
  enabled:!!db.prepare('SELECT 1 FROM push_devices WHERE session=?').get(session)}];
 if(b.action==='off'){
  db.prepare('DELETE FROM push_devices WHERE session=?').run(session);
  return [200,{ok:true}];
 }
 if(b.action!=='on'||!endpointAllowed(b.endpoint))return [400,{error:'Сервис уведомлений не поддерживается'}];
 if(!contact())return [503,{error:'Не задан контакт для уведомлений'}];
 db.prepare('INSERT OR REPLACE INTO push_devices(session,endpoint,cursor) VALUES(?,?,(SELECT coalesce(max(id),0) FROM notices))').run(session,b.endpoint);
 return [200,{ok:true}];
}

const encode=(value:object)=>Buffer.from(JSON.stringify(value)).toString('base64url');
// Empty Web Push message. No account or visit information leaves the server.
export async function sendPush(db:DatabaseSync,request=fetch,subject=contact()){
 if(!subject)return;
 const jobs=db.prepare(`SELECT p.session,p.endpoint,max(n.id) last FROM push_devices p
 JOIN sessions s ON s.token=p.session JOIN notices n ON n.recipient=s.account AND n.id>p.cursor AND n.seen=0
 WHERE s.expires>? AND p.retry<=? GROUP BY p.session ORDER BY p.retry LIMIT 25`).all(Date.now(),Date.now());
 for(const job of jobs){
  const destination=String(job.endpoint);
  if(!endpointAllowed(destination))continue;
  const claim=db.prepare('UPDATE push_devices SET retry=? WHERE session=? AND endpoint=? AND retry<=? AND cursor<?')
   .run(Date.now()+60000,job.session,destination,Date.now(),job.last);
  if(!claim.changes)continue;
  const key=identity(db);
  const data=encode({typ:'JWT',alg:'ES256'})+'.'+encode({aud:new URL(destination).origin,exp:Math.floor(Date.now()/1000)+3600,sub:subject});
  const signature=sign('sha256',Buffer.from(data),{key:String(key.private_key),dsaEncoding:'ieee-p1363'}).toString('base64url');
  let status=0;
  try{
   const response=await request(destination,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{TTL:'900',Authorization:'vapid t='+data+'.'+signature+', k='+key.public_key}});
   status=response.status;
   await response.body?.cancel();
  }catch{}
  if(status===410||status===404)db.prepare('DELETE FROM push_devices WHERE session=? AND endpoint=?').run(job.session,destination);
  else if(status>=200&&status<300)db.prepare('UPDATE push_devices SET cursor=?,retry=0,failures=0 WHERE session=? AND endpoint=?').run(job.last,job.session,destination);
  else db.prepare('UPDATE push_devices SET failures=failures+1,retry=?+min(3600000,60000*(1<<min(failures,6))) WHERE session=? AND endpoint=?').run(Date.now(),job.session,destination);
 }
}
