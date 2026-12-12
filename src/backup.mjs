import {DatabaseSync,backup} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
const dir=process.env.DATA_DIR||'data';
const db=new DatabaseSync(resolve(dir,'neva.sqlite'),{readOnly:true});
const folder=resolve(dir,'backups');
mkdirSync(folder,{recursive:true,mode:0o700});
const path=resolve(folder,'neva-'+new Date().toISOString().replace(/[:.]/g,'-')+'.sqlite');
try{await backup(db,path)}finally{db.close()}
const copy=new DatabaseSync(path,{readOnly:true});
try{
 if(copy.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||copy.prepare('PRAGMA foreign_key_check').get())
  throw Error('Проверка копии не пройдена');
 console.log('Копия проверена:',path);
}finally{copy.close()}
