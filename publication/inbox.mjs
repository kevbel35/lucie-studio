// Interprète ce que inbox-dom.js a lu sur Vinted. Aucun accès à la page : dans le doute, le résultat est « manual ».
const id=value=>/^\d+$/.test(value||'')?value:null;
const path=href=>{try{const u=new URL(href,'https://www.vinted.fr');return u.origin==='https://www.vinted.fr'?u:null;}catch{return null;}};

// « 1 234,50 € » → 1234.5. Tout autre format est refusé.
export function amount(value){
 const s=String(value??'').replace(/[\s\u00a0\u202f]/g,'');
 return /^\d{1,6}(,\d{1,2})?€$/.test(s)?Number(s.slice(0,-1).replace(',','.')):null;
}
// « 22/12/2026 07:16:03 », heure du PC.
export function when(value){
 const m=String(value??'').match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})$/);if(!m)return null;
 const [,day,month,year,...clock]=m.map(Number),d=new Date(year,month-1,day,...clock);
 return d.getMonth()===month-1&&d.getDate()===day?d.getTime():null;
}
// Vinted écrit « 1 nouveaux messages », ou seulement « Messages » quand tout est lu.
export function unreadCount({label}){
 const n=label.match(/^\d+/)?.[0];return n?Number(n):label.trim()==='Messages'?0:null;
}

// Favoris reçus, un par acheteur et par annonce (le plus récent). `unreadable` compte ceux que Kevin doit regarder.
export function favourites(notifications){
 const found=new Map();let unreadable=0;
 for(const n of notifications){
  const url=path(n.href),wanted=url?.pathname==='/inbox/want_it';
  if(!wanted&&!/ à (ses|leurs) favoris\.?$/.test(n.text))continue;
  const buyer=id(url?.searchParams.get('receiver_id')),item=id(url?.searchParams.get('item_id')),at=when(n.time);
  if(!wanted||!buyer||!item||at===null){unreadable++;continue;}
  const key=buyer+'|'+item,title=n.text.match(/ a ajouté ton article (.+) à ses favoris\.?$/)?.[1]||'',who=n.text.match(/^(\S{1,50}) a ajouté ton article /)?.[1]||'';
  if(!found.has(key)||found.get(key).at<at)found.set(key,{buyer,who,item,title,at});
 }
 return {items:[...found.values()].sort((a,b)=>b.at-a.at),unreadable};
}

const STATUS=[[/^refusée$/i,'refused'],[/^annulée$/i,'cancelled'],[/^(offre )?acceptée$/i,'accepted'],[/^$/,'pending']];
const offerState=text=>STATUS.find(([re])=>re.test(text))?.[1]||null;

// État d’une conversation :
//  offer / message : l’acheteur attend une réponse ; waiting : rien à faire ; closed : vente en cours ou terminée ; manual : Kevin regarde.
export function readConversation(raw){
 const buyer=id(raw.buyerHref.match(/^\/member\/(\d+)/)?.[1]),item=id(path(raw.itemHref)?.pathname.match(/^\/items\/(\d+)/)?.[1]);
 const base={conversation:raw.id,buyer,item},manual=reason=>({...base,state:'manual',reason});
 if(!buyer)return manual('Acheteur non reconnu.');
 if(!item)return manual('Annonce non reconnue, ou lot de plusieurs articles.');
 if(raw.events.some(e=>e.type==='status'))return {...base,state:'closed'};
 const events=[],rank=new Map();
 for(const e of raw.events){
  const at=when(e.time);if(at===null)return manual('Date d’un message illisible.');
  // Plusieurs messages peuvent partager une date : leur rang les distingue, et ne change pas si la page charge l’historique.
  const n=(rank.get(e.time)||0)+1;rank.set(e.time,n);const key=e.time+'#'+n;
  if(e.type==='message'){if(!e.from)return manual('Auteur d’un message non reconnu.');events.push({...e,at,key});continue;}
  const price=amount(e.price),listed=amount(e.listed),state=offerState(e.status.replace(/^-\s*/,''));
  if(!price||!listed)return manual('Montant d’une offre illisible.');
  if(!state)return manual(`État d’offre inconnu : « ${e.status} ».`);
  // Une offre reçue attend une réponse si elle n’a pas d’état et porte le bouton « Accepter » : l’un sans l’autre est anormal.
  if(e.from==='buyer'&&(state==='pending')!==(e.open===true))return manual('Offre reçue sans état clair.');
  events.push({type:'offer',from:e.from,price,listed,state,at,key});
 }
 const offers=events.filter(e=>e.type==='offer'),last=events.at(-1);
 if(offers.some(o=>o.state==='accepted'))return {...base,state:'closed'};
 // Après une offre de Kevin, le prix en tête est celui de l’offre : le prix affiché est le prix barré.
 const price=offers.at(-1)?.listed??amount(raw.price);if(!price)return manual('Prix de l’annonce illisible.');
 const result={...base,price,proposed:offers.filter(o=>o.from==='kevin').map(o=>o.price)};
 if(!last)return {...result,state:'waiting'};
 const pending=offers.filter(o=>o.from==='buyer'&&o.state==='pending');
 if(pending.length>1)return manual('Plusieurs offres en attente.');
 if(last.type==='offer')return last===pending[0]?{...result,state:'offer',offer:last.price,message:last.key,at:last.at}:{...result,state:'waiting'};
 // Une offre suivie d’un message peut changer de sens : Kevin répond.
 if(pending.length)return manual('Offre en attente suivie d’un message.');
 return last.from==='buyer'?{...result,state:'message',text:last.text,message:last.key,at:last.at}:{...result,state:'waiting'};
}
