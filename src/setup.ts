import type {DatabaseSync} from 'node:sqlite';
import jpeg from 'jpeg-js';
import {manage} from './salon.ts';

function image(value:unknown){
 if(!value)return null;
 if(typeof value!=='string'||value.length>1800000)throw Error();
 const pixels=jpeg.decode(Buffer.from(value,'base64'),{maxResolutionInMP:2,maxMemoryUsageInMB:96});
 return jpeg.encode(pixels,86).data;
}
export function setup(db:DatabaseSync,owner:number,b:any):[number,object]{
 const invalid:[number,object]=[400,{error:'Проверьте параметры'}];
 const valid=(s:any,max=100)=>typeof s==='string'&&s.trim().length&&s.length<=max;
 if(typeof b.slug!=='string'||!/^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/.test(b.slug))return invalid;
 const exists=db.prepare('SELECT salon FROM salon_brand WHERE slug=?').get(b.slug);
 if(b.check===true)return [200,{available:!exists}];
 if(exists)return [409,{error:'Ссылка занята'}];
 if(!valid(b.name)||!valid(b.address,200)||!valid(b.master)||!valid(b.category)||
  typeof b.description!=='string'||b.description.length>1000||
  !Array.isArray(b.services)||!b.services.length||b.services.length>30||
  !b.services.every((s:any)=>valid(s?.title)&&Number.isInteger(s.minutes)&&s.minutes>=5&&s.minutes<=480&&Number.isInteger(s.price)&&s.price>=0&&s.price<=100000000)||
  new Set(b.services.map((s:any)=>s.title.trim().toLowerCase())).size!==b.services.length||
  !Number.isInteger(b.index)||!b.services[b.index]||typeof b.publish!=='boolean')return invalid;
 let logo,cover;
 try{logo=image(b.logo);cover=image(b.cover)}catch{return [400,{error:'Не удалось прочитать фотографию'}]}
 db.exec('BEGIN IMMEDIATE');
 try{
  const salon=Number(db.prepare('INSERT INTO salons(owner,name,address) VALUES(?,?,?)').run(owner,b.name.trim(),b.address.trim()).lastInsertRowid);
  db.prepare('INSERT INTO salon_brand VALUES(?,?,?,?)').run(salon,b.slug,logo,cover);
  db.prepare('INSERT INTO showcases VALUES(?,?,?)').run(salon,b.description.trim(),Number(b.publish));
  const name=b.master.trim().normalize('NFC');
  const employee=db.prepare('INSERT INTO employees(salon,staff_key,name,specialty) VALUES(?,?,?,?)').run(salon,name.toLowerCase(),name,b.category).lastInsertRowid;
  const insert=db.prepare('INSERT INTO services(employee,title,price,minutes) VALUES(?,?,?,?)');
  const ids=b.services.map((s:any)=>Number(insert.run(employee,s.title.trim(),s.price,s.minutes).lastInsertRowid));
  const [code,result]=manage(db,owner,'POST',{salon,action:'generate',service:ids[b.index],days:b.days,start:b.start,finish:b.finish,first:b.first,last:b.last,pause:0,off:[]}) as [number,{created?:number}];
  if(code!==200||!result.created){db.exec('ROLLBACK');return [400,{error:'Проверьте дни и время смены'}]}
  db.exec('COMMIT');
  return [201,{salon,created:result.created,slug:b.slug}];
 }catch(e){db.exec('ROLLBACK');throw e}
}
