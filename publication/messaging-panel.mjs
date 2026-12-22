// Section « Favoris » du panneau : lecture, correspondance des articles, validation et liaison avec l’iPhone.
import {favourites} from './inbox.mjs';
import {createSendLog,openSendStore} from './send-log.mjs';
import {createRelay,relayConfig,pairingCode} from './relay.mjs';
import {prepareFavourites,suggestNumbers,syncRelay,expired} from './messaging.mjs';
import {euros} from './today.mjs';
const NOTIFICATIONS='https://www.vinted.fr/member/notifications',EVERY=2e4;
const STATES={prepared:'À valider',approved:'Validée, pas envoyée : l’envoi n’existe pas encore',cancelled:'Ignorée',expired:'Expirée',sent:'Envoyée',uncertain:'À vérifier sur Vinted',failed:'Non envoyée',sending:'Envoi en cours'};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

// Ouvre la page des notifications, la lit, puis referme cet onglet. Aucun clic sur Vinted.
async function readNotifications(api){
 const tab=await api.tabs.create({url:NOTIFICATIONS,active:true});let error='Page des notifications non chargée.';
 try{
  for(let i=0;i<15;i++){
   await pause(1000);
   try{
    await api.scripting.executeScript({target:{tabId:tab.id},files:['inbox-dom.js']});
    const [r]=await api.scripting.executeScript({target:{tabId:tab.id},func:()=>{try{return {ok:true,data:globalThis.LucieInbox.notifications()};}catch(e){return {ok:false,error:e.message};}}});
    if(r?.result?.ok)return r.result.data;error=r?.result?.error||error;
   }catch(e){error=e.message;}
  }
  throw Error('Lecture impossible : '+error+' Vérifie que tu es connecté à Vinted.');
 }finally{await Promise.resolve(api.tabs.remove(tab.id)).catch(()=>{});}
}

export async function mountMessaging({api,$,el,run,status,sheet}){
 const log=createSendLog(openSendStore());await log.recover();await log.purge();
 const saved=await api.storage.local.get(['lucieVintedLinks','lucieRelay']);
 const links=saved.lucieVintedLinks||{};let found=[],last=null,relay=null,timer=null,syncing=false;
 const memory={get:async()=>(await api.storage.local.get('lucieRelayToken')).lucieRelayToken||null,set:value=>value?api.storage.local.set({lucieRelayToken:value}):api.storage.local.remove('lucieRelayToken')};
 const button=(text,label,action)=>{const b=el('button',text,'secondary small');b.type='button';b.setAttribute('aria-label',label);b.onclick=()=>run(action);return b;};

 async function render(){
  const stopped=await log.stopped(),entries=(await log.list()).filter(e=>e.kind==='favori'&&!e.purged).sort((a,b)=>b.createdAt-a.createdAt);
  $('messageStop').textContent=stopped?'Reprendre la messagerie':'Tout arrêter';$('messageStopped').hidden=!stopped;
  $('messageList').replaceChildren(...entries.slice(0,20).map(e=>{
   const state=expired(e)?'expired':e.state,item=el('li');
   item.append(el('strong',`#${e.number} · ${e.name}`),el('p',`${euros(e.price)} au lieu de ${euros(e.shown)} · il te resterait ${euros(e.profit)}`),el('p',STATES[state]||state));
   if(state==='prepared'){
    const row=el('div',undefined,'row');item.append(el('p','« '+e.text+' »'));
    row.append(button('Valider','Valider : article '+e.number,async()=>{const r=await log.approve(e.key,{price:e.price,text:e.text,by:'kevin'});await render();if(!r.ok)throw Error(r.reason);sync();status('Offre validée. Rien n’est envoyé : l’envoi n’existe pas encore dans Lucie.');}),
     button('Ignorer','Ignorer : article '+e.number,async()=>{await log.cancel(e.key);await render();status('Offre ignorée.');sync();}));item.append(row);
   }
   return item;
  }));
  $('messageLinks').replaceChildren(...(last?.unlinked||[]).map(({item,title})=>{
   const li=el('li'),select=el('select'),none=el('option','Choisis l’article…');none.value='';select.setAttribute('aria-label','Article correspondant à '+title);
   select.append(none,...suggestNumbers(title,sheet().rows).map(r=>{const o=el('option',`#${r.number} · ${r.name}`);o.value=r.number;return o;}));
   li.append(el('strong',title||'Annonce '+item),select,button('Confirmer','Confirmer l’article : '+title,async()=>{
    if(!select.value)throw Error('Choisis d’abord l’article correspondant.');
    links[item]=select.value;await api.storage.local.set({lucieVintedLinks:links});await prepare();status(`Annonce reliée à l’article #${select.value}.`);
   }));return li;
  }));
  $('messageLinksTitle').hidden=!last?.unlinked.length;
 }
 async function prepare(){
  const {rows,at}=sheet();last=await prepareFavourites({favourites:found,links,rows,sheetAt:at,log});
  const pending=(await log.list()).filter(e=>e.kind==='favori'&&e.state==='prepared'&&!expired(e)).length;
  $('messageSummary').textContent=`${pending} offre(s) à valider`+(last.unlinked.length?` · ${last.unlinked.length} annonce(s) à relier`:'')+(last.waiting?` · ${last.waiting} favori(s) trop récent(s), réessaie dans 30 minutes`:'');
  $('messageSkipped').replaceChildren(...last.skipped.map(s=>el('li',`#${s.number} · ${s.reason}`)));await render();
 }
 $('messageRead').onclick=()=>run(async()=>{
  // Un suivi trop ancien ferait proposer un article déjà vendu.
  await sheet().refresh();status('Lecture de tes notifications Vinted…');
  const read=favourites(await readNotifications(api));found=read.items;await prepare();
  status(`${found.length} favori(s) lu(s)${read.unreadable?`, ${read.unreadable} à regarder toi-même`:''}. Rien n’a été envoyé.`);sync();
 });
 $('messageStop').onclick=()=>run(async()=>{const stopped=await log.stopped();await(stopped?log.resume():log.stop('demandé dans Lucie.'));await render();status(stopped?'Messagerie reprise.':'Messagerie arrêtée.');sync();});

 const tell=text=>{$('relayState').textContent=text;};
 function show(){const on=Boolean(relay);$('relayForm').hidden=on;$('relayOn').hidden=!on;if(!on)tell('iPhone non relié.');}
 async function sync(){
  if(!relay||syncing)return;syncing=true;clearTimeout(timer);const current=relay;
  try{const r=await syncRelay({relay:current,log});if(current===relay){tell(`iPhone relié · ${r.offers} offre(s) visibles · ${new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})}`);if(r.orders)await render();}}
  catch(e){if(current===relay){tell(e.message);if(!await memory.get()){relay=null;show();tell(e.message);}}}
  finally{syncing=false;if(relay)timer=setTimeout(sync,EVERY);}
 }
 $('relayConnect').onclick=()=>run(async()=>{
  const password=$('relayPassword').value;$('relayPassword').value='';
  const {apiKey,origin}=relayConfig({databaseURL:$('relayURL').value.trim(),apiKey:$('relayKey').value.trim()}),config={databaseURL:origin,apiKey};
  if(!$('relayMail').value.trim()||!password)throw Error('Saisis ton adresse et ton mot de passe Firebase.');
  const next=createRelay(config,memory);await next.signIn($('relayMail').value.trim(),password);
  await api.storage.local.set({lucieRelay:config});relay=next;show();tell('Connexion en cours…');status('PC relié. Copie maintenant le code de liaison pour ton iPhone.');sync();
 });
 $('relayCopy').onclick=()=>run(async()=>{const {lucieRelay}=await api.storage.local.get('lucieRelay');await navigator.clipboard.writeText(pairingCode(lucieRelay));status('Code de liaison copié. Colle-le dans l’appli, onglet Offres.');});
 $('relayDisconnect').onclick=()=>run(async()=>{clearTimeout(timer);const old=relay;relay=null;await old?.signOut();show();status('Liaison fermée sur ce PC.');});
 $('relayURL').value=saved.lucieRelay?.databaseURL||'';$('relayKey').value=saved.lucieRelay?.apiKey||'';
 if(saved.lucieRelay&&await memory.get())try{relay=createRelay(saved.lucieRelay,memory);}catch{}
 show();await render();sync();
}
