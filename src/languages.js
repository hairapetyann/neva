(()=>{
 const select=document.createElement('select');
 select.id='nevaLanguage';
 select.setAttribute('aria-label','Язык / Լեզու / Language');
 select.style.cssText='font:14px system-ui;width:auto;min-width:72px;max-width:130px;min-height:36px;padding:5px 8px;margin:5px 0;border-radius:20px;border:1px solid #c0c9c8;background:#fbf9f5ed;color:#22303b';
 for(const [id,label] of [['ru','Русский'],['hy','Հայերեն'],['en','English']])select.add(new Option(label,id));
 select.value=document.documentElement.lang;
 select.onchange=()=>{
  document.cookie='neva_lang='+select.value+'; Path=/; Max-Age=31536000; SameSite=Lax';
  location.reload();
 };
 const slot=document.getElementById('languageSlot');
 if(slot){slot.append(select);return;}
 const container=document.querySelector('nav,header');
 if(container)container.append(select);else document.body.prepend(select);
})();
