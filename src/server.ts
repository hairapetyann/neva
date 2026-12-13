import {scheduleBackups} from './automatic.mjs';
import {operations} from './operations.ts';
import {localize,translateError} from './locale.ts';
import {features,modules} from './modules.ts';
import {isIP} from 'node:net';
import {plans} from "./plans.ts";
import {push,sendPush} from './push.ts';
import {profile,support} from './profile.ts';
import {admin,isAdmin} from './admin.ts';
import {deliver} from './reminders.ts';
import {mailProvider} from './mail.ts';
import {staff} from './staff.ts';
import {setup} from './setup.ts';
import {publicSalon} from './salon.ts';
import {yerevan} from './yerevan.ts';
import {directory} from './directory.ts';
import {booking} from './booking.ts';
import {recover} from './recovery.ts';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes, createHash, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {mkdirSync, readFileSync} from 'node:fs';

const derive = promisify(scrypt);
const dir = process.env.DATA_DIR || 'data';
mkdirSync(dir,{recursive:true});
const db = new DatabaseSync(dir+'/neva.sqlite');
db.exec("PRAGMA busy_timeout=3000");
db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
const theme=readFileSync(new URL('./theme.css',import.meta.url),'utf8');
const themed=(page:string)=>page.replace('</style>',()=>'</style><style>'+theme+'</style>');
const html = readFileSync(new URL('./account.html',import.meta.url));
const origin = new URL(process.env.APP_ORIGIN || 'http://localhost:3000').origin;
const digest = (value:string) => createHash('sha256').update(value).digest('hex');
const rate = new Map<string,{count:number,end:number}>();
setInterval(()=>{for(const [key,v] of rate) if(v.end<=Date.now()) rate.delete(key)},60000).unref();

function accountKind(id:number){
 const owner=!!db.prepare('SELECT 1 FROM salons WHERE owner=? LIMIT 1').get(id);
 const business=owner||!!db.prepare('SELECT 1 FROM business_profiles WHERE account=?').get(id);
 return {owner,business};
}
export const server = createServer(async(req,res)=>{
 const path=req.url?.split('?')[0];
 const reply=(status:number,value:object)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(status>=400&&'error' in value&&typeof value.error==='string'?{...value,error:translateError(value.error,req.headers.cookie)}:value))};
 res.setHeader('Cache-Control','no-store');
 const token=req.headers.cookie?.match(/(?:^|; )neva_session=([a-f0-9]{64})(?:;|$)/)?.[1] || '';
 const cookie=(v:string,age:number)=>'neva_session='+v+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(origin.startsWith('https:')?'; Secure':'');
 try {
  if(req.method==='GET'&&path==='/setup'){
   const session=db.prepare('SELECT account FROM sessions WHERE token=? AND expires>?').get(digest(token),Date.now());
   if(!session||!accountKind(Number(session.account)).business){
    res.writeHead(303,{Location:session?'/home':'/?login'});res.end();return;
   }
   const page=readFileSync(new URL('./setup.html',import.meta.url),'utf8');
   res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});
   res.end(localize(page,req.headers.cookie).replace('<script>','<script defer src="/languages.js"></script><script>'));return;
  }
  const source=new URLSearchParams(req.url?.split('?')[1]).get('utm_source')||'';
  const tagged=['instagram','telegram','whatsapp'].includes(source);
  const slug=path?.match(/^\/b\/([a-z0-9-]+)$/);
  if(req.method==='GET'&&slug){
   const row=db.prepare('SELECT b.salon,s.owner FROM salon_brand b JOIN visible_salons s ON s.id=b.salon JOIN showcases c ON c.salon=s.id WHERE b.slug=? AND c.published=1').get(slug[1]);
   if(!row)return reply(404,{error:'Страница салона недоступна'});
   const own=db.prepare('SELECT 1 FROM sessions WHERE token=? AND expires>? AND account=?').get(digest(token),Date.now(),row.owner);
   res.writeHead(303,{Location:(own?'/manage?salon=':'/salon?id=')+row.salon+(own?'#preview':tagged?'&utm_source='+source:'')});res.end();return;
  }
  const brand=path?.match(/^\/brand\/(\d+)\/(logo|cover)$/);
  if(req.method==='GET'&&brand){
   const row=db.prepare('SELECT b.'+brand[2]+' image FROM salon_brand b JOIN visible_salons s ON s.id=b.salon JOIN showcases c ON c.salon=s.id WHERE b.salon=? AND c.published=1').get(brand[1]);
   if(!row?.image)return reply(404,{error:'Фото недоступно'});
   res.writeHead(200,{'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff'});res.end(row.image as Uint8Array);return;
  }
  if(req.method==='GET' && path==='/health'){
   try{
    db.prepare('SELECT id FROM accounts LIMIT 1').get();
    return reply(200,{ok:true});
   }catch{return reply(503,{ok:false})}
  }
  if(req.method==='GET' && ['/landing.js','/month-view.js','/beauty-services.js'].includes(path)){
   res.writeHead(200,{'Content-Type':'application/javascript;charset=utf-8'});
   res.end(readFileSync(new URL('.'+path,import.meta.url)));return;
  }
  if(req.method==='GET' && ['/welcome.webp','/intro-face.webp','/intro-hair.webp','/intro-nails.webp','/intro-spa.webp'].includes(path)){
   res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'public,max-age=86400'});
   res.end(readFileSync(new URL('.'+path,import.meta.url)));return;
  }
  if(req.method==='GET' && path==='/neva-beauty.webp'){
   res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'public,max-age=86400'});
   res.end(Buffer.from(readFileSync(new URL('./neva-beauty.b64',import.meta.url),'utf8'),'base64'));return;
  }
  if(req.method==='GET' && path==='/landscape.webp'){
   res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'public,max-age=86400'});
   res.end(Buffer.from(readFileSync(new URL('./landscape.b64',import.meta.url),'utf8'),'base64'));return;
  }
  if(req.method==='GET' && path==='/api/modules')return reply(200,{enabled:features(db)});
  if(req.method==='GET' && path==='/languages.js'){
   res.writeHead(200,{'Content-Type':'application/javascript;charset=utf-8'});
   res.end(readFileSync(new URL('./languages.js',import.meta.url)));return;
  }
  if(req.method==='GET' && path==='/navigation.js'){
   res.writeHead(200,{'Content-Type':'application/javascript;charset=utf-8'});
   res.end(readFileSync(new URL('./navigation.js',import.meta.url)));return;
  }
  if(req.method==='GET' && path==='/cabinet.css'){
   res.writeHead(200,{'Content-Type':'text/css;charset=utf-8'});
   res.end(readFileSync(new URL('./cabinet.css',import.meta.url)));return;
  }
  if(req.method==='GET' && (path==='/sw.js'||path==='/manifest.webmanifest')){
   res.writeHead(200,{'Content-Type':path==='/sw.js'?'application/javascript':'application/manifest+json'});
   res.end(readFileSync(new URL('.'+path,import.meta.url)));return;
  }
  if(req.method==='GET' && (path==='/icon-192.png'||path==='/icon-512.png')){
   res.writeHead(200,{'Content-Type':'image/png'});
   res.end(Buffer.from(readFileSync(new URL('.'+path.replace('.png','.b64'),import.meta.url),'utf8'),'base64'));return;
  }
  if(req.method==='GET' && path==='/'){res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});res.end(localize(themed(html.toString()),req.headers.cookie).replace('<script>','<script defer src="/languages.js"></script><script>'));return}
  if(req.method==='GET' && (path==='/operations'||path==='/tools'||path==='/home'||path==='/plans'||path==='/profile'||path==='/admin'||path==='/finance'||path==='/staff'||path==='/discover'||path==='/salon'||path==='/manage'||path==='/studio'||path==='/booking'||path==='/recovery')){
   const session=db.prepare('SELECT account FROM sessions WHERE token=? AND expires>?').get(digest(token),Date.now());
   if(session){
    const {business,owner}=accountKind(Number(session.account));
    const params=new URLSearchParams(req.url?.slice(path.length));
    const tab=params.get('tab')||'calendar';
    const redirect=(target:string)=>{res.writeHead(303,{Location:target});res.end()};
    if(business){
     if(path==='/discover'||path==='/salon'||(path==='/operations'&&params.has('family')))return redirect('/home');
     if(path==='/booking'){
      if(!owner)return redirect('/home');
      if(!['managed','pending','confirmed','completed'].includes(params.get('queue')||''))return redirect('/booking?queue=managed#appointments');
     }
     if(path==='/tools'&&['nearby','chat'].includes(tab)&&params.get('workspace')!=='business'){
      params.set('workspace','business');return redirect('/tools?'+params);
     }
    }else{
     if(['/studio','/manage','/finance'].includes(path)||(path==='/tools'&&(tab==='calendar'||params.get('workspace')==='business')))return redirect('/home');
     if(path==='/booking'&&params.has('queue'))return redirect('/booking#appointments');
     if(path==='/operations'&&!params.has('family')&&!db.prepare('SELECT 1 FROM staff_access WHERE account=?').get(session.account))return redirect('/home');
    }
   }
   if(path==='/salon'&&tagged){
    const id=Number(new URLSearchParams(req.url?.split('?')[1]).get('id'));
    const today=Math.floor((Date.now()+14400000)/86400000)*86400000-14400000;
    if(Number.isSafeInteger(id))db.prepare(`INSERT INTO channel_views(salon,day_start,source,views)
     SELECT id,?,?,1 FROM bookable_salons WHERE id=?
     ON CONFLICT(salon,day_start,source) DO UPDATE SET views=views+1`).run(today,source,id);
   }
   res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});const page=readFileSync(new URL('.'+path+'.html',import.meta.url),'utf8');
   res.end(localize(themed(page),req.headers.cookie).replace('<script>','<script defer src="/languages.js"></script>'+(path==='/recovery'?'':'<script defer src="/navigation.js"></script>')+'<script>'));return;
  }
  if(req.method==='GET' && path==='/api/directory'){
   const account=db.prepare('SELECT account FROM sessions WHERE token=? AND expires>?').get(digest(token),Date.now());
   const data=directory(db,Number(account?.account||0));
   res.setHeader('Cache-Control','private, no-store');
   return reply(200,{...data,listings:yerevan(req.headers.cookie,data.services)});
  }
  const salonMatch=path?.match(/^\/api\/public\/(\d+)$/);
  if(req.method==='GET' && salonMatch){
   const data=publicSalon(db,Number(salonMatch[1]));
   return data?reply(200,data):reply(404,{error:'Страница салона недоступна'});
  }
  const photo=path?.match(/^\/photo\/(\d+)$/);
  if(req.method==='GET' && photo){
   const row=db.prepare(`SELECT p.image FROM portfolio p JOIN employees e ON e.id=p.employee
    JOIN salons s ON s.id=e.salon LEFT JOIN showcases c ON c.salon=s.id
    WHERE p.id=? AND ((c.published=1 AND s.id IN (SELECT id FROM visible_salons)) OR s.owner IN
    (SELECT account FROM sessions WHERE token=? AND expires>?))`).get(photo[1],digest(token),Date.now());
   if(!row)return reply(404,{error:'Фото недоступно'});
   res.writeHead(200,{'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff'});
   res.end(row.image as Uint8Array);return;
  }
  const bookingRoute=path==='/api/setup'||path==='/api/operations'||path==='/api/modules'||path==='/api/plans'||path==='/api/push'||path==='/api/discounts'||path==='/api/profile'||path==='/api/support'||path==='/api/admin'||path==='/api/reminders'||path==='/api/finance'||path==='/api/staff'||path==='/api/manage'||path==='/api/waiting'||path==='/api/market'||path==='/api/inbox'||path==='/api/studio'||path==='/api/schedule'||path==='/api/openings'||path==='/api/visits';
  const salonRoute = path?.match(/^\/api\/salons(?:\/([1-9]\d*))?$/);
  if(path === '/api/me' || path === '/api/business-profile' || salonRoute || bookingRoute){
   const user = db.prepare(`SELECT a.id, a.email FROM accounts a JOIN sessions s
     ON a.id=s.account WHERE s.token=? AND s.expires>?`).get(digest(token),Date.now());
   if(!user)return reply(401,{error:'Требуется вход'});
   const {business,owner}=accountKind(Number(user.id));
   const deny=()=>reply(403,{error:'Нет доступа'});
   if(path==='/api/business-profile'||(salonRoute&&!business))return deny();
   if(bookingRoute){
    const workspace=business?'business':'client';
    if(req.headers['x-neva-workspace']&&req.headers['x-neva-workspace']!==workspace)return deny();
    let body:any={};
    if(req.method==='POST'){
     if(req.headers.origin!==origin)return reply(403,{error:'Недопустимый источник запроса'});
     const parts=[];let size=0;
     for await(const chunk of req){size+=chunk.length;if(size>(path==='/api/setup'?3800000:path==='/api/manage'?2000000:4096))return reply(413,{error:'Слишком большой запрос'});parts.push(chunk)}
     try{body=JSON.parse(Buffer.concat(parts).toString())||{}}catch{return reply(400,{error:'Некорректный запрос'})}
    }
    if(typeof body!=='object'||Array.isArray(body))return reply(400,{error:'Проверьте запрос'});
    if(body.workspace!==undefined&&body.workspace!==workspace)return deny();
    if(path==='/api/setup'){
     if(!business||req.method!=='POST')return deny();
     if(!db.prepare('SELECT 1 FROM sessions WHERE token=? AND account=? AND expires>?').get(digest(token),user.id,Date.now()))return deny();
     return reply(...setup(db,Number(user.id),body));
    }
    body.workspace=workspace;
    if(business){
     if(['/api/market','/api/waiting','/api/reminders'].includes(path))return deny();
     if(path==='/api/operations'&&['family','relative','archive'].includes(body.action))return deny();
     if(path==='/api/discounts'&&body.action==='quote')return deny();
     if(path==='/api/visits'&&req.method==='POST'&&(body.opening!==undefined||body.items!==undefined||!['confirmed','declined'].includes(body.status)))return deny();
    }else{
     if(['/api/studio','/api/manage','/api/finance','/api/schedule'].includes(path))return deny();
     if(path==='/api/openings'&&req.method==='POST')return deny();
     if(path==='/api/modules'&&body.module==='calendar'&&body.action!=='switch')return deny();
    }
    if(path==='/api/operations'||path==='/api/modules'||path==='/api/plans'||path==='/api/push'||path==='/api/profile'||path==='/api/support'){
     if(req.method!=='POST')return reply(405,{error:'Требуется POST'});
     if(!db.prepare('SELECT 1 FROM sessions WHERE account=? AND token=? AND expires>?').get(user.id,digest(token),Date.now()))return reply(401,{error:'Войдите заново'});
     if(path==='/api/operations')return reply(...operations(db,Number(user.id),body));
     if(path==='/api/modules')return reply(...modules(db,Number(user.id),body));
     if(path==='/api/plans')return reply(...plans(db,Number(user.id),body));
     if(path==='/api/push')return reply(...push(db,digest(token),body));
     return reply(...(path==='/api/profile'?await profile(db,Number(user.id),digest(token),body):support(db,Number(user.id),body)));
    }
    if(path==='/api/admin'){
     if(req.method!=='POST')return reply(405,{error:'Требуется POST'});
     return reply(...admin(db,Number(user.id),body));
    }
    if(path==='/api/staff'){
     const [status,result]=await staff(db,Number(user.id),req.method||'',body,origin) as [number,object];
     return reply(status,result);
    }
    const [status,result]=booking(db,Number(user.id),req.method,path,body) as [number,object];
    return reply(status,result);
   }
   if(req.method==='GET' && path==='/api/me'){
    const roles=business?(owner?['business','owner']:['business']):['client'];
    if(db.prepare('SELECT 1 FROM staff_access WHERE account=?').get(user.id))roles.push('staff');
    if(isAdmin(db,Number(user.id)))roles.push('admin');
    return reply(200,{email:user.email,accountType:business?'business':'client',roles});
   }
   if(salonRoute){
    const id=salonRoute[1];
    if(req.method==='GET'){
     if(!id)return reply(200,{salons:db.prepare('SELECT id,name,address FROM salons WHERE owner=? ORDER BY id').all(user.id)});
     const salon=db.prepare('SELECT id,name,address FROM salons WHERE owner=? AND id=?').get(user.id,id);
     return salon?reply(200,salon):reply(404,{error:'Салон не найден'});
    }
    if((req.method==='POST' && !id)||(req.method==='PUT' && id)){
     if(req.headers.origin!==origin)return reply(403,{error:'Недопустимый источник запроса'});
     const chunks: Buffer[]=[];
     let size=0;
     for await(const chunk of req){
      size+=chunk.length;
      if(size>4096)return reply(413,{error:'Слишком большой запрос'});
      chunks.push(chunk);
     }
     let data;
     try{data=JSON.parse(Buffer.concat(chunks).toString())}catch{return reply(400,{error:'Некорректный запрос'})}
     const name=typeof data?.name==='string'?data.name.trim():'';
     const address=typeof data?.address==='string'?data.address.trim():'';
     if(!name||!address||name.length>100||address.length>200)return reply(400,{error:'Укажите название и адрес салона'});
     const row=id
      ? db.prepare('UPDATE salons SET name=?,address=? WHERE owner=? AND id=? RETURNING id,name,address').get(name,address,user.id,id)
      : db.prepare('INSERT INTO salons(name,address,owner) VALUES(?,?,?) RETURNING id,name,address').get(name,address,user.id);
     return row?reply(id?200:201,row):reply(404,{error:'Салон не найден'});
    }
   }
   return reply(405,{error:'Метод не поддерживается'});
  }
  if(req.method!=='POST'||!['/register','/login','/logout','/forgot','/reset'].includes(path||''))return reply(404,{error:'Страница не найдена'});
  if(req.headers.origin!==origin)return reply(403,{error:'Недопустимый источник запроса'});
  if(path==='/logout'){db.prepare('DELETE FROM sessions WHERE token=?').run(digest(token));res.setHeader('Set-Cookie',cookie('',0));return reply(200,{ok:true})}
  const remote=req.headers['x-neva-client'];
  const key=process.env.NEVA_PROXY==='caddy'&&typeof remote==='string'&&isIP(remote)?remote:req.socket.remoteAddress || 'local';
  let bucket=rate.get(key);
  if(!bucket||bucket.end<=Date.now()){bucket={count:0,end:Date.now()+60000};rate.set(key,bucket)}
  if(++bucket.count>30)return reply(429,{error:'Повторите через минуту'});
  let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>4096)return reply(413,{error:'Слишком большой запрос'})}
  let input;try{input=JSON.parse(raw)}catch{return reply(400,{error:'Некорректный запрос'})}
  if(path==='/forgot'||path==='/reset'){
   const [status,result]=await recover(db,path,input||{},origin) as [number,object];
   return reply(status,result);
  }
  const type=input?.accountType === undefined ? 'client' : input.accountType;
  if(path==='/register' && !['client','business'].includes(type))return reply(400,{error:'Выберите тип аккаунта'});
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
   if(path==='/login' && !db.prepare('SELECT 1 FROM accounts WHERE id=? AND hash=? AND id NOT IN (SELECT target FROM restricted_items WHERE kind=\'users\')').get(id!,account!.hash)){
    db.exec('ROLLBACK');return reply(401,{error:'Вход недоступен. Проверьте статус аккаунта и пароль'});
   }
   if(path==='/register'){
    const created=db.prepare('INSERT INTO accounts(email,salt,hash) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING').run(email,salt,hash.toString('hex'));
    if(!created.changes){db.exec('ROLLBACK');return reply(409,{error:'Этот email уже зарегистрирован'})}
    id=created.lastInsertRowid;
    if(typeof input.ref==='string'&&/^[a-f0-9]{24}$/.test(input.ref))
     db.prepare('INSERT INTO referrals SELECT ?,owner FROM referral_codes WHERE code=? AND owner<>?').run(id,input.ref,id);
    if(type==='business')db.prepare('INSERT INTO business_profiles(account) VALUES(?)').run(id);
   }
   db.prepare('DELETE FROM sessions WHERE expires<=? OR token=?').run(Date.now(),digest(token));
   db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(session),id!,Date.now()+604800000);
   db.exec('COMMIT');
  }catch(err){db.exec('ROLLBACK');throw err}
  res.setHeader('Set-Cookie',cookie(session,604800));reply(path==='/register'?201:200,{email});
 }catch(error){
  if(error instanceof Error && 'errcode' in error && Number(error.errcode)===5){
   res.setHeader('Retry-After','3');
   return reply(503,{error:'Сервер занят. Обновите данные через несколько секунд.'});
  }
  reply(500,{error:'Ошибка сервера'});
 }
}).listen(Number(process.env.PORT||3000));

scheduleBackups(server,dir);
if(mailProvider()){
 let running=false;
 const timer=setInterval(async()=>{
  if(running)return;
  running=true;
  try{await deliver(db)}catch{console.warn('Néva: сбой проверки напоминаний')}finally{running=false}
 },60000);
 timer.unref();
 server.once('close',()=>clearInterval(timer));
}

let pushing=false;
const pushTimer=setInterval(async()=>{
 if(pushing)return;
 pushing=true;
 try{await sendPush(db)}catch{console.warn('Ошибка очереди уведомлений')}finally{pushing=false}
},30000);
pushTimer.unref();
server.once('close',()=>clearInterval(pushTimer));
