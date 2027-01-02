// Section « Favoris » du panneau : lecture, correspondance des articles, validation et liaison avec l’iPhone.
import {amount,favourites} from './inbox.mjs';
import {createSendLog,openSendStore} from './send-log.mjs';
import {createRelay,relayConfig,pairingCode,publicArticles,publicReading,publishedRef,READ_LIFE} from './relay.mjs';
import {itemsToPrice,prepareFavourites,suggestNumbers,syncRelay,expired,recheckOffer,retireOffers,STALE,DEFAULT_MESSAGE} from './messaging.mjs';
import {HOURS_NOTE,SEND_HOURS,sendingNow,MESSAGE_TYPES,chosenDay,dateOf,depositDays,messageText,messageType,queuedNote} from './offer-messages.mjs';
import {checkArticle,deliver,offerURL,vintedPage} from './delivery.mjs';
import {euros,serialOf} from './today.mjs';
import {normalizeNumber} from './stock.mjs';
import {matchOnline,readListings} from './online.mjs';
import {sameFollow} from './follow.mjs';
import {REPOST,askedRepost,nextRepost,publicRepost,recoverReposts,repostRef,republish,vintedWeb} from './repost.mjs';
const NOTIFICATIONS='https://www.vinted.fr/member/notifications',EVERY=2e4,READ_AGAIN=2*6e4,ONLINE_LIFE=30*6e4,FRESH=10*6e4;
const STATES={prepared:'À valider',approved:'Validée, pas encore envoyée',cancelled:'Ignorée',expired:'Expirée. « Lire mes favoris » peut la proposer à nouveau',sent:'Envoyée',uncertain:'À vérifier sur Vinted',failed:'Non envoyée',sending:'Envoi en cours'};
const active=e=>['prepared','approved'].includes(e.state)&&!expired(e);
const hour=at=>new Date(at).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}),moment=at=>new Date(at).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
// Le journal répond en trois mots ; Kevin doit savoir quoi faire.
const explain=reason=>reason==='Hors des heures d’envoi.'?'Rien n’est parti. '+HOURS_NOTE:reason;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

// Ouvre une page Vinted, la lit avec une fonction de LucieInbox, puis referme cet onglet. Aucun clic sur Vinted.
async function readPage(api,url,reader,error,{file='inbox-dom.js',lib='LucieInbox'}={}){
 const tab=await api.tabs.create({url,active:true});
 try{
  for(let i=0;i<15;i++){
   await pause(1000);
   try{
    await api.scripting.executeScript({target:{tabId:tab.id},files:[file]});
    const [r]=await api.scripting.executeScript({target:{tabId:tab.id},func:(name,lib)=>{try{return {ok:true,data:globalThis[lib][name]()};}catch(e){return {ok:false,error:e.message};}},args:[reader,lib]});
    if(r?.result?.ok)return r.result.data;error=r?.result?.error||error;
   }catch(e){error=e.message;}
  }
  throw Error(error);
 }finally{await Promise.resolve(api.tabs.remove(tab.id)).catch(()=>{});}
}
const readNotifications=api=>readPage(api,NOTIFICATIONS,'notifications','Page des notifications non chargée.').catch(e=>{throw Error('Lecture impossible : '+e.message+' Vérifie que tu es connecté à Vinted.');});
// Annonces actives du compte connecté : une seule page, déroulée jusqu’au nombre affiché par Vinted.
const CLOSET={file:'closet-dom.js',lib:'LucieCloset'};
async function readCloset(api,member){
 const tab=await api.tabs.create({url:'https://www.vinted.fr/member/'+member,active:true});
 const call=async name=>{
  await api.scripting.executeScript({target:{tabId:tab.id},files:[CLOSET.file]});
  const [r]=await api.scripting.executeScript({target:{tabId:tab.id},func:name=>{try{return {ok:true,data:globalThis.LucieCloset[name]()};}catch(e){return {ok:false,error:e.message};}},args:[name]});
  if(!r?.result?.ok)throw Error(r?.result?.error||'Page de tes annonces non chargée.');return r.result.data;
 };
 try{
  let found=null,error,still=0,seen=-1;
  for(let i=0;i<60&&still<8;i++){
   await pause(1000);
   try{await call('active');found=await call('read');if(found.items.length>=found.total)break;await call('more');still=found.items.length===seen?still+1:0;seen=found.items.length;}
   catch(e){error=e;still++;}
  }
  if(!found)throw error||Error('Page de tes annonces non chargée.');return found;
 }finally{await Promise.resolve(api.tabs.remove(tab.id)).catch(()=>{});}
}
// Prix de l’annonce, ou null : jamais un prix deviné.
async function readPrice(api,item){
 try{const read=await readPage(api,'https://www.vinted.fr/items/'+item,'listing','Page de l’annonce non chargée.');return read.item===item?amount(read.price)||null:null;}catch{return null;}
}

export async function mountMessaging({api,$,el,run,runVinted,status,sheet,picture,badge,fiches=async()=>[],fiche=async()=>null,photo}){
 const log=createSendLog(openSendStore());await log.recover();await log.purge();
 const saved=await api.storage.local.get(['lucieVintedLinks','lucieRelay','lucieAutoSend','lucieMessage','luciePublished','lucieMember','lucieOnline','lucieTitles','lucieRefused','lucieToSend','lucieReposts']);
 const links=saved.lucieVintedLinks||{};let member=saved.lucieMember||null,online=saved.lucieOnline||null,titles=saved.lucieTitles||{},refused=saved.lucieRefused||{},match={linked:[],doubts:[],missing:[]},onlineError='';
 let found=[],prices={},last=null,relay=null,timer=null,syncing=false,again=false,stream=null,published=saved.luciePublished||{},auto=saved.lucieAutoSend||0,message=saved.lucieMessage||{type:'rapide',day:null,on:null};
 const blocked=new Map(),reposts=recoverReposts(saved.lucieReposts||{}),keepReposts=()=>api.storage.local.set({lucieReposts:reposts});await keepReposts();
 // Lecture demandée par l’iPhone, dernière lecture, et heure avant laquelle les détails ne sont pas renvoyés (anciennes règles).
 let asked=null,readAt=0,plainUntil=0,shared={},linked=false,planned=new Map();const toSend=new Map(Object.entries(saved.lucieToSend||{}));
 const enrich=e=>{if(blocked.has(e.key)&&e.state==='approved')e={...e,note:blocked.get(e.key)};else if(planned.has(e.key)&&e.state==='approved')e={...e,note:queuedNote(planned.get(e.key))};if(e.who)return e;const f=found.find(f=>f.buyer===e.buyer&&f.item===e.item);return f?{...e,who:f.who,title:f.title,favAt:f.at}:e;};
 const memory={get:async()=>(await api.storage.local.get('lucieRelayToken')).lucieRelayToken||null,set:value=>value?api.storage.local.set({lucieRelayToken:value}):api.storage.local.remove('lucieRelayToken')};
 const button=(text,label,action,main=false)=>{const b=el('button',text,'btn'+(main?' primary':''));b.type='button';b.setAttribute('aria-label',label);b.onclick=()=>run(action);return b;};
 // Envoyer, ou lire un prix, ouvre un onglet Vinted : jamais pendant qu’un formulaire se remplit.
 const sendButton=(text,label,action)=>{const b=button(text,label,action,true);b.dataset.lane='fiche offres';b.onclick=()=>runVinted(action);return b;};

 const option=(value,text)=>{const o=el('option',text);o.value=value;return o;};
 $('messageType').replaceChildren(...MESSAGE_TYPES.map(t=>option(t.id,t.label)));
 function showMessage(){
  $('messageType').value=message.type;$('messageDayRow').hidden=!messageType(message.type)?.day;
  $('messageDay').replaceChildren(...depositDays().map(d=>option(d.day,d.label)));$('messageDay').value=chosenDay(message);
  const said=messageText(message);$('messagePreview').textContent=said.ok?said.text||'L’offre part sans message.':said.reason;
  const kind=messageType(message.type),day=kind?.day&&depositDays().find(d=>d.day===chosenDay(message));$('messageOptionsTitle').textContent='Message : '+(kind?.label||'')+(day?' · dépôt '+day.label.toLowerCase():'');
 }
 const chooseMessage=async()=>{message={type:$('messageType').value,day:$('messageDay').value||null,on:dateOf()};showMessage();await api.storage.local.set({lucieMessage:message});};
 $('messageType').onchange=$('messageDay').onchange=chooseMessage;
 async function render(){
  showMessage();await plan();
  const stopped=await log.stopped(),entries=(await log.list()).filter(e=>e.kind==='favori'&&!e.purged).map(enrich).sort((a,b)=>active(b)-active(a)||b.createdAt-a.createdAt);
  badge(entries.filter(e=>e.state==='prepared'&&!expired(e)).length);
  $('messageStop').textContent=stopped?'Reprendre la messagerie':'Tout arrêter';$('messageStopped').hidden=!stopped;
  $('messageList').replaceChildren(...entries.slice(0,Math.max(20,entries.filter(active).length)).map(e=>{
   const state=expired(e)?'expired':e.state,item=el('li');
   const head=el('div',undefined,'offer'),what=el('div',undefined,'what'),price=el('div',undefined,'price');
   price.append(el('strong',euros(e.price)),el('s',euros(e.shown)));what.append(LucieUI.numberTag(e.number),el('span',e.name,'name'),price,el('p','Il te reste '+euros(e.profit),'left'));head.append(picture(e.number),what);item.append(head);
   if(e.who||e.favAt)item.append(el('p',(e.who||'Pseudo non lu')+(e.favAt?' · favori du '+moment(e.favAt):''),'who'));if(e.title)item.append(el('p','Annonce : '+e.title));
   if(state!=='prepared')item.append(el('p',(state==='expired'&&e.note?'Retirée':STATES[state]||state)+(state==='approved'?' (accord valable jusqu’à '+hour(e.approvedAt+SEND_HOURS.approval*36e5)+')':'')+(e.note&&state!=='approved'?' · '+e.note:'')));else if(e.note)item.append(el('p',e.note));
   if(['prepared','approved'].includes(state)&&e.onVinted&&e.sheetPrice!==e.shown)item.append(el('p',`Prix Vinted : ${euros(e.shown)}. Ton tableau indique ${e.sheetPrice?euros(e.sheetPrice):'un prix illisible'}.`));
   if(state==='approved'){const said=messageText(e.message||DEFAULT_MESSAGE);item.append(el('p',!said.ok?said.reason:said.text?'« '+said.text+' »':'Sans message.'));}
   if(state==='approved'&&e.note)item.append(el('p',planned.has(e.key)?e.note:'Pas envoyée : '+e.note));
   if(state==='prepared'){
    const row=el('div',undefined,'row');
    row.append(button('Ignorer','Ignorer : article '+e.number,async()=>{await log.cancel(e.key);await render();status('Offre ignorée.');sync();}),
     button('Valider','Valider : article '+e.number,async()=>{const said=messageText(message);if(!said.ok)throw Error(said.reason);const r=await log.approve(e.key,{price:e.price,text:e.text,by:'kevin',message});blocked.delete(e.key);await render();if(!r.ok)throw Error(r.reason);status(planned.has(e.key)?'Offre validée. '+queuedNote(planned.get(e.key)):!sendingNow()?'Offre validée, mais rien ne part maintenant. '+HOURS_NOTE:'Offre validée. Rien n’est parti : touche « Envoyer sur Vinted » quand tu veux.');sync();},true));item.append(row);
   }
   if(state==='approved'){
    const row=el('div',undefined,'row');
    row.append(...planned.has(e.key)?[]:[sendButton('Envoyer sur Vinted',`Envoyer sur Vinted : article ${e.number} à ${euros(e.price)}`,()=>sendNow(e))],
     button('Annuler','Annuler : article '+e.number,async()=>{const r=await log.cancel(e.key);await render();if(!r.ok)throw Error(r.reason);status('Offre annulée.');sync();}));item.append(row);
   }
   if(state==='uncertain'){
    const row=el('div',undefined,'row'),settle=sent=>async()=>{await log.settle(e.key,sent);await render();status('C’est noté.');sync();};
    row.append(button('Elle est partie','Offre partie : article '+e.number,settle(true)),button('Elle n’est pas partie','Offre pas partie : article '+e.number,settle(false)));item.append(row);
   }
   return item;
  }));
  $('messageLinks').replaceChildren(...toLink().map(({item,title,who,why})=>{
   const li=el('li'),select=el('select'),none=el('option','Choisis l’article…');none.value='';select.setAttribute('aria-label','Article correspondant à '+title);
   select.append(none,...suggestNumbers(title,sheet().rows).map(r=>{const o=el('option',`N° ${r.number} · ${r.name}`);o.value=r.number;return o;}));
   li.append(el('strong',title||'Annonce '+item),...(who?[el('p','Favori de '+who)]:[]),...(why?[el('p','⚠ '+why)]:[]),select,sendButton('Confirmer','Confirmer l’article : '+title,async()=>{
    if(!select.value)throw Error('Choisis d’abord l’article correspondant.');
    const number=select.value;await keepLink(item,number,title);const ready=await prepare();status(`Annonce reliée à l’article n° ${number}.`);share(ready);
   }));return li;
  }));
  $('messageLinksTitle').hidden=!toLink().length;
  // Les liens faits par Lucie restent visibles et s’annulent ici.
  const live=(online?.listings||[]).filter(l=>links[l.item]);$('messageLinked').hidden=!live.length;$('messageLinkedTitle').textContent=`${live.length} annonce(s) reliée(s)`;
  $('messageLinkedList').replaceChildren(...live.map(l=>{const li=el('li'),row=sheet().rows.find(r=>r.number===links[l.item]),head=el('div',undefined,'offer'),what=el('div',undefined,'what');what.append(LucieUI.numberTag(links[l.item]),el('span',row?.name||'Article','name'));head.append(picture(links[l.item]),what);li.append(head,el('p','Annonce : '+l.title),button('Ce n’est pas le bon article','Annuler le lien : '+l.title,async()=>{
   refused[l.item]=links[l.item];delete links[l.item];await api.storage.local.set({lucieVintedLinks:links,lucieRefused:refused});
   for(const e of await log.list())if(e.kind==='favori'&&e.item===l.item)await log.revise(e.key,null,Date.now(),'Lien avec l’article annulé.');
   const ready=await prepare();status('Lien annulé. Choisis le bon article dans la liste.');share(ready);
  }));return li;}));
 }
 // Une erreur levée avant le clic laisse l’offre validée ; Lucie ne réessaie pas seule.
 async function send(entry){
  let tab=null,close=true;
  try{
   const ready=await log.ready(entry.key);if(!ready.ok)throw Error(explain(ready.reason));
   status(`Envoi de l’offre pour l’article n° ${entry.number}…`);await sheet().refresh();
   const {rows,at}=sheet(),problem=checkArticle(entry,rows.find(r=>r.number===entry.number),{sheetAt:at});if(problem)throw Error(problem);
   const said=messageText(entry.message||DEFAULT_MESSAGE);if(!said.ok)throw Error(said.reason);
   // L’offre a attendu : l’annonce a pu être republiée, ou son prix changer.
   if(Date.now()-entry.createdAt>STALE){const why=await recheckOffer({entry,row:rows.find(r=>r.number===entry.number),shown:await readPrice(api,entry.item),log});if(why)throw Error(`Article n° ${entry.number} : ${why}`);}
   tab=await api.tabs.create({url:offerURL(entry),active:true});
   const result=await deliver({entry,message:said.text,log,page:vintedPage(api,tab.id)});blocked.delete(entry.key);
   // Dans le doute, l’onglet reste ouvert pour que Kevin regarde la conversation.
   if(result.state!=='sent'){close=false;throw Error(result.state==='failed'?`Offre n° ${entry.number} non envoyée : ${result.note}`:`Offre n° ${entry.number} à vérifier sur Vinted : ${result.note}`);}
   if(result.note)close=false;
   status(`Offre envoyée sur Vinted : article n° ${entry.number} à ${euros(entry.price)}.${result.note?' Attention, '+result.note:''}`);
  }catch(e){if((await log.list()).find(x=>x.key===entry.key)?.state==='approved'){blocked.set(entry.key,e.message);toSend.delete(entry.key);await keepQueue();}throw e;}
  finally{if(tab&&close)await Promise.resolve(api.tabs.remove(tab.id)).catch(()=>{});await render();sync();}
 }
 // File d’envoi : demandes de l’iPhone ou du PC, et, si la case est cochée, offres validées depuis. Une à la fois, espacées par le journal.
 const keepQueue=()=>api.storage.local.set({lucieToSend:Object.fromEntries(toSend)});
 async function plan(){
  const now=Date.now(),approved=(await log.list()).filter(e=>e.kind==='favori'&&e.state==='approved'&&!expired(e)),keys=new Set(approved.map(e=>e.key)),before=toSend.size;
  for(const key of toSend.keys())if(!keys.has(key))toSend.delete(key);if(toSend.size!==before)await keepQueue();
  const rank=e=>toSend.get(e.key)??e.approvedAt,queue=approved.filter(e=>(toSend.has(e.key)||auto&&e.approvedAt>=auto)&&!blocked.has(e.key)).sort((a,b)=>rank(a)-rank(b)),first=Math.max(now,await log.nextAt());
  planned=new Map(queue.map((e,i)=>[e.key,first+i*SEND_HOURS.gap*6e4]));return {next:queue[0],due:first<=now};
 }
 async function askSend(key,now){blocked.delete(key);toSend.set(key,now);await keepQueue();}
 async function sendNext(){const {next,due}=await plan();if(next&&due)await runVinted(()=>send(next),true);}
 // « Envoyer » sur le PC : tout de suite si la voie est libre, sinon à son tour.
 async function sendNow(entry){
  await askSend(entry.key,Date.now());const {next,due}=await plan();
  if(due&&next?.key===entry.key)return send(entry);
  await render();status(`Offre pour l’article n° ${entry.number} : ${queuedNote(planned.get(entry.key)??Date.now())}`);sync();
 }
 // Une annonce à la fois. Deux échecs de suite : Vinted ne répond pas, inutile d’ouvrir les suivantes.
 async function readPrices(){
  const items=(await itemsToPrice({favourites:found,links,log})).filter(item=>!prices[item]);let failed=0;
  for(const [i,item] of items.entries()){
   status(`Lecture des prix sur Vinted : ${i+1} sur ${items.length}…`);const price=await readPrice(api,item);
   if(price){prices[item]=price;failed=0;}else if(++failed===2)break;
  }
 }
 // Annonces à relier : celles d’un favori, puis celles en ligne où Lucie a un doute.
 const toLink=()=>{const wanted=last?.unlinked||[],why=new Map(match.doubts.filter(d=>!d.number).map(d=>[d.item,d.why]));return [...wanted.map(u=>({...u,why:why.get(u.item)})),...match.doubts.filter(d=>!d.number&&!wanted.some(u=>u.item===d.item))];};
 async function keepLink(item,number,title){links[item]=number;titles[item]=title||titles[item]||'';await api.storage.local.set({lucieVintedLinks:links,lucieTitles:titles});}
 // Lecture des annonces en ligne : au plus toutes les 30 minutes, ou si un favori vise une annonce inconnue.
 async function readOnline(within=0){
  if(within?online&&Date.now()-online.at<within&&!onlineError:online&&Date.now()-online.at<ONLINE_LIFE&&found.every(f=>links[f.item]||online.listings.some(l=>l.item===f.item)))return;
  try{
   if(!member){
    status('Recherche de ta page d’annonces…');
    // Sans favori lu, une annonce déjà reliée, la plus récente d’abord, mène à la même page.
    for(const item of [...new Set([...found.map(f=>f.item),...Object.keys(links).sort((a,b)=>b-a)])].slice(0,3))try{member=await readPage(api,'https://www.vinted.fr/items/'+item,'seller','Annonce non chargée.',CLOSET);break;}catch{}
    if(!member)throw Error('ta page n’a pas été trouvée. Lucie réessaiera à la prochaine lecture.');
    await api.storage.local.set({lucieMember:member});
   }
   status('Lecture de tes annonces en ligne…');
   online={at:Date.now(),...readListings(await readCloset(api,member))};onlineError='';await api.storage.local.set({lucieOnline:online});
   if(!online.complete)onlineError='la liste n’a pas pu être lue en entier.';
  }catch(e){onlineError=e.message;if(/bon compte/.test(e.message)){member=null;await api.storage.local.remove('lucieMember');}}
 }
 // Un titre déjà confirmé, dans une fiche ou une annonce reliée, sert à reconnaître une republication.
 async function matchListings(){
  if(!online){match={linked:[],doubts:[],missing:[]};return;}
  const {rows}=sheet(),known=[...(await fiches()).map(r=>({title:r.title,number:normalizeNumber(r.article)})).filter(k=>k.number),...Object.entries(titles).filter(([item])=>links[item]).map(([item,title])=>({title,number:links[item]}))];
  match=matchOnline({listings:online.listings,rows,links,known,refused,complete:online.complete});
  for(const {item,number,title} of match.linked)await keepLink(item,number,title);
  // Un brouillon de Lucie apparu parmi les annonces en ligne : Kevin l’a publié. S’il l’a déjà noté, rien n’est redemandé.
  for(const r of Object.values(reposts))if(['pret','garde'].includes(r.state)&&online.listings.some(l=>l.item===r.draft)){
   const row=rows.find(x=>x.number===r.number),noted=row?.vinted&&row.online>=serialOf(new Date(r.at));
   Object.assign(r,{state:'publie',told:false});await keepReposts();if(!noted)await tellPublished(r.number);
  }
 }
 // Ce qui ne va pas entre Vinted et le suivi, en clair.
 function warnings(){
  const names=new Map(sheet().rows.map(r=>[r.number,r.name]));
  return [...(onlineError?[{title:'Annonces en ligne non vérifiées',why:'Lecture de tes annonces : '+onlineError}]:[]),...match.doubts.filter(d=>d.number).map(d=>({title:d.title,why:d.why})),...match.missing.map(n=>({title:`N° ${n} · ${names.get(n)||'Article'}`,why:reposts[n]?.state==='pret'?'Brouillon prêt sur Vinted : à publier.':'Coché en ligne dans ton suivi, mais absent de tes annonces Vinted.'}))];
 }
 async function prepare(){
  await matchListings();await readPrices();
  const {rows,at}=sheet();await retireOffers({rows,sheetAt:at,links,online,log});last=await prepareFavourites({favourites:found,links,prices,rows,sheetAt:at,log});
  const pending=(await log.list()).filter(e=>e.kind==='favori'&&e.state==='prepared'&&!expired(e)).length;
  $('messageSummary').textContent=`${pending} offre(s) à valider`+(toLink().length?` · ${toLink().length} annonce(s) à relier`:'')+(match.linked.length?` · ${match.linked.length} reliée(s) toute(s) seule(s)`:'')+(last.waiting?` · ${last.waiting} favori(s) trop récent(s), réessaie dans 30 minutes`:'');
  $('messageSkipped').replaceChildren(...warnings().map(w=>el('li',`⚠ ${w.title} · ${w.why}`)),...last.skipped.map(s=>el('li',`N° ${s.number}${s.who?' · '+s.who:''} · ${s.reason}`)));await render();return pending;
 }
 // Des règles Firebase plus anciennes refusent les annonces à relier : le reste du compte rendu part quand même.
 async function report(value){
  for(const links of [true,false])try{return await relay?.write('lecture',publicReading(value,links));}catch(e){if(!/refusé/.test(e.message))return;}
 }
 async function share(ready){
  await sync();if(!relay||!shared.at)return;
  const more=toLink().filter(d=>!last.unlinked.some(u=>u.item===d.item)),why=new Map(toLink().map(d=>[d.item,d.why])),others=last.others.map(o=>o.item&&why.get(o.item)?{...o,why:why.get(o.item)}:o),first=others.filter(o=>o.item);
  if(toLink().length)await relay.write('articles',publicArticles(suggestNumbers('',sheet().rows))).catch(()=>{});
  await report({...shared,ready,unlinked:toLink().length,waiting:last.waiting,old:last.old,others:[...first,...more,...warnings(),...others.filter(o=>!o.item)]});
 }
 // L’iPhone choisit l’article d’une annonce lue ici. Le lien est gardé tout de suite, l’offre suit au tour de liaison.
 async function askLink({item,number}){
  if(links[item])return links[item]===number?{ok:true}:{ok:false,reason:`Annonce déjà reliée à l’article ${links[item]}.`};
  const asked=toLink().find(x=>x.item===item);if(!asked)return {ok:false,reason:'Relance d’abord « Lire mes favoris ».'};
  if(!suggestNumbers('',sheet().rows).some(r=>r.number===number))return {ok:false,reason:`L’article ${number} n’est plus en vente dans ton suivi.`};
  await keepLink(item,number,asked.title);linked=true;return {ok:true};
 }
 async function prepareLinked(){
  if(!linked)return;
  await runVinted(async()=>{
   linked=false;
   // Prix relus avant de proposer. Sans Google, le contrôle « suivi trop ancien » bloque l’offre et le dit.
   await sheet().refresh().catch(()=>{});await share(await prepare());
  },true);
 }
 async function readFavourites(order=null){
  try{
   // Un suivi trop ancien ferait proposer un article déjà vendu.
   await sheet().refresh();status('Lecture de tes notifications Vinted…');
   const read=favourites(await readNotifications(api));found=read.items;prices={};readAt=Date.now();await readOnline();const ready=await prepare();
   plainUntil=0;shared={order,at:readAt,unreadable:read.unreadable};await share(ready);
   status(`${found.length} favori(s) lu(s)${read.unreadable?`, ${read.unreadable} à regarder toi-même`:''}${last.old?`, dont ${last.old} de plus de 3 jours non repris`:''}${last.revised?`, ${last.revised} offre(s) recalculée(s) au prix Vinted`:''}. Rien n’a été envoyé.`);
  }catch(e){await report({order,at:Date.now(),error:e.message||String(e)});throw e;}
 }
 $('messageRead').onclick=()=>runVinted(()=>readFavourites());
 // L’iPhone demande, ce PC lit : une seule lecture à la fois, et jamais en rafale.
 async function askRead(id,now){
  if(await log.stopped())return {ok:false,reason:'La messagerie est arrêtée.'};
  if(now-readAt<READ_AGAIN)return {ok:false,reason:'Favoris déjà lus il y a moins de 2 minutes.'};
  asked={id,at:now};return {ok:true};
 }
 // Si un formulaire se remplit, la lecture attend le tour suivant.
 async function readAsked(){
  if(!asked)return;
  if(Date.now()-asked.at>READ_LIFE){const {id}=asked;asked=null;await relay?.write('lecture',publicReading({order:id,at:Date.now(),error:'Le PC était occupé. Relance la lecture.'})).catch(()=>{});return;}
  await runVinted(()=>{const {id}=asked;asked=null;return readFavourites(id);},true);
 }
 // ---- Republier : brouillon créé et vérifié, puis ancienne annonce supprimée. Kevin publie. ----
 const askRepost=async(order,now)=>{const r=askedRepost(reposts,order,now);if(r.ok)await keepReposts();return r;};
 async function repostNext(){if(nextRepost(reposts)&&!await log.stopped())await runVinted(repostOne,true);}
 async function repostOne(){
  const r=nextRepost(reposts);if(!r)return;const {number}=r,say=text=>status(`${number} · ${text}`);
  Object.assign(r,{state:'encours',at:Date.now(),startedAt:Date.now(),told:false});await keepReposts();sync();
  try{
   say('Vérification dans ton suivi…');await sheet().refresh();const row=sheet().rows.find(x=>x.number===number);
   if(!row)throw Error('Cet article est absent de ton suivi.');if(row.sold||row.reason)throw Error('Bloqué par ton suivi : '+(row.reason||'vendu')+'.');
   await readOnline(r.previous?1:FRESH);if(!online)throw Error('Tes annonces n’ont pas pu être lues : '+(onlineError||'réessaie.'));
   await matchListings();const live=online.listings.filter(l=>links[l.item]===number);if(onlineError&&!live.length)throw Error('Tes annonces n’ont pas pu être lues : '+onlineError);
   if(live.length>1)throw Error('Deux annonces en ligne sont reliées à cet article. Supprime l’ancienne sur Vinted.');
   // Sans lien sûr, rien n’est supprimé au hasard : l’annonce est proposée à relier.
   if(!live.length&&row.vinted&&!r.previous){await share(await prepare());throw Error('Aucune annonce en ligne n’est reliée à cet article. Relie-la dans l’onglet Offres, puis recommence.');}
   const old=live[0],done=await republish({item:old?.item,member,fiche:await fiche(number,say),price:r.asked??old?.price??null,previous:r.previous,web:vintedWeb(api),photo,say});
   Object.assign(r,{state:done.deleted?'pret':'garde',draft:done.draft,text:done.text});await keepLink(done.draft,number,done.title);
   if(old&&done.deleted){online={...online,listings:online.listings.filter(l=>l.item!==old.item)};await api.storage.local.set({lucieOnline:online});}
   status(`Brouillon du ${number} prêt sur Vinted${!done.deleted?'':old?', ancienne annonce supprimée':''}. ${done.text}`);
  }catch(e){Object.assign(r,{state:'echec',text:e.message||String(e)});throw Error(`Republication du ${number} : ${r.text}`);}
  finally{Object.assign(r,{at:Date.now(),endedAt:Date.now(),told:false});await keepReposts();await render();sync();}
 }
 async function sendReposts(current){
  for(const r of Object.values(reposts))if(!r.told){const {state}=r;await current.write('resultats/'+repostRef(r.number),publicRepost(r));if(r.state===state)r.told=true;await keepReposts();}
 }
 // Depuis la fiche du PC : même travail, même attente entre deux.
 async function repost(number){
  const r=await askRepost({number},Date.now());if(!r.ok)return status(r.reason,true);
  if(await log.stopped())return status('La messagerie est arrêtée : reprends-la pour republier.',true);
  if(nextRepost(reposts))await runVinted(repostOne);else status(`Republication du ${number} prévue dans quelques minutes : ${REPOST.gapMinutes} minutes entre deux.`);sync();
 }
 $('messageStop').onclick=()=>run(async()=>{const stopped=await log.stopped();await(stopped?log.resume():log.stop('demandé dans Lucie.'));await render();status(stopped?'Messagerie reprise.':'Messagerie arrêtée.');sync();});

 const tell=text=>{$('relayState').textContent=text;$('offersLink').textContent=relay?'iPhone relié':'iPhone non relié';$('offersLink').classList.toggle('off',!relay);};
 function show(){const on=Boolean(relay);$('relayForm').hidden=on;$('relayOn').hidden=!on;if(!on)tell('iPhone non relié.');}
 // Suivi jusqu’à la vente : numéro et état seulement, envoyés quand ils changent.
 let followAt=0;
 async function sendFollow(current){
  const {follow}=sheet();if(!follow||Date.now()<followAt)return;
  const {lucieFollowSent}=await api.storage.local.get('lucieFollowSent');if(sameFollow(follow,lucieFollowSent)){$('followState').textContent='Suivi des articles à jour sur l’iPhone.';return;}
  try{await current.write('suivi',follow);await api.storage.local.set({lucieFollowSent:follow});$('followState').textContent='Suivi des articles à jour sur l’iPhone.';}
  catch{followAt=Date.now()+36e5;$('followState').textContent='Le suivi des articles n’a pas pu partir vers l’iPhone : republie les règles Firebase. Les offres ne sont pas touchées.';}
 }
 // Publications confirmées sur ce PC, gardées jusqu’à leur départ vers l’iPhone.
 async function sendPublished(current){
  for(const [number,at] of Object.entries(published)){
   await current.write('resultats/'+publishedRef(number),{state:'publie',at});
   if(published[number]===at)delete published[number];await api.storage.local.set({luciePublished:published});
  }
 }
 async function tellPublished(number,at=Date.now()){
  published[number]=at;await api.storage.local.set({luciePublished:published});if(relay)sync();return Boolean(relay);
 }
 // Un ordre de l’iPhone arrive en direct. Sans l’écoute, le tour toutes les 20 secondes le trouve quand même.
 function listen(){stream?.();stream=relay?.listen('ordres',{change:(path,value)=>{if(value)sync();}})||null;}
 async function sync(){
  clearTimeout(timer);if(syncing){again=true;return;}
  const {rows,at}=sheet();if(await retireOffers({rows,sheetAt:at,links,log}).catch(()=>0))await render();if(syncing){again=true;return;}
  if(!relay){const due=Object.values(reposts).some(r=>r.state==='attente');if(auto||toSend.size||due){timer=setTimeout(sync,EVERY);await sendNext();await repostNext();}return;}
  syncing=true;const current=relay;
  try{const r=await syncRelay({relay:current,log,message,askRead,askLink,askSend,askRepost,plan,enrich,details:Date.now()>=plainUntil});if(!r.details&&Date.now()>=plainUntil)plainUntil=Date.now()+36e5;if(current===relay){tell(`iPhone relié · ${r.offers} offre(s) visibles${r.details?'':' sans le pseudo, republie les règles Firebase'} · ${new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})}`);if(r.orders)await render();await sendPublished(current);await sendReposts(current);await sendFollow(current);}}
  catch(e){if(current===relay){tell(e.message);if(!await memory.get()){relay=null;listen();show();tell(e.message);}}}
  finally{syncing=false;if(relay||auto||toSend.size)timer=setTimeout(sync,EVERY);}
  await readAsked();await prepareLinked();await sendNext();await repostNext();
  if(again){again=false;sync();}
 }
 $('messageAuto').checked=Boolean(auto);
 $('messageAuto').onchange=async()=>{auto=$('messageAuto').checked?Date.now():0;await api.storage.local.set({lucieAutoSend:auto});status(auto?'Envoi automatique activé pour les prochaines offres validées.':'Envoi automatique désactivé.');sync();};
 $('relayConnect').onclick=()=>run(async()=>{
  const password=$('relayPassword').value;$('relayPassword').value='';
  const {apiKey,origin}=relayConfig({databaseURL:$('relayURL').value.trim(),apiKey:$('relayKey').value.trim()}),config={databaseURL:origin,apiKey};
  if(!$('relayMail').value.trim()||!password)throw Error('Saisis ton adresse et ton mot de passe Firebase.');
  const next=createRelay(config,memory);await next.signIn($('relayMail').value.trim(),password);
  await api.storage.local.set({lucieRelay:config});await api.storage.local.remove('lucieFollowSent');followAt=0;relay=next;listen();show();tell('Connexion en cours…');status('PC relié. Copie maintenant le code de liaison pour ton iPhone.');sync();
 });
 $('relayCopy').onclick=()=>run(async()=>{const {lucieRelay}=await api.storage.local.get('lucieRelay');await navigator.clipboard.writeText(pairingCode(lucieRelay));status('Code de liaison copié. Colle-le dans l’appli, onglet Offres.');});
 $('relayDisconnect').onclick=()=>run(async()=>{clearTimeout(timer);const old=relay;relay=null;listen();await old?.signOut();show();status('Liaison fermée sur ce PC.');});
 $('relayURL').value=saved.lucieRelay?.databaseURL||'';$('relayKey').value=saved.lucieRelay?.apiKey||'';
 if(saved.lucieRelay&&await memory.get())try{relay=createRelay(saved.lucieRelay,memory);}catch{}
 show();listen();await render();sync();
 return {sync,repost,published:tellPublished};
}
