import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createInterface} from 'node:readline/promises';
const db=new DatabaseSync((process.env.DATA_DIR||'data')+'/neva.sqlite');
const io=createInterface({input:process.stdin,output:process.stdout});
try{
 db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
 const email=(await io.question('Email существующего аккаунта Néva: ')).trim().toLowerCase();
 const row=db.prepare("SELECT id FROM accounts WHERE email=? AND id NOT IN (SELECT target FROM restricted_items WHERE kind='users')").get(email);
 if(!row)throw Error('Активный аккаунт не найден. Сначала запустите обновлённый сервер и зарегистрируйтесь.');
 const command=await io.question('Аккаунт №'+row.id+' · '+email+' — введите grant для выдачи прав или revoke для отзыва: ');
 if(!['grant','revoke'].includes(command))throw Error('Отменено');
 db.exec('BEGIN IMMEDIATE');
 db.prepare(command==='grant'?'INSERT OR IGNORE INTO admins VALUES(?)':'DELETE FROM admins WHERE account=?').run(row.id);
 db.prepare('DELETE FROM sessions WHERE account=?').run(row.id);
 db.prepare('DELETE FROM resets WHERE account=?').run(row.id);
 db.exec('COMMIT');
 console.log('Готово. Войдите в Néva заново.');
}finally{io.close();db.close()}
