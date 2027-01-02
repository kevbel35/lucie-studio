// Relais entre l’appli iPhone et l’extension (Firebase Realtime Database, par son interface web documentée).
// Il transporte l’article, le prix, l’état et le pseudo public de l’acheteur. Jamais son identifiant ni ses messages.
import {normalizeNumber} from './stock.mjs';
import {messageType} from './offer-messages.mjs';
import {validID} from './relay-client.mjs';
export {validID,newID,relayConfig,pairingCode,readPairing,createRelay} from './relay-client.mjs';
export const ORDER_LIFE=2*36e5,READ_LIFE=15*6e4,DRAFT_LIFE=12*36e5;
const CLOCK=5*6e4,ACTIONS=new Set(['envoyer','ignorer','brouillon','arreter','lire','relier','partir']);
const refused=reason=>({ok:false,reason});

const cut=(value,max)=>String(value??'').trim().slice(0,max);
// Ce que l’iPhone voit d’une offre. Champs choisis un par un ; `ref` est un identifiant au hasard.
// `details` : pseudo, titre de l’annonce et date du favori, acceptés seulement par les règles Firebase récentes.
export function publicOffer(entry,article,details=false){
 if(!validID(entry.ref))throw Error('Identifiant d’offre manquant.');
 return {number:String(entry.number),name:String(article.name||'').slice(0,120),shown:article.price,price:entry.price,profit:entry.profit??null,state:entry.state,createdAt:entry.createdAt,...(details?{...(cut(entry.who,50)?{who:cut(entry.who,50)}:{}),...(cut(entry.title,200)?{title:cut(entry.title,200)}:{}),...(Number.isFinite(entry.favAt)?{favAt:entry.favAt}:{}),...(cut(entry.note,200)?{note:cut(entry.note,200)}:{})}:{})};
}
// Une annonce à relier est désignée par son numéro Vinted, public et propre à Kevin. Jamais celui de l’acheteur.
export const linkRef=item=>'annonce-'+String(item).padStart(12,'0');
// Annonce que Kevin a confirmée publiée : un numéro et une heure, rangés avec les résultats pour garder les mêmes règles Firebase.
export const PUBLISHED_LIFE=14*864e5,publishedRef=number=>'publication-'+String(number).padStart(12,'0');
const linkItem=ref=>String(ref??'').match(/^annonce-0*(\d{1,20})$/)?.[1]||null;
// Articles proposés sur l’iPhone pour relier une annonce.
export const publicArticles=rows=>Object.fromEntries(rows.map(r=>[String(r.number),{name:cut(r.name,120)||'Article',...(r.price>0?{price:r.price}:{})}]));
// Résultat d’une lecture des favoris, pour l’iPhone : des nombres, et les favoris sans offre avec leur raison.
export function publicReading({order,at,error,ready=0,unlinked=0,waiting=0,old=0,unreadable=0,others=[]},links=true){
 const base={at,...(validID(order)?{order}:{})};if(error)return {...base,state:'echec',reason:cut(error,200)};
 return {...base,state:'ok',ready,unlinked,waiting,old,unreadable,...(others.length?{others:others.slice(0,40).map(o=>({title:cut(o.title,200)||'Annonce sans titre',who:cut(o.who,50),why:cut(o.why,200),...(links&&o.item?{ref:linkRef(o.item),...(o.best?.length?{best:o.best.slice(0,5).join(',')}:{})}:{})}))}:{})};
}
// Un ordre désigne une offre déjà prête ou un article. Il ne fixe jamais un prix, un texte ou un destinataire.
export function readOrder(id,value,offers,now=Date.now()){
 if(!validID(id)||!value||typeof value!=='object'||!ACTIONS.has(value.action))return refused('Ordre non reconnu.');
 const age=now-value.createdAt;if(!Number.isFinite(age)||age<-CLOCK)return refused('Date de l’ordre incorrecte.');
 const {action}=value;
 // Arrêter reste possible même en retard.
 if(action==='arreter')return {ok:true,order:{id,action}};
 // Une vieille demande ne doit pas ouvrir Vinted par surprise au retour du PC.
 if(action==='lire')return age>READ_LIFE?refused('Demande trop ancienne : relance la lecture.'):{ok:true,order:{id,action}};
 // Un brouillon ne part chez personne : demandé PC éteint, il attend son retour. Le prix est celui du brouillon, que Kevin relit avant de publier.
 if(action==='brouillon'){
  if(age>DRAFT_LIFE)return refused('Demande trop ancienne : touche Republier à nouveau.');
  const number=normalizeNumber(value.number),{price}=value;if(!number)return refused('Numéro d’article incorrect.');
  if(price!==undefined&&!(typeof price==='number'&&price>=1&&price<=1e4&&Math.abs(price*100-Math.round(price*100))<1e-6))return refused('Prix incorrect.');
  return {ok:true,order:{id,action,number,...(price===undefined?{}:{price})}};
 }
 if(age>ORDER_LIFE)return refused('Ordre expiré.');
 if(action==='relier'){const item=linkItem(value.offer),number=normalizeNumber(value.number);return item&&number?{ok:true,order:{id,action,item,number}}:refused('Annonce ou article non reconnu.');}
 const offer=validID(value.offer)?offers.find(o=>o.ref===value.offer):null;
 if(!offer)return refused('Offre introuvable.');if(offer.state!=='prepared'&&!(['partir','ignorer'].includes(action)&&offer.state==='approved'))return refused('Offre déjà traitée.');
 // « partir » : Kevin valide et demande l’envoi du même geste. Trop tard, l’offre ne doit pas partir par surprise.
 if(action==='partir'&&age>READ_LIFE)return refused('Demande trop ancienne : touche Envoyer à nouveau.');
 if(action!=='ignorer'&&value.price!==offer.price)return refused('Le prix a changé : nouvel accord nécessaire.');
 // L’iPhone choisit un type et un jour de dépôt, jamais un texte. Sans choix, le réglage du PC s’applique.
 let message;
 if(action!=='ignorer'&&value.message!==undefined){if(!messageType(value.message)||value.day!==undefined&&!/^\d{4}-\d{2}-\d{2}$/.test(value.day))return refused('Type de message non reconnu.');message={type:value.message,day:value.day??null};}
 return {ok:true,order:{id,action,key:offer.key,...(action==='partir'?{approved:offer.state==='approved'}:{}),price:offer.price,text:offer.text,...(message?{message}:{})}};
}
