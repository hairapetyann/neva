import type {DatabaseSync} from 'node:sqlite';

export function market(db:DatabaseSync,user:number,method:string,body:any) {
 if(method==='GET'){
  const favorites=db.prepare(`SELECT s.id,s.name,s.address FROM visible_salons s
   JOIN favorites f ON f.salon=s.id WHERE f.account=? ORDER BY s.name`).all(user);
  const ratings=db.prepare(`SELECT o.salon,ROUND(AVG(r.stars),1) score,COUNT(*) total
   FROM visible_reviews r JOIN visits v ON v.id=r.visit JOIN openings o ON o.id=v.opening
   GROUP BY o.salon`).all();
  const reviewed=db.prepare(`SELECT r.visit,r.stars FROM reviews r JOIN visits v
   ON v.id=r.visit WHERE v.client=?`).all(user);
  return [200,{favorites,ratings,reviewed}];
 }
 if(method!=='POST')return [405,{error:'Метод не поддерживается'}];
 if(body.action==='favorite' && Number.isSafeInteger(body.salon) && typeof body.enabled==='boolean'){
  if(!body.enabled){
   db.prepare('DELETE FROM favorites WHERE account=? AND salon=?').run(user,body.salon);
  }else{
   const found=db.prepare(`SELECT 1 FROM openings WHERE salon=? AND salon IN (SELECT id FROM visible_salons) LIMIT 1`).get(body.salon);
   if(!found)return [404,{error:'Салон не найден'}];
   db.prepare('INSERT OR IGNORE INTO favorites VALUES(?,?)').run(user,body.salon);
  }
  return [200,{ok:true}];
 }
 if(body.action==='comments' && Number.isSafeInteger(body.salon)){
  return [200,db.prepare(`SELECT r.stars,r.comment,o.service,o.master FROM visible_reviews r
   JOIN visits v ON v.id=r.visit JOIN openings o ON o.id=v.opening
   WHERE o.salon IN (SELECT id FROM visible_salons) AND o.salon=? ORDER BY r.created DESC LIMIT 50`).all(body.salon)];
 }
 if(body.action==='review' && Number.isSafeInteger(body.visit) && Number.isInteger(body.stars)
    && body.stars>=1 && body.stars<=5 && typeof body.comment==='string' && body.comment.length<=600){
  const row=db.prepare(`INSERT INTO reviews(visit,stars,comment,created)
   SELECT v.id,?,?,? FROM visits v JOIN outcomes r ON r.visit=v.id
   WHERE v.id=? AND v.client=? AND r.result='completed'
   ON CONFLICT(visit) DO NOTHING RETURNING visit`).get(body.stars,body.comment.trim(),Date.now(),body.visit,user);
  return row?[201,row]:[409,{error:'Отзыв уже опубликован или визит недоступен'}];
 }
 return [400,{error:'Проверьте данные'}];
}

export function inbox(db:DatabaseSync,user:number,method:string,body:any){
 const role=body?.workspace;
 const restriction=role==='business'?' AND s.owner=n.recipient':role==='client'?' AND v.client=n.recipient':'';
 const source=` FROM notices n JOIN visits v ON v.id=n.visit JOIN openings o ON o.id=v.opening JOIN salons s ON s.id=o.salon WHERE n.recipient=?${restriction}`;
 if(method==='GET'){
  const items=db.prepare(`SELECT n.id,n.event,n.seen,o.starts,o.service,s.name${source} ORDER BY n.id DESC LIMIT 50`).all(user);
  const count=db.prepare(`SELECT count(*) total${source} AND n.seen=0`).get(user);
  return [200,{items,unread:count?.total}];
 }
 if(method==='POST' && Number.isSafeInteger(body.through)){
  db.prepare(`UPDATE notices SET seen=1 WHERE id IN (SELECT n.id${source} AND n.id<=?)`).run(user,body.through);
  return [200,{ok:true}];
 }
 return [400,{error:'Проверьте запрос'}];
}
