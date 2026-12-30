'use strict';
const CACHE='lucie-studio-1.10.2';
const ASSETS=['./','./index.html','./core.js','./photos.js','./studio.js','./studio.css','./lucie-ui.js','./lucie.css','./zip-worker.js','./queue.js','./offers.mjs','./suivi.mjs','./suivi-data.mjs','./suivi-ecriture.mjs','./suivi-gestes.mjs','./suivi-registres.mjs','./suivi-dossiers.mjs','./reperes.mjs','./comptes-data.mjs','./comptes.mjs','./relay-client.mjs','./offer-messages.mjs','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
// Activate after old windows close. Never delete IndexedDB or localStorage.
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(async cache=>{for(const path of ASSETS){const response=await fetch(new Request(path,{cache:'reload'}));if(!response.ok)throw Error('Asset unavailable');await cache.put(path,response)}})));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('lucie-studio-')&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin)return;
const relative='./'+url.pathname.slice(new URL(self.registration.scope).pathname.length);
if(!ASSETS.includes(relative)&&event.request.mode!=='navigate')return;
event.respondWith(caches.open(CACHE).then(async cache=>(await cache.match(event.request,{ignoreSearch:true}))||(event.request.mode==='navigate'?await cache.match('./index.html'):null)||fetch(event.request)));
});
