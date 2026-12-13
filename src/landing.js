(()=>{
 const by=id=>document.getElementById(id);
 const lang=document.documentElement.lang;
 const [empty,noMatch,none,noTeam,error,min,reviews,unknown]=({
  ru:['В каталоге пока нет услуг.','В этой категории пока нет услуг.','Нет свободных окон.','Профили появятся после публикации услуг.','Не удалось загрузить каталог.','мин','Отзывов','Выберите услугу'],
  hy:['Կատալոգում դեռ ծառայություններ չկան։','Այս բաժնում ծառայություններ չկան։','Ազատ ժամեր չկան։','Պրոֆիլները կհայտնվեն ծառայությունների հրապարակումից հետո։','Չհաջողվեց բեռնել կատալոգը։','րոպե','Կարծիքներ','Ընտրեք ծառայությունը'],
  en:['No services published yet.','No services in this category yet.','No available times.','Profiles will appear when services are published.','Could not load the catalog.','min','Reviews','Choose a service']
 })[lang]||[];
 const local=(options)=>new Intl.DateTimeFormat(lang,{timeZone:'Asia/Yerevan',...options});
 const day=local({day:'numeric',month:'long',year:'numeric',weekday:'short'});
 const clock=local({hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const price=n=>n.toLocaleString(lang)+' ֏';
 const add=(parent,tag,label)=>{
  const child=document.createElement(tag);
  child.textContent=label;
  parent.append(child);
  return child;
 };
 const tabs=[...by('kinds').children],select=by('treatment'),date=by('visitDay');
 let items=[],listings=[],filter=0,slots=new Map(),signedIn=false,loaded=false;
 function showMenu(){
  const menu=by('menu');
  menu.replaceChildren();
  const rows=items.filter(item=>!filter||serviceKind(item)===filter-1);
  const publicRows=listings.map(salon=>{
   const offer=salon.services.find(s=>!filter||s.kind===filter-1);
   return offer&&{...offer,name:salon.name,listing:salon.id};
  }).filter(Boolean);
  rows.push(...publicRows);
  by('feedback').textContent=rows.length?'':items.length||listings.length?noMatch:empty;
  for(const item of rows.slice(0,10)){
   const a=add(menu,'a','');
   a.className='offer';
   if(item.listing){
    a.href='/discover?'+new URLSearchParams({listing:item.listing,q:item.service});
   }else if(slots.has(item.serviceId)){
    a.href='#book';
    a.onclick=()=>{salon.value=String(item.salon);chooseSalon(String(item.serviceId))};
   }else{
    a.href='/discover?'+new URLSearchParams({salon:item.salon,master:item.staff_key,service:item.service});
   }
   add(a,'strong',item.service);
   add(a,'b',price(item.price));
   add(a,'small',[item.minutes+' '+min,item.name,item.master,item.listing?infoOnly:''].filter(Boolean).join(' · '));
  }
 }
 function showPeople(){
  const parent=by('people');
  parent.replaceChildren();
  if(!items.length)parent.textContent=noTeam;
  const team=new Map();
  for(const item of items){
   const key=JSON.stringify([item.salon,item.staff_key]);
   if(!team.has(key)||item.photo)team.set(key,item);
  }
  for(const item of [...team.values()].slice(0,6)){
   const card=add(parent,'a','');
   card.className='person';
   card.href='/discover?'+new URLSearchParams({salon:item.salon,master:item.staff_key});
   if(item.photo){
    const img=add(card,'img','');
    img.alt='';img.loading='lazy';img.src='/photo/'+item.photo;
   }
   add(card,'strong',item.master);
   add(card,'small',[item.specialty,item.name,item.address].filter(Boolean).join(' · '));
   if(item.score&&item.total)add(card,'span',item.name+' · ★ '+item.score+' · '+reviews+' '+item.total);
  }
 }
 const salon=by('visitSalon');
 const [infoOnly,unavailable,reload,browse]=({
  ru:['Только прайс','Сейчас в Néva нет свободных окон.','Обновить','Каталог услуг'],
  hy:['Միայն գնացուցակ','Այս պահին Néva-ում ազատ ժամեր չկան։','Թարմացնել','Ծառայությունների ցանկ'],
  en:['Prices only','No times are currently available in Néva.','Refresh','Browse services']
 })[lang];
 const nativeTitle=by('bookTitle').textContent;
 const nativeText=by('bookHint').textContent;
 function setDatesVisible(visible){
  by('dateLabel').hidden=date.hidden=!visible;
  date.disabled=!visible;
 }
 function chooseSalon(preferred=''){
  select.replaceChildren();
  for(const item of items.filter(x=>String(x.salon)===salon.value&&slots.has(x.serviceId))){
   select.add(new Option([item.service,item.master].join(' · '),item.serviceId));
  }
  select.disabled=!select.options.length;
  if(select.disabled)select.add(new Option(unknown,''));
  if([...select.options].some(o=>o.value===preferred))select.value=preferred;
  showDates();
 }
 function buildSalons(){
  const previous=salon.value,service=select.value,previousDay=date.value;
  salon.replaceChildren();
  const active=new Map();
  for(const x of items)if(slots.has(x.serviceId))active.set(x.salon,x);
  for(const x of active.values())salon.add(new Option(x.name+' · Néva',x.salon));
  salon.disabled=!salon.options.length;
  for(const field of [salon,select]){
   field.hidden=salon.disabled;
   for(const label of field.labels||[])label.hidden=salon.disabled;
  }
  if([...salon.options].some(o=>o.value===previous))salon.value=previous;
  chooseSalon(previous===salon.value?service:'');
  if(previous===salon.value&&service===select.value&&[...date.options].some(o=>o.value===previousDay)){
   date.value=previousDay;showTimes();
  }
 }
 salon.onchange=()=>chooseSalon();
 by('refreshTimes').textContent=reload;
 by('refreshTimes').onclick=load;
 const current=()=>slots.get(Number(select.value))||[];
 function showTimes(){
  const box=by('choices');
  box.replaceChildren();
  const item=items.find(x=>x.serviceId===Number(select.value));
  for(const slot of current()){
   if(!item||slot.starts<=Date.now()||day.format(slot.starts)!==date.value)continue;
   const link=add(box,'a',clock.format(slot.starts)+' · '+slot.minutes+' '+min+' · '+price(slot.price));
   link.href=(signedIn?'/booking?':'/?')+new URLSearchParams({salon:item.salon,master:item.staff_key,service:item.service,opening:slot.id});
  }
  if(!box.children.length)box.textContent=none;
 }
 function showDates(){
  date.replaceChildren();
  setDatesVisible(false);
  by('refreshTimes').hidden=true;
  by('bookTitle').textContent=nativeTitle;
  by('bookHint').textContent=nativeText;
  if(!current().some(x=>x.starts>Date.now())){
   by('refreshTimes').hidden=false;
   by('choices').replaceChildren();
   add(by('choices'),'a',browse).href='/discover';
   by('bookHint').textContent=unavailable;
   return;
  }
  setDatesVisible(true);
  const days=new Set(current().filter(x=>x.starts>Date.now()).map(x=>day.format(x.starts)));
  for(const key of days)date.add(new Option(key,key));
  showTimes();
 }
 async function load(){
  by('retry').hidden=true;by('refreshTimes').disabled=true;
  try{
   const res=await fetch('/api/directory',{cache:'no-store'});
   if(!res.ok)throw Error();
   const data=await res.json();
   items=data.services;listings=data.listings||[];
   signedIn=data.signedIn;
   slots=new Map();
   for(const slot of data.slots){
    if(slot.starts<=Date.now())continue;
    if(!slots.has(slot.serviceId))slots.set(slot.serviceId,[]);
    slots.get(slot.serviceId).push(slot);
   }
   items.sort((a,b)=>Number(slots.has(b.serviceId))-Number(slots.has(a.serviceId)));
   buildSalons();
   showMenu();showPeople();loaded=true;
  }catch{
   loaded=false;by('retry').hidden=false;
   by('feedback').textContent=by('choices').textContent=by('people').textContent=error;
   by('menu').replaceChildren();salon.disabled=select.disabled=true;
   setDatesVisible(false);by('refreshTimes').hidden=false;
  }finally{by('refreshTimes').disabled=false}
 }
 tabs.forEach((button,i)=>button.onclick=()=>{
  filter=i;tabs.forEach((tab,j)=>tab.setAttribute('aria-pressed',String(i===j)));
  if(loaded)showMenu();
 });
 document.querySelectorAll('[data-kind]').forEach(link=>link.onclick=()=>tabs[Number(link.dataset.kind)].click());
 by('businessJoin').onclick=()=>by('partner').click();
 by('retry').onclick=load;select.onchange=showDates;date.onchange=showTimes;
 if('IntersectionObserver' in window){
  const observer=new IntersectionObserver(entries=>{
   for(const entry of entries)if(entry.isIntersecting){
    entry.target.classList.add('arriving');observer.unobserve(entry.target);
   }
  });
  document.querySelectorAll('.landing .band>.wrap').forEach(node=>observer.observe(node));
 }
 window.addEventListener('pageshow',event=>{if(event.persisted)load()});
 load();
})();
