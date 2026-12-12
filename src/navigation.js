(async()=>{
 const response=await fetch('/api/me');
 if(!response.ok)return;
 const user=await response.json();
 const {enabled}=await (await fetch('/api/modules')).json();
 const rules=document.createElement('style');
 rules.textContent=['calendar','nearby','chat'].filter(m=>!enabled.includes(m)).map(m=>'[data-module="'+m+'"]{display:none!important}').join('');
 document.head.append(rules);
 const business=user.accountType==='business'&&sessionStorage.getItem('nevaMode')!=='client';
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
 if(!business)links.splice(3,0,user.roles.includes('staff')?['staff','Мастер']:['tools?tab=chat','Сообщения']);
 if(!enabled.includes('chat')&&links[3][0]==='tools?tab=chat')links.splice(3,1);
 icons.staff=icons.studio;
 icons['tools?tab=chat']='M4 4h16v13H10l-6 4z M8 9h8M8 13h5';
 const active=({salon:'discover',manage:'studio',plans:'finance',staff:business?'booking':'staff',tools:'tools?tab=chat',operations:business?'studio':'profile',admin:'profile'})[location.pathname.slice(1)]||location.pathname.slice(1);
 const css=document.createElement('style');
 css.textContent=`
 body{padding-bottom:calc(116px + env(safe-area-inset-bottom))!important}
 html{scroll-padding-bottom:112px}
 #nevaDock{position:fixed;z-index:20;bottom:calc(10px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);width:min(510px,calc(100% - 16px));box-sizing:border-box;display:flex;padding:6px;background:#fbf5f2f5;backdrop-filter:blur(18px);border:1px solid #f0dfd9;border-radius:26px;box-shadow:0 6px 24px #2d24231a}
 #nevaDock a{flex:1;min-width:0;display:grid;justify-items:center;padding:8px 0;gap:4px;font:550 clamp(10px,2.85vw,12px)/1.2 system-ui;text-decoration:none;color:#7b5646;border-radius:20px;white-space:nowrap}
 #nevaDock a[aria-current],#nevaDock a:hover{background:#f0dfd9;color:#6b4a3c}
 #nevaDock svg{width:21px;height:21px;stroke:currentColor;fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
 @media(max-height:480px){body:focus-within:has(input:focus,textarea:focus) #nevaDock{display:none}}
 `;
 css.textContent+=`
 #nevaDock{width:min(435px,calc(100% - 32px));border:0;background:transparent;box-shadow:none;backdrop-filter:none;padding:0;gap:0;bottom:calc(14px + env(safe-area-inset-bottom))}
 #nevaDock:before{content:'';position:absolute;inset:0 68px 0 0;background:#27252feF;border-radius:40px;box-shadow:0 10px 32px #39294436;backdrop-filter:blur(18px);z-index:-1}
 #nevaDock a{display:flex;align-items:center;justify-content:center;height:60px;padding:0;color:#c3bfca;font-size:0;gap:0}
 #nevaDock svg{width:23px;height:23px}
 #nevaDock a[aria-current],#nevaDock a:hover{background:radial-gradient(circle,#ffd9e7 0,#ffaace 21px,transparent 22px);color:#292333}
 #nevaDock a:last-child{margin-left:8px;flex:0 0 60px;border:5px solid #292733;border-radius:50%;background:#ffe0ef;color:#382333;overflow:hidden;font-size:20px}
 #nevaDock a:last-child[aria-current]{border-color:#ac4e78}
 [data-portrait] img{width:100%;height:100%;object-fit:cover;display:block;border-radius:50%}
 `;
 document.head.append(css);
 const dock=document.createElement('div');
 dock.id='nevaDock';dock.setAttribute('role','navigation');dock.setAttribute('aria-label',({hy:'Գլխավոր ցանկ',en:'Main menu'})[document.documentElement.lang]||'Главное меню');
 for(const [key,title] of links){
  const link=document.createElement('a');
  link.href='/'+key;
  link.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[key]+'"/></svg>';
  const words={en:{home:'Home',discover:'Explore',booking:'Bookings',finance:'Finance',studio:'Salon',profile:'Profile'},hy:{home:'Գլխավոր',discover:'Որոնում',booking:'Այցեր',finance:'Ֆինանս',studio:'Սրահ',profile:'Պրոֆիլ'}};
  const lang=document.documentElement.lang;
  const label=words[lang]?.[key]||({en:{staff:'Specialist','tools?tab=chat':'Messages'},hy:{staff:'Մասնագետ','tools?tab=chat':'Հաղորդագրություններ'}}[lang]?.[key])||title;
  link.title=label;link.setAttribute('aria-label',label);
  if(key==='profile'){link.dataset.portrait='';link.textContent=user.email[0].toUpperCase()}
  if(active===key)link.setAttribute('aria-current','page');
  dock.append(link);
 }
 document.body.append(dock);
 const nodes=document.querySelectorAll('[data-portrait]');
 for(const node of nodes)node.textContent=user.email[0].toUpperCase();
 const r=await fetch('/api/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'readPortrait'})});
 if(!r.ok)return;
 const {image}=await r.json();
 if(image)for(const node of nodes){
  const img=document.createElement('img');img.alt='';img.src='data:image/jpeg;base64,'+image;node.replaceChildren(img);
 }
})().catch(()=>{});
