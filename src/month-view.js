function monthView(box,selected,free,pick,month,history=false,marker){
 const lang=document.documentElement.lang||'ru';
 const words=({
  en:['Previous month','Next month','Available times','Today'],
  hy:['Նախորդ ամիս','Հաջորդ ամիս','Ազատ ժամեր','Այսօր'],
  ru:['Предыдущий месяц','Следующий месяц','Есть свободное время','Сегодня']
 })[lang]||['Previous','Next','Available','Today'];
 if(marker)words[2]=marker;
 const iso=x=>x.toISOString().slice(0,10);
 const today=iso(new Date(Date.now()+14400000));
 const start=new Date((month||selected||today).slice(0,7)+'-01T00:00:00Z');
 const y=start.getUTCFullYear(),m=start.getUTCMonth();
 const dayAt=(day,shift=0)=>new Date(Date.UTC(y,m+shift,day));
 const format=(x,opts)=>{
  if(lang!=='hy')return x.toLocaleDateString(lang,{...opts,timeZone:'UTC'});
  const monthName=['Հունվար','Փետրվար','Մարտ','Ապրիլ','Մայիս','Հունիս','Հուլիս','Օգոստոս','Սեպտեմբեր','Հոկտեմբեր','Նոյեմբեր','Դեկտեմբեր'][x.getUTCMonth()];
  if(opts.weekday)return ['Կիր','Երկ','Երք','Չրք','Հնգ','Ուրբ','Շբթ'][x.getUTCDay()];
  return (opts.dateStyle?x.getUTCDate()+' ':'')+monthName+' '+x.getUTCFullYear();
 };
 const make=(parent,tag,label)=>{
  const node=document.createElement(tag);
  node.textContent=label;
  if(tag==='button')node.type='button';
  parent.append(node);return node;
 };
 box.replaceChildren();
 const bar=make(box,'div','');
 const prev=make(bar,'button','‹');
 const title=make(bar,'strong',format(start,{month:'long',year:'numeric'}));
 title.setAttribute('aria-live','polite');
 const next=make(bar,'button','›');
 prev.disabled=!history&&iso(start).slice(0,7)<=today.slice(0,7);
 for(const [node,shift] of [[prev,-1],[next,1]]){
  node.setAttribute('aria-label',words[shift<0?0:1]);
  node.onclick=()=>{
   monthView(box,selected,free,pick,iso(dayAt(1,shift)),history,marker);
   const buttons=box.firstChild.querySelectorAll('button');
   buttons[shift<0&&!buttons[0].disabled?0:1].focus();
  };
 }
 const grid=make(box,'div','');
 const offset=(start.getUTCDay()+6)%7;
 for(let n=0;n<7;n++)make(grid,'span',format(dayAt(n+1-offset),{weekday:'short'}));
 for(let n=0;n<offset;n++)make(grid,'span','');
 for(let n=1;n<=dayAt(0,1).getUTCDate();n++){
  const x=dayAt(n),key=iso(x),has=free(key);
  const b=make(grid,'button',n);
  b.dataset.day=key;
  b.disabled=!history&&key<today;
  b.setAttribute('aria-pressed',String(selected===key));
  b.setAttribute('aria-label',format(x,{dateStyle:'full'})+(has?', '+words[2]:''));
  if(key===today)b.setAttribute('aria-current','date');
  if(has)b.classList.add('openDay');
  b.onclick=()=>pick(key);
 }
 const foot=make(box,'footer','');
 make(foot,'small','● '+words[2]);
 make(foot,'button',words[3]).onclick=()=>pick(today);
}
