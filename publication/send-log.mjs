// Journal des envois de la messagerie. Il n’envoie rien : il autorise un envoi, une seule fois, et garde sa trace.
// États : prepared → approved → sending → sent | uncertain | failed ; et cancelled, expired.
const MINUTE=6e4,HOUR=60*MINUTE,DAY=24*HOUR;
export const LOG_DEFAULTS={favouritesPerDay:20,gapMinutes:5,startHour:8,endHour:22,prepareHours:30*24,approvalHours:4,cancelMinutes:2,keepDays:90};
const STOP='!arret',NEEDS_KEVIN=new Set(['favori','lot']),KINDS=new Set(['favori','lot','reponse']);
const part=value=>{const s=String(value??'').trim();if(!s)throw Error('Information manquante pour identifier cet envoi.');return encodeURIComponent(s);};

// Une proposition par acheteur et par article (ou lot) ; une réponse par message reçu.
export function sendKey({kind,buyer,number,numbers,conversation,message}){
 if(kind==='favori')return ['favori',part(buyer),part(number)].join('|');
 if(kind==='lot'){if(!Array.isArray(numbers)||new Set(numbers.map(String)).size<2)throw Error('Un lot contient au moins deux articles.');return ['lot',part(buyer),[...new Set(numbers.map(part))].sort().join('+')].join('|');}
 if(kind==='reponse')return ['reponse',part(conversation),part(message)].join('|');
 throw Error('Type d’envoi inconnu.');
}
const no=reason=>({ok:false,reason});
const sameDay=(a,b)=>new Date(a).toDateString()===new Date(b).toDateString();
// Proposition restée sans suite trop longtemps : rien n’est parti, l’offre peut être préparée à nouveau. Un accord trop vieux ne perd pas l’offre : `renew` la remet à valider.
export const lapsed=(e,now=Date.now(),settings=LOG_DEFAULTS)=>!e.claimedAt&&(e.state==='expired'||['prepared','approved'].includes(e.state)&&now-e.createdAt>settings.prepareHours*HOUR);
// L’offre reste, sans l’accord ni son message.
const unapproved=({approvedAt,approvedBy,message,note,...rest})=>({...rest,state:'prepared'});
const entries=tx=>tx.all().filter(e=>e.key!==STOP);
// Les offres ne partent jamais en rafale. Un envoi incertain compte : il est peut-être parti.
const nextAfter=(all,settings)=>all.reduce((at,e)=>NEEDS_KEVIN.has(e.kind)&&['sent','uncertain'].includes(e.state)&&e.claimedAt?Math.max(at,e.claimedAt+settings.gapMinutes*MINUTE):at,0);

// `store.transact(fn)` exécute fn({get,all,put}) sans interruption possible par un autre envoi.
export function createSendLog(store,options={}){
 const settings={...LOG_DEFAULTS,...options};
 const change=(key,from,fn)=>store.transact(tx=>{const e=tx.get(key);if(!e)return no('Envoi introuvable.');if(!from.includes(e.state))return no(`Action impossible : envoi « ${e.state} ».`);return fn(tx,e);});
 // Ce qui empêche un envoi maintenant, ou null.
 const obstacle=(tx,e,now)=>{
  if(tx.get(STOP))return 'Messagerie arrêtée : '+tx.get(STOP).reason;
  if(now-e.approvedAt>settings.approvalHours*HOUR)return 'Accord expiré.';
  if(e.approvedBy==='auto'&&now-e.approvedAt<settings.cancelMinutes*MINUTE)return 'Délai d’annulation en cours.';
  const hour=new Date(now).getHours();if(hour<settings.startHour||hour>=settings.endHour)return 'Hors des heures d’envoi.';
  const all=entries(tx);if(all.some(x=>x.state==='sending'))return 'Un autre envoi est en cours.';
  if(NEEDS_KEVIN.has(e.kind)){
   // Un envoi incertain compte : il est peut-être parti.
   const buyers=new Set(all.filter(x=>NEEDS_KEVIN.has(x.kind)&&['sent','uncertain'].includes(x.state)&&sameDay(x.claimedAt,now)).map(x=>x.buyer));
   if(!buyers.has(e.buyer)&&buyers.size>=settings.favouritesPerDay)return 'Limite du jour atteinte pour les favoris.';
   if(now<nextAfter(all,settings))return 'Une offre vient de partir : la suivante attend son tour.';
  }
  return null;
 };
 return {
  prepare:(data,now=Date.now())=>store.transact(tx=>{
   if(!KINDS.has(data.kind))throw Error('Type d’envoi inconnu.');
   if(!String(data.text??'').trim())throw Error('Message vide.');
   const key=sendKey(data),known=tx.get(key);if(known&&!lapsed(known,now,settings))return {ok:false,reason:'Déjà dans le journal.',entry:known};
   const entry={...data,key,price:data.price??null,state:'prepared',createdAt:now};tx.put(entry);return {ok:true,entry};
  }),
  // Le prix Vinted a changé avant l’envoi : l’offre repart « à valider », tout accord précédent tombe. Sans nouvelle offre possible, elle expire.
  revise:(key,offer,now=Date.now(),note='')=>change(key,['prepared','approved'],(tx,e)=>{const rest={...unapproved(e),...(note?{note}:{})};tx.put(offer?{...rest,...offer,createdAt:now}:{...rest,state:'expired',finishedAt:now});return {ok:true};}),
  // Accord trop vieux : l’offre redevient « à valider », elle ne part jamais par surprise.
  renew:(now=Date.now())=>store.transact(tx=>{const old=entries(tx).filter(e=>e.state==='approved'&&now-e.approvedAt>settings.approvalHours*HOUR);for(const e of old)tx.put(unapproved(e));return old.length;}),
  // L’accord porte sur un prix et un texte précis. Les favoris et les lots exigent celui de Kevin.
  approve:(key,{price=null,text,by,message=null},now=Date.now())=>change(key,['prepared'],(tx,e)=>{
   if(by!=='kevin'&&by!=='auto')return no('Origine de l’accord inconnue.');
   if(by==='auto'&&NEEDS_KEVIN.has(e.kind))return no('Cette offre attend la validation de Kevin.');
   if(now-e.createdAt>settings.prepareHours*HOUR){tx.put({...e,state:'expired',finishedAt:now});return no('Proposition expirée.');}
   if(price!==e.price||text!==e.text)return no('Le prix ou le texte a changé : nouvel accord nécessaire.');
   const {note,...rest}=e;tx.put({...rest,state:'approved',approvedAt:now,approvedBy:by,message});return {ok:true};
  }),
  // Même contrôle que `claim`, sans rien réserver : évite d’ouvrir Vinted pour rien.
  ready:(key,now=Date.now())=>change(key,['approved'],(tx,e)=>{const reason=obstacle(tx,e,now);return reason?no(reason):{ok:true};}),
  // À appeler juste avant le clic. Un seul appel réussit pour un envoi donné.
  claim:(key,now=Date.now())=>change(key,['approved'],(tx,e)=>{
   const reason=obstacle(tx,e,now);if(reason){if(reason==='Accord expiré.')tx.put(unapproved(e));return no(reason);}
   const entry={...e,state:'sending',claimedAt:now};tx.put(entry);return {ok:true,entry};
  }),
  // `failed` seulement si le clic n’a pas eu lieu ; dans le doute, `uncertain`. Aucun des deux n’est renvoyé.
  finish:(key,state,note='',now=Date.now())=>change(key,['sending'],(tx,e)=>{if(!['sent','uncertain','failed'].includes(state))return no('Résultat inconnu.');tx.put({...e,state,note,finishedAt:now});return {ok:true};}),
  annotate:(key,note)=>change(key,['sent'],(tx,e)=>{tx.put({...e,note});return {ok:true};}),
  // Kevin a regardé la conversation et tranche un envoi incertain.
  settle:(key,wasSent,now=Date.now())=>change(key,['uncertain'],(tx,e)=>{tx.put({...e,state:wasSent?'sent':'failed',note:'Vérifié par Kevin.',finishedAt:now});return {ok:true};}),
  cancel:(key,now=Date.now())=>change(key,['prepared','approved'],(tx,e)=>{tx.put({...e,state:'cancelled',finishedAt:now});return {ok:true};}),
  // Au démarrage : un envoi interrompu est peut-être parti, il ne repart jamais seul.
  recover:(now=Date.now())=>store.transact(tx=>{const cut=entries(tx).filter(e=>e.state==='sending');for(const e of cut)tx.put({...e,state:'uncertain',note:'Interrompu pendant l’envoi.',finishedAt:now});return cut.length;}),
  stop:(reason,now=Date.now())=>store.transact(tx=>{tx.put({key:STOP,reason:reason||'arrêt demandé.',at:now});return {ok:true};}),
  resume:()=>store.transact(tx=>{tx.remove(STOP);return {ok:true};}),
  stopped:()=>store.transact(tx=>tx.get(STOP)||null),
  // Heure à partir de laquelle la prochaine offre peut partir ; 0 si rien n’est parti.
  nextAt:()=>store.transact(tx=>nextAfter(entries(tx),settings)),
  list:()=>store.transact(entries),
  // Après 90 jours, seuls la clé et l’état restent, pour ne jamais recontacter deux fois.
  purge:(now=Date.now())=>store.transact(tx=>{const old=entries(tx).filter(e=>now-e.createdAt>settings.keepDays*DAY&&!e.purged&&e.state!=='sending');for(const {key,kind,state,createdAt} of old)tx.put({key,kind,state:['prepared','approved'].includes(state)?'expired':state,createdAt,purged:true});return old.length;})
 };
}

// Base séparée des fiches (« lucie-republication ») et de l’historique existants.
export function openSendStore(name='lucie-messagerie'){
 let opened;
 const open=()=>opened??=new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore('envois',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>{opened=null;reject(r.error);};});
 return {async transact(fn){
  const db=await open();return new Promise((resolve,reject)=>{
   const tx=db.transaction('envois','readwrite',{durability:'strict'}),table=tx.objectStore('envois'),request=table.getAll();let value,failure;
   request.onsuccess=()=>{const map=new Map(request.result.map(e=>[e.key,e]));try{value=fn({get:key=>map.get(key),all:()=>[...map.values()],put:e=>{map.set(e.key,e);table.put(e);},remove:key=>{map.delete(key);table.delete(key);}});}catch(e){failure=e;tx.abort();}};
   tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(failure||tx.error||Error('Journal des envois interrompu.'));
  });
 }};
}
