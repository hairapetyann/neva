  const beautyNames={ru:['Стрижка','Маникюр','Уход за лицом','Массаж'],en:['Haircut','Manicure','Facial','Massage'],hy:['Սանրվածք','Մատնահարդարում','Դեմքի խնամք','Մերսում']};
function serviceKind(item){
  const kind=[/стриж|волос|hair|մազ|սանրված/i,/маник|педик|ногт|nail|manicure|մատնահարդար/i,/лиц|кож|face|դեմք/i,/массаж|spa|massage|մերսում/i].findIndex(re=>re.test(item.service));
 return kind;
}
