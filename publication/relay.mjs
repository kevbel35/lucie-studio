// Relais entre l’appli iPhone et l’extension (Firebase Realtime Database, par son interface web documentée).
// Il transporte l’article, le prix et l’état. Jamais le nom ni les messages d’un acheteur.
import {normalizeNumber} from './stock.mjs';
export const ORDER_LIFE=2*36e5;
const CLOCK=5*6e4,ID=/^[A-Za-z0-9_-]{16,64}$/,ACTIONS=new Set(['envoyer','ignorer','brouillon','arreter']);
const refused=reason=>({ok:false,reason});
export const validID=value=>typeof value==='string'&&ID.test(value);

export function relayConfig({apiKey,databaseURL}={}){
 let u;try{u=new URL(databaseURL);}catch{throw Error('Adresse du relais incorrecte.');}
 if(u.protocol!=='https:'||u.username||u.password||u.port||!/^[a-z0-9-]+(\.[a-z0-9-]+\.firebasedatabase\.app|\.firebaseio\.com)$/.test(u.hostname))throw Error('Adresse du relais incorrecte.');
 if(!/^[A-Za-z0-9_-]{20,80}$/.test(apiKey||''))throw Error('Clé publique du relais incorrecte.');
 return {apiKey,origin:u.origin};
}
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
 return {ok:true,order:{id,action,key:offer.key,price:offer.price,text:offer.text}};
}

// `memory` garde seulement le jeton de renouvellement, jamais le mot de passe.
export function createRelay(config,memory,fetcher=fetch,now=Date.now){
 const {apiKey,origin}=relayConfig(config);let live=null,pending=null;
 const call=(url,options={})=>fetcher(url,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(20000),...options});
 const accept=async(id,refresh,seconds,uid)=>{const n=Number(seconds);if(!id||!refresh||!uid||!(n>60))throw Error('Réponse du relais incorrecte.');live={id,uid,until:now()+n*1000-6e4};await memory.set(refresh);return live;};
 async function refresh(){
  const saved=await memory.get();if(!saved)throw Error('Relais non connecté.');
  const r=await call('https://securetoken.googleapis.com/v1/token?key='+encodeURIComponent(apiKey),{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',refresh_token:saved}).toString()});
  // Seul un refus net efface la session ; une panne passagère la garde.
  if(!r.ok){if(r.status===400||r.status===403){live=null;await memory.set(null);throw Error('Connexion au relais fermée : reconnecte-toi.');}throw Error('Relais momentanément injoignable.');}
  const d=await r.json();return accept(d.id_token,d.refresh_token,d.expires_in,d.user_id);
 }
 const session=async()=>live&&live.until>now()?live:(pending??=refresh().finally(()=>{pending=null;}));
 async function request(path,method='GET',value){
  if(!/^(offres|ordres|resultats|etat|articles)(\/[A-Za-z0-9_-]{1,64})?$/.test(path))throw Error('Chemin du relais refusé.');
  const s=await session(),r=await call(`${origin}/lucie/${path}.json?auth=${encodeURIComponent(s.id)}`,{method,...(value===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(value)})});
  if(r.status===401||r.status===403){live=null;throw Error('Accès au relais refusé.');}
  if(!r.ok)throw Error('Relais momentanément injoignable.');return r.json();
 }
 return {
  async signIn(email,password){
   const r=await call('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(apiKey),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});
   if(!r.ok)throw Error(r.status===400?'Adresse ou mot de passe refusé.':'Relais momentanément injoignable.');
   const d=await r.json();await accept(d.idToken,d.refreshToken,d.expiresIn,d.localId);
  },
  async signOut(){live=null;await memory.set(null);},
  read:path=>request(path),write:(path,value)=>request(path,'PUT',value),remove:path=>request(path,'DELETE')
 };
}
