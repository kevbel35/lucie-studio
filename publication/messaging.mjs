// Offres aux favoris : préparation et validation. L’envoi est dans delivery.mjs.
import {articleGate,favouriteOffer} from './negotiation.mjs';
import {euros} from './today.mjs';
import {lapsed} from './send-log.mjs';
import {messageText} from './offer-messages.mjs';
import {publicOffer,readOrder,validID,newID} from './relay.mjs';
export const PREPARE_DEFAULTS={waitMinutes:30,maxDays:3};
const MINUTE=6e4,DAY=864e5,SHOWN=DAY;
const words=text=>new Set(String(text??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().match(/[a-z0-9]{2,}/g)||[]);

// Articles du suivi encore vendables, les plus ressemblants d’abord. C’est une aide au choix : Kevin confirme toujours.
export function suggestNumbers(title,rows){
 const wanted=words(title);
 return rows.filter(r=>!r.sold&&!r.reason).map(r=>({number:r.number,name:r.name,price:r.price,score:[...words(r.name)].filter(w=>wanted.has(w)).length+(r.vinted?.5:0)})).sort((a,b)=>b.score-a.score||Number(a.number)-Number(b.number));
}
export const offerText=price=>`Offre Vinted à ${euros(price)}.`;
// Sans choix enregistré, l’offre part seule.
export const DEFAULT_MESSAGE={type:'aucun',day:null};
export const expired=lapsed;

// `links` : numéro d’annonce Vinted → numéro d’article, confirmé par Kevin.
export async function prepareFavourites({favourites,links,rows,sheetAt,log,now=Date.now()},settings=PREPARE_DEFAULTS){
 const result={prepared:0,waiting:0,unlinked:[],skipped:[],old:0,others:[]},byNumber=new Map(rows.map(r=>[r.number,r])),known=await log.list(),toLink=[];
 const busy=new Set(known.filter(e=>e.kind==='favori'&&['prepared','approved','sending','uncertain'].includes(e.state)&&!expired(e,now)).map(e=>e.buyer));
 for(const f of favourites){
  const age=now-f.at,other=why=>result.others.push({title:f.title,who:f.who,why});if(age>settings.maxDays*DAY){result.old++;continue;}
  const number=links[f.item];
  if(!number){if(!result.unlinked.some(x=>x.item===f.item)){result.unlinked.push({item:f.item,title:f.title,who:f.who});toLink.push({title:f.title,who:f.who,why:'À relier à un article.',item:f.item,best:suggestNumbers(f.title,rows).filter(r=>r.score>=1).slice(0,5).map(r=>r.number)});}continue;}
  if(known.some(e=>e.kind==='favori'&&e.buyer===f.buyer&&e.number===number&&!expired(e,now)))continue;
  if(age<settings.waitMinutes*MINUTE){result.waiting++;other('Trop récent : offre possible 30 minutes après le favori.');continue;}
  const skip=reason=>{result.skipped.push({number,title:f.title,who:f.who,reason});other(reason);},row=byNumber.get(number),gate=articleGate(row,{sheetAt,now});
  if(gate.state!=='ok'){skip(gate.reason);continue;}
  if(busy.has(f.buyer)){skip('Même acheteur que pour une autre offre : à regrouper en lot, à voir toi-même.');continue;}
  const offer=favouriteOffer(row);if(offer.action!=='propose'){skip(offer.reason);continue;}
  const {ok}=await log.prepare({kind:'favori',buyer:f.buyer,who:f.who,number,item:f.item,title:f.title,favAt:f.at,name:row.name,shown:row.price,price:offer.price,profit:offer.profit,text:offerText(offer.price),ref:newID()},now);
  if(ok){result.prepared++;busy.add(f.buyer);}
 }
 // Les annonces à relier d’abord : l’iPhone n’affiche que les premières.
 result.others.unshift(...toLink);
 return result;
}

async function applyOrder(id,value,entries,log,now,fallback,{askRead,askLink,askSend}){
 // Le PC a pu être coupé entre l’accord et sa réponse : le même ordre ne doit pas paraître refusé.
 const same=entries.find(e=>e.ref===value?.offer);
 if(same&&(value.action==='envoyer'&&same.state==='approved'&&value.price===same.price||value.action==='ignorer'&&same.state==='cancelled'))return {ok:true};
 const read=readOrder(id,value,entries,now);if(!read.ok)return read;
 const {action,key,price,text,message=fallback}=read.order;
 if(action==='arreter')return log.stop('demandé depuis l’iPhone.',now);
 if(action==='lire')return askRead(id,now);
 if(action==='relier')return askLink(read.order);
 if(action==='ignorer')return log.cancel(key,now);
 if(action==='envoyer'||action==='partir'){
  if(await log.stopped())return {ok:false,reason:'La messagerie est arrêtée.'};
  const said=messageText(message,now);if(!said.ok&&!read.order.approved)return said;
  const done=read.order.approved?{ok:true}:await log.approve(key,{price,text,by:'kevin',message},now);
  // L’envoi lui-même reste soumis au journal : heures, limite du jour, une seule fois.
  if(done.ok&&action==='partir')askSend(key,now);return done;
 }
 return {ok:false,reason:'Les brouillons à distance ne sont pas encore disponibles.'};
}
const noRead=async()=>({ok:false,reason:'Lecture à distance indisponible.'}),noLink=async()=>({ok:false,reason:'Liaison à distance indisponible.'});
// Un tour de liaison : lire les ordres de l’iPhone, répondre, puis publier les offres à jour.
// `enrich` complète une offre préparée par une version plus ancienne. `details` à false : règles Firebase pas encore republiées.
export async function syncRelay({relay,log,message=DEFAULT_MESSAGE,now=Date.now(),askRead=noRead,askLink=noLink,askSend=()=>{},enrich=e=>e,details=true}){
 const mine=async()=>(await log.list()).filter(e=>e.kind==='favori'&&validID(e.ref)),results=await relay.read('resultats')||{};
 const orders=Object.entries(await relay.read('ordres')||{}).filter(([id])=>validID(id)).sort(([,a],[,b])=>(b?.action==='arreter')-(a?.action==='arreter')||a?.createdAt-b?.createdAt);
 for(const [id,value] of orders){
  if(!results[id]){const r=await applyOrder(id,value,await mine(),log,now,message,{askRead,askLink,askSend});await relay.write('resultats/'+id,{state:r.ok?'ok':'refuse',...(r.ok?{}:{reason:String(r.reason).slice(0,200)}),at:now});}
  await relay.remove('ordres/'+id);
 }
 for(const [id,r] of Object.entries(results))if(validID(id)&&!(now-r?.at<DAY))await relay.remove('resultats/'+id);
 const offers=(await mine()).filter(e=>now-(e.finishedAt??e.createdAt)<SHOWN);
 const publish=full=>relay.write('offres',Object.fromEntries(offers.map(e=>[e.ref,publicOffer({...enrich(e),state:expired(e,now)?'expired':e.state},{name:e.name,price:e.shown},full)])));
 // D’anciennes règles refusent les détails : les offres partent quand même, sans eux.
 if(details)try{await publish(true);}catch(e){if(!/refusé/.test(e.message))throw e;details=false;}
 if(!details)await publish(false);
 await relay.write('etat',{seenAt:now,state:await log.stopped()?'arrete':'actif'});
 return {orders:orders.length,offers:offers.length,details};
}
