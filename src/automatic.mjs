import {DatabaseSync,backup} from 'node:sqlite';
import {mkdir,readdir,rename,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
export async function daily(dir,now=Date.now()){
 const folder=join(dir,'backups');
 await mkdir(folder,{recursive:true,mode:0o700});
 const name='daily-'+new Date(now+14400000).toISOString().slice(0,10)+'.sqlite';
 const previous=(await readdir(folder)).filter(n=>/^daily-\d{4}-\d\d-\d\d\.sqlite$/.test(n)).sort();
 if(previous.includes(name))return false;
 const tmp=join(folder,'.'+randomUUID()+'.partial');
 const db=new DatabaseSync(join(dir,'neva.sqlite'),{readOnly:true});
 try{
  await backup(db,tmp);
  const check=new DatabaseSync(tmp,{readOnly:true});
  try{
   if(check.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||check.prepare('PRAGMA foreign_key_check').get())throw Error('Invalid backup');
  }finally{check.close()}
  await rename(tmp,join(folder,name));
  for(const old of previous.slice(0,-13))await unlink(join(folder,old));
  return true;
 }finally{db.close();await unlink(tmp).catch(()=>{})}
}
export function scheduleBackups(server,dir){
 let running=false;
 async function check(){
  if(running)return;
  running=true;
  try{await daily(dir)}catch(err){console.error('Ошибка резервной копии Néva',err.code||err.message)}
  finally{running=false}
 }
 const first=setTimeout(check,10000);
 const hourly=setInterval(check,3600000);
 first.unref();hourly.unref();
 server.once('close',()=>{clearTimeout(first);clearInterval(hourly)});
}
