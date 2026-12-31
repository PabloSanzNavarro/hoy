// Red primero; sin conexión, la última copia. Solo guarda los archivos de la app, nunca los datos de GitHub.
const C='hoy-20261231154606',F=['./','estilo.css','app.js','logica.js','github.js','manifest.webmanifest','icono-180.png','sprites/pablo.png'];
addEventListener('install',e=>{skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(F)))});
addEventListener('activate',e=>e.waitUntil(caches.keys().then(l=>Promise.all(l.filter(k=>k.startsWith('hoy-')&&k!==C).map(k=>caches.delete(k)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
 e.respondWith(fetch(e.request).then(r=>{if(r.ok){const k=r.clone();caches.open(C).then(c=>c.put(e.request,k))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||caches.match('./'))))});
// Avisos: llegan de GitHub a su hora y, al tocarlos, abren su pantalla.
addEventListener('push',e=>{let d={};try{d=e.data.json()}catch{}e.waitUntil(registration.showNotification(d.titulo||'Hoy',{body:d.texto||'',tag:d.tag||'hoy',icon:'icono-180.png',data:/^[a-z]*$/.test(d.ruta||'')?d.ruta:''}))});
addEventListener('notificationclick',e=>{e.notification.close();const u=new URL('./#'+(e.notification.data||''),registration.scope).href;
 e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>l[0]?l[0].focus().then(c=>c.navigate(u)).catch(()=>clients.openWindow(u)):clients.openWindow(u)))});
