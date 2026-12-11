import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes, createHash, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {mkdirSync, readFileSync} from 'node:fs';

const derive = promisify(scrypt);
const dir = process.env.DATA_DIR || 'data';
mkdirSync(dir,{recursive:true});
const db = new DatabaseSync(dir+'/neva.sqlite');
db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
const html = readFileSync(new URL('./account.html',import.meta.url));
const origin = new URL(process.env.APP_ORIGIN || 'http://localhost:3000').origin;
const digest = (value:string) => createHash('sha256').update(value).digest('hex');
const rate = new Map<string,{count:number,end:number}>();
setInterval(()=>{for(const [key,v] of rate) if(v.end<=Date.now()) rate.delete(key)},60000).unref();

export const server = createServer(async(req,res)=>{
 const path=req.url?.split('?')[0];
 const reply=(status:number,value:object)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))};
 res.setHeader('Cache-Control','no-store');
 const token=req.headers.cookie?.match(/(?:^|; )neva_session=([a-f0-9]{64})(?:;|$)/)?.[1] || '';
 const cookie=(v:string,age:number)=>'neva_session='+v+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(origin.startsWith('https:')?'; Secure':'');
 try {
  if(req.method==='GET' && path==='/'){res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});res.end(html);return}
  if(req.method==='GET' && path==='/api/me'){
   const user=db.prepare('SELECT email FROM accounts JOIN sessions ON accounts.id=sessions.account WHERE token=? AND expires>?').get(digest(token),Date.now());
   return reply(user?200:401,user || {error:'Требуется вход'});
  }
  if(req.method!=='POST'||!['/register','/login','/logout'].includes(path||''))return reply(404,{error:'Страница не найдена'});
  if(req.headers.origin!==origin)return reply(403,{error:'Недопустимый источник запроса'});
  if(path==='/logout'){db.prepare('DELETE FROM sessions WHERE token=?').run(digest(token));res.setHeader('Set-Cookie',cookie('',0));return reply(200,{ok:true})}
  const key=req.socket.remoteAddress || 'local';
  let bucket=rate.get(key);
  if(!bucket||bucket.end<=Date.now()){bucket={count:0,end:Date.now()+60000};rate.set(key,bucket)}
  if(++bucket.count>30)return reply(429,{error:'Повторите через минуту'});
  let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>4096)return reply(413,{error:'Слишком большой запрос'})}
  let input;try{input=JSON.parse(raw)}catch{return reply(400,{error:'Некорректный запрос'})}
  const email=String(input?.email||'').trim().toLowerCase(),password=input?.password;
  if(!/^\S+@\S+\.\S+$/.test(email)||email.length>254||typeof password!=='string'||password.length<12||password.length>256)return reply(400,{error:'Введите email и пароль длиной от 12 до 256 символов'});
  const account=db.prepare('SELECT id,salt,hash FROM accounts WHERE email=?').get(email);
  const salt=path==='/login' && account ? String(account.salt):randomBytes(16).toString('hex');
  const hash=await derive(password,salt,64) as Buffer;
  if(path==='/login' && (!account||!timingSafeEqual(hash,Buffer.from(String(account.hash),'hex'))))return reply(401,{error:'Проверьте email и пароль'});
  const session=randomBytes(32).toString('hex');
  db.exec('BEGIN IMMEDIATE');
  try{
   let id=account?.id;
   if(path==='/register'){
    const created=db.prepare('INSERT INTO accounts(email,salt,hash) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING').run(email,salt,hash.toString('hex'));
    if(!created.changes){db.exec('ROLLBACK');return reply(409,{error:'Этот email уже зарегистрирован'})}
    id=created.lastInsertRowid;
   }
   db.prepare('DELETE FROM sessions WHERE expires<=? OR token=?').run(Date.now(),digest(token));
   db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(session),id!,Date.now()+604800000);
   db.exec('COMMIT');
  }catch(err){db.exec('ROLLBACK');throw err}
  res.setHeader('Set-Cookie',cookie(session,604800));reply(path==='/register'?201:200,{email});
 }catch{reply(500,{error:'Ошибка сервера'})}
}).listen(Number(process.env.PORT||3000));
