  const beautyNames={ru:['Стрижка','Маникюр','Уход за лицом','Массаж'],en:['Haircut','Manicure','Facial','Massage'],hy:['Սանրվածք','Մատնահարդարում','Դեմքի խնամք','Մերսում']};
function serviceKind(item){
  const kind=[/стриж|волос|hair|մազ|սանրված/i,/маник|педик|ногт|nail|manicure|մատնահարդար/i,/лиц|кож|face|դեմք/i,/массаж|spa|massage|մերսում/i].findIndex(re=>re.test(item.service));
 return kind;
}

function publicMatches(listings,{day,free,query,terms,max,order,id,internal}){
 if(day||free||internal)return [];
 const groups=[];
 for(const salon of listings){
  if(id&&id!==salon.id)continue;
  const name=salon.name.toLowerCase();
  const offers=salon.services.filter(s=>s.price<=max&&(!query||terms.some(t=>(name+' '+s.search).includes(t))||
    (terms.includes('facial')&&s.kind===2)||(terms.includes('massage')&&s.kind===3)));
  if(!offers.length)continue;
  if(order==='price')offers.sort((a,b)=>a.price-b.price);
  groups.push({...salon,offers});
 }
 if(order==='price')groups.sort((a,b)=>a.offers[0].price-b.offers[0].price);
 return groups;
}
