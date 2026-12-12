import {DatabaseSync,backup} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
const [source,target]=process.argv.slice(2);
if(!source||!target)throw Error('Укажите файл копии и путь к новой папке');
const original=new DatabaseSync(resolve(source),{readOnly:true});
const output=resolve(target,'neva.sqlite');
try{
 if(original.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||original.prepare('PRAGMA foreign_key_check').get())throw Error('Повреждённая копия');
 original.prepare('SELECT id FROM accounts LIMIT 1').get();
 mkdirSync(resolve(target),{mode:0o700});
 await backup(original,output);
}finally{original.close()}
const db=new DatabaseSync(output);
try{
 db.exec('BEGIN IMMEDIATE');
 for(const table of ['push_devices','sessions','resets','verification_codes']){
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))db.exec('DELETE FROM '+table);
 }
 if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='staff_access'").get())db.exec('DELETE FROM staff_access WHERE account IS NULL');
 db.exec('COMMIT');
 if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Ошибка проверки');
 console.log('База восстановлена в новой папке:',output);
}finally{db.close()}
