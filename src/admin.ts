import type {DatabaseSync} from 'node:sqlite';

export function isAdmin(db:DatabaseSync,id:number){
 return !!db.prepare('SELECT 1 FROM admins WHERE account=?').get(id);
}
const sources={
 users:`SELECT a.id,a.email title,CASE WHEN d.account IS NOT NULL THEN 'Администратор'
 WHEN EXISTS(SELECT 1 FROM salons WHERE owner=a.id) THEN 'Владелец салона'
 WHEN EXISTS(SELECT 1 FROM business_profiles WHERE account=a.id) THEN 'Бизнес'
 ELSE 'Пользователь' END info,d.account protected FROM accounts a LEFT JOIN admins d ON a.id=d.account WHERE a.id>0`,
 salons:`SELECT s.id,s.name title,s.address||' · '||a.email info,NULL protected FROM salons s JOIN accounts a ON a.id=s.owner`,
 reviews:`SELECT r.visit id,s.name||' · '||r.stars||' / 5' title,r.comment info,NULL protected
 FROM reviews r JOIN visits v ON v.id=r.visit JOIN openings o ON o.id=v.opening JOIN salons s ON s.id=o.salon`
};

export function admin(db:DatabaseSync,user:number,b:any):[number,object]{
 if(!isAdmin(db,user))return [403,{error:'Нужны права администратора'}];
 const bad:[number,object]=[400,{error:'Проверьте параметры запроса'}];
 const kind=b.kind;
 if(typeof kind!=='string'||!Object.hasOwn(sources,kind))return bad;
 const source=sources[kind as keyof typeof sources];
 if(b.action==='list'){
  if(!Number.isSafeInteger(b.offset)||b.offset<0||typeof b.search!=='string'||b.search.length>150)return bad;
  db.function("casefold",{deterministic:true},(value)=>String(value).toLowerCase());
  const rows=db.prepare(`SELECT t.*,r.target IS NOT NULL blocked FROM (${source}) t
   LEFT JOIN restricted_items r ON r.kind=? AND r.target=t.id
   WHERE instr(casefold(title||' '||info||' '||t.id),casefold(?))>0 AND (?=0 OR r.target IS NOT NULL)
   ORDER BY t.id DESC LIMIT 31 OFFSET ?`).all(kind,b.search.trim(),Number(b.only===true),b.offset);
  const totals=db.prepare(`SELECT (SELECT COUNT(*) FROM accounts WHERE id>0) users,(SELECT COUNT(*) FROM salons) salons,
   (SELECT COUNT(*) FROM reviews) reviews,(SELECT COUNT(*) FROM outcomes WHERE result='completed') visits`).get();
  const log=db.prepare('SELECT * FROM moderation ORDER BY id DESC LIMIT 30').all();
  return [200,{totals,rows:rows.slice(0,30),more:rows.length>30,log}];
 }
 if(b.action!=='set'||!Number.isSafeInteger(b.id)||typeof b.blocked!=='boolean'||typeof b.reason!=='string'||
  !b.reason.trim()||b.reason.length>300)return bad;
 db.exec('BEGIN IMMEDIATE');
 try{
  const row=db.prepare(`SELECT * FROM (${source}) WHERE id=?`).get(b.id);
  if(!row||row.protected){db.exec('ROLLBACK');return [403,{error:'Изменение недоступно'}]}
  const prior=db.prepare('SELECT 1 FROM restricted_items WHERE kind=? AND target=?').get(kind,b.id);
  if(!!prior===b.blocked){db.exec('ROLLBACK');return [409,{error:'Статус изменился. Обновите список.'}]}
  db.prepare('INSERT INTO moderation(actor,kind,target,restricted,reason,recorded) VALUES(?,?,?,?,?,?)')
   .run(user,kind,b.id,Number(b.blocked),b.reason.trim(),Date.now());
  if(kind==='users'&&b.blocked)db.prepare('DELETE FROM sessions WHERE account=?').run(b.id);
  db.exec('COMMIT');
  return [200,{ok:true}];
 }catch(e){db.exec('ROLLBACK');throw e}
}
