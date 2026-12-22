// Relais entre l’appli iPhone et l’extension (Firebase Realtime Database, par son interface web documentée).
// Il transporte l’article, le prix et l’état. Jamais le nom ni les messages d’un acheteur.
import {normalizeNumber} from './stock.mjs';
import {messageType} from './offer-messages.mjs';
import {validID} from './relay-client.mjs';
export {validID,newID,relayConfig,pairingCode,readPairing,createRelay} from './relay-client.mjs';
export const ORDER_LIFE=2*36e5;
const CLOCK=5*6e4,ACTIONS=new Set(['envoyer','ignorer','brouillon','arreter']);
const refused=reason=>({ok:false,reason});

// Ce que l’iPhone voit d’une offre. Champs choisis un par un ; `ref` est un identifiant au hasard.
export function publicOffer(entry,article){
 if(!validID(entry.ref))throw Error('Identifiant d’offre manquant.');
 return {number:String(entry.number),name:String(article.name||'').slice(0,120),shown:article.price,price:entry.price,profit:entry.profit??null,state:entry.state,createdAt:entry.createdAt};
}
// Un ordre désigne une offre déjà prête ou un article. Il ne fixe jamais un prix, un texte ou un destinataire.
export function readOrder(id,value,offers,now=Date.now()){
 if(!validID(id)||!value||typeof value!=='object'||!ACTIONS.has(value.action))return refused('Ordre non reconnu.');
 const age=now-value.createdAt;if(!Number.isFinite(age)||age<-CLOCK)return refused('Date de l’ordre incorrecte.');
 const {action}=value;
 // Arrêter reste possible même en retard.
 if(action==='arreter')return {ok:true,order:{id,action}};
 if(age>ORDER_LIFE)return refused('Ordre expiré.');
 if(action==='brouillon'){const number=normalizeNumber(value.number);return number?{ok:true,order:{id,action,number}}:refused('Numéro d’article incorrect.');}
 const offer=validID(value.offer)?offers.find(o=>o.ref===value.offer):null;
 if(!offer)return refused('Offre introuvable.');if(offer.state!=='prepared')return refused('Offre déjà traitée.');
 if(action==='envoyer'&&value.price!==offer.price)return refused('Le prix a changé : nouvel accord nécessaire.');
 // L’iPhone choisit un type et un jour de dépôt, jamais un texte. Sans choix, le réglage du PC s’applique.
 let message;
 if(action==='envoyer'&&value.message!==undefined){if(!messageType(value.message)||value.day!==undefined&&!/^\d{4}-\d{2}-\d{2}$/.test(value.day))return refused('Type de message non reconnu.');message={type:value.message,day:value.day??null};}
 return {ok:true,order:{id,action,key:offer.key,price:offer.price,text:offer.text,...(message?{message}:{})}};
}
