import type {DatabaseSync} from 'node:sqlite';

export function quote(db:DatabaseSync,user:number,b:any){
 if(!Number.isSafeInteger(b.opening)||typeof (b.code??'')!=='string')return null;
 const code=(b.code??'').trim().toUpperCase();
 const slot=db.prepare('SELECT o.* FROM openings o JOIN visible_salons s ON s.id=o.salon WHERE o.id=?').get(b.opening);
 if(!slot)return null;
 const count=Number(db.prepare(`SELECT count(*) n FROM visits v JOIN outcomes x ON x.visit=v.id
 JOIN openings o ON o.id=v.opening WHERE v.client=? AND o.salon=? AND x.result='completed'`).get(user,slot.salon)?.n);
 const loyalty=db.prepare("SELECT * FROM discounts WHERE salon=? AND code='' AND active=1").get(slot.salon);
 let rule=loyalty&&count>=Number(loyalty.threshold)?loyalty:undefined;
 if(code){
  const promo=db.prepare('SELECT * FROM discounts WHERE salon=? AND code=? AND active=1').get(slot.salon,code);
  if(!promo)return null;
  if(!rule||Number(promo.percent)>Number(rule.percent))rule=promo;
 }
 if(b.original!==undefined){
  if(!Number.isSafeInteger(b.original))return null;
  const previous=db.prepare(`SELECT d.* FROM visits v JOIN visit_prices p ON p.visit=v.id JOIN discounts d ON d.id=p.discount
    WHERE v.id=? AND v.client=? AND v.status='confirmed' AND d.salon=?`).get(b.original,user,slot.salon);
  if(previous&&Number(previous.percent)>Number(rule?.percent||0))rule=previous;
 }
 const percent=Number(rule?.percent||0),base=Number(slot.price);
 return {base,price:base-Math.round(base*percent/100),percent,discount:rule?.id??null,count,
  threshold:loyalty?.threshold,loyalty:loyalty?.percent,service:slot.service,name:slot.master,starts:slot.starts};
}

export function discounts(db:DatabaseSync,user:number,b:any){
 if(b.action==='quote'){
  const result=quote(db,user,b);
  return result?[200,result]:[400,{error:'Проверьте промокод и выбранное время'}];
 }
 if(!Number.isSafeInteger(b.salon)||!db.prepare('SELECT 1 FROM salons WHERE id=? AND owner=?').get(b.salon,user))
  return [403,{error:'Только для владельца салона'}];
 if(b.action==='list')return [200,db.prepare(`SELECT d.*,
  (SELECT count(*) FROM visit_prices p JOIN outcomes x ON x.visit=p.visit WHERE p.discount=d.id AND x.result='completed') used
  FROM discounts d WHERE d.salon=? ORDER BY active DESC,id DESC`).all(b.salon)];
 if(b.action==='stop'&&Number.isSafeInteger(b.id)){
  db.prepare('UPDATE discounts SET active=0 WHERE id=? AND salon=?').run(b.id,b.salon);
  return [200,{ok:true}];
 }
 const code=typeof b.code==='string'?b.code.trim().toUpperCase():'';
 if(b.action!=='create'||!Number.isInteger(b.percent)||b.percent<1||b.percent>100||
  (code?!/^[A-Z0-9_-]{3,32}$/.test(code):!Number.isInteger(b.threshold)||b.threshold<1||b.threshold>1000))
  return [400,{error:'Введите код из 3–32 латинских букв или цифр либо порог визитов и процент от 1 до 100'}];
 const result=db.prepare('INSERT OR IGNORE INTO discounts(salon,code,threshold,percent,created) VALUES(?,?,?,?,?)')
  .run(b.salon,code,code?0:b.threshold,b.percent,Date.now());
 return result.changes?[201,{ok:true}]:[409,{error:'Сначала отключите действующее правило с таким кодом или порогом лояльности'}];
}
