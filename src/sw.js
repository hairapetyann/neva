self.addEventListener('fetch',event=>{
 if(event.request.mode==='navigate')event.respondWith(fetch(event.request).catch(()=>new Response(
 '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Néva</title><main><h1>Néva</h1><p>Нет подключения. Для проверки расписания нужен интернет.</p><button onclick="location.reload()">Повторить</button></main></html>',
 {headers:{'Content-Type':'text/html;charset=utf-8'}})));
});
self.addEventListener('push',event=>{
 event.waitUntil(self.registration.showNotification('Néva',{
  body:'Есть обновления по записям. Откройте уведомления.',tag:'neva-visits',icon:'/icon-192.png'
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  let url='/booking#notices';
  try{
   const latest=async workspace=>{
    const res=await fetch('/api/inbox',{headers:{'X-Neva-Workspace':workspace},cache:'no-store'});
    if(!res.ok)return 0;
    return (await res.json()).items.find(item=>!item.seen)?.id||0;
   };
   const [client,business]=await Promise.all([latest('client'),latest('business')]);
   if(business>client)url='/booking?queue=managed#notices';
  }catch{url='/home'}
  return self.clients.openWindow(url);
 })());
});

