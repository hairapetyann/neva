(async()=>{
 const response=await fetch('/api/me');
 if(!response.ok)return;
 const user=await response.json();
 const {enabled}=await (await fetch('/api/modules')).json();
 const rules=document.createElement('style');
 rules.textContent=['calendar','nearby','chat'].filter(m=>!enabled.includes(m)).map(m=>'[data-module="'+m+'"]{display:none!important}').join('');
 document.head.append(rules);
 const path=location.pathname,params=new URLSearchParams(location.search);
 const owner=user.accountType==='business';
 const needsSalon=['/manage','/studio','/finance'].includes(path)||
  (path==='/booking'&&['managed','pending','confirmed','completed'].includes(params.get('queue')))||
  (path==='/tools'&&(params.get('tab')==='calendar'||params.get('workspace')==='business'));
 const personal=['/discover','/salon','/booking'].includes(path)||
  (path==='/operations'&&params.has('family'))||
  (path==='/tools'&&['chat','nearby'].includes(params.get('tab')));
 if(needsSalon&&!user.roles.includes('owner')){
  if(owner)sessionStorage.setItem('nevaMode','business');
  location.replace('/home');return;
 }
 if(owner){
  if(needsSalon||path==='/plans'||(path==='/operations'&&!params.has('family')))sessionStorage.setItem('nevaMode','business');
  else if(personal)sessionStorage.setItem('nevaMode','client');
 }
 const business=owner&&sessionStorage.getItem('nevaMode')!=='client';
 const connect=document.getElementById('connect');
 if(connect&&path==='/profile'&&!owner&&!params.has('staff'))connect.hidden=false;
 const workUrl='/booking?queue=managed#appointments';
 if(business){
  for(const a of document.querySelectorAll('nav a[href="/booking"]')){
   a.hidden=!user.roles.includes('owner');
   a.href=workUrl;
   a.textContent=({en:'Salon bookings',hy:'Սրահի այցեր'})[document.documentElement.lang]||'Записи салона';
  }
 }
 if(owner&&path!=='/home'){
  const nav=document.querySelector('nav');
  if(nav){
   const toggle=document.createElement('button');
   toggle.type='button';
   const titles=business?['Перейти в режим клиента','Switch to client','Անցնել հաճախորդի ռեժիմի']:['Мой бизнес','My business','Իմ բիզնեսը'];
   const index=({en:1,hy:2})[document.documentElement.lang]||0;
   const label=document.createElement('strong');
   label.textContent=(business?['Бизнес','Business','Բիզնես']:['Клиент','Client','Հաճախորդ'])[index];
   nav.prepend(label);
   toggle.textContent=titles[index];
   toggle.onclick=()=>{sessionStorage.setItem('nevaMode',business?'client':'business');location.assign('/home')};
   nav.append(toggle);
  }
 }
 window.addEventListener('pageshow',event=>{if(event.persisted&&path!=='/home')location.reload()});
 const icons={
  home:'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',
  discover:'M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
  booking:'M3 6h18v15H3z M7 3v5m10-5v5M3 11h18m-13 5h3',
  profile:'M4 21a8 7 0 0 1 16 0M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  studio:'M4 12v9h16v-9M2 9l3-6h14l3 6q-2 5-5 1-5 4-10 0-3 4-5-1ZM10 21v-6h4v6',
  finance:'M3 20V9m6 11V4m6 16v-7m6 7V7'
 };
 const links=business?[['home','Главная'],['booking','Записи'],['studio','Салон'],['finance','Финансы'],['profile','Профиль']]:
 [['home','Главная'],['discover','Каталог'],['booking','Записи'],['profile','Профиль']];
 const active=({salon:'discover',manage:'studio',plans:'finance',staff:'booking',admin:'profile'})[location.pathname.slice(1)]||location.pathname.slice(1);
 const css=document.createElement('style');
 css.textContent=`
 body{padding-bottom:calc(116px + env(safe-area-inset-bottom))!important}
 html{scroll-padding-bottom:112px}
 #nevaDock{position:fixed;z-index:20;bottom:calc(10px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);width:min(510px,calc(100% - 16px));box-sizing:border-box;display:flex;padding:6px;background:#fbf9f5fa;backdrop-filter:blur(18px);border:1px solid #d9d5cb;border-radius:26px;box-shadow:0 6px 24px #22303b1a}
 #nevaDock a{flex:1;min-width:0;display:grid;justify-items:center;padding:8px 0;gap:4px;font:550 clamp(10px,2.85vw,12px)/1.2 system-ui;text-decoration:none;color:#4c636d;border-radius:20px;white-space:nowrap}
 #nevaDock a[aria-current],#nevaDock a:hover{background:#dde4e3;color:#22303b}
 #nevaDock svg{width:21px;height:21px;stroke:currentColor;fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
 @media(max-height:480px){body:focus-within:has(input:focus,textarea:focus) #nevaDock{display:none}}
 `;
 document.head.append(css);
 const dock=document.createElement('div');
 dock.id='nevaDock';dock.setAttribute('role','navigation');dock.setAttribute('aria-label',({hy:'Գլխավոր ցանկ',en:'Main menu'})[document.documentElement.lang]||'Главное меню');
 for(const [key,title] of links){
  if(business&&!user.roles.includes('owner')&&!['home','profile'].includes(key))continue;
  const link=document.createElement('a');
  link.href=business&&key==='booking'?workUrl:'/'+key;
  link.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[key]+'"/></svg>';
  const words={en:{home:'Home',discover:'Explore',booking:'Bookings',finance:'Finance',studio:'Salon',profile:'Profile'},hy:{home:'Գլխավոր',discover:'Որոնում',booking:'Այցեր',finance:'Ֆինանս',studio:'Սրահ',profile:'Պրոֆիլ'}};
  link.append(words[document.documentElement.lang]?.[key]||title);
  if(active===key)link.setAttribute('aria-current','page');
  dock.append(link);
 }
 const slot=document.getElementById('languageSlot');
 if(slot&&location.pathname==='/home')slot.before(dock);
 else document.body.append(dock);
})().catch(()=>{});
