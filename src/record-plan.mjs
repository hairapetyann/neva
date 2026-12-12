// Operator only. From project root: node src/record-plan.mjs verified-event.json
// JSON fields: external_id, salon (id), plan, amount (AMD), valid_from and valid_until (YYYY-MM-DD inclusive), terms.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';

function date(value){
 return typeof value==='string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
}
export function importPlan(db,event){
 const {external_id,salon,plan,amount,valid_from,valid_until,terms}=event;
 if(![external_id,plan,terms].every(s=>typeof s==='string'&&s.trim()&&s.length<=2000) ||
  !Number.isSafeInteger(salon)||!Number.isSafeInteger(amount)||amount<0||
  !date(valid_from)||!date(valid_until)||valid_from>valid_until)throw Error('Некорректные условия подписки');
 const values=[external_id,salon,plan,amount,valid_from,valid_until,terms];
 const result=db.prepare(`INSERT INTO plan_events(external_id,salon,plan,amount,valid_from,valid_until,terms)
  VALUES(?,?,?,?,?,?,?) ON CONFLICT(external_id) DO NOTHING`).run(...values);
 if(result.changes)return 'Добавлено';
 const row=db.prepare('SELECT * FROM plan_events WHERE external_id=?').get(external_id);
 if(Object.keys(row).some(key=>row[key]!==event[key]))throw Error('Этот идентификатор уже занят');
 return 'Уже зарегистрировано';
}
if(import.meta.main){
 const event=JSON.parse(readFileSync(process.argv[2],'utf8'));
 const db=new DatabaseSync((process.env.DATA_DIR||'data')+'/neva.sqlite',{enableForeignKeyConstraints:true});
 try{console.log(importPlan(db,event))}finally{db.close()}
}
