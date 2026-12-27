// Accès au relais Firebase, commun à l’appli iPhone et à l’extension : les deux copies doivent rester identiques.
// Interface web documentée de Realtime Database ; aucune bibliothèque, aucun mot de passe gardé.
const ID=/^[A-Za-z0-9_-]{16,64}$/;
export const validID=value=>typeof value==='string'&&ID.test(value);
export const newID=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');

export function relayConfig({apiKey,databaseURL}={}){
 let u;try{u=new URL(databaseURL);}catch{throw Error('Adresse du relais incorrecte.');}
 if(u.protocol!=='https:'||u.username||u.password||u.port||!/^[a-z0-9-]+(\.[a-z0-9-]+\.firebasedatabase\.app|\.firebaseio\.com)$/.test(u.hostname))throw Error('Adresse du relais incorrecte.');
 if(!/^[A-Za-z0-9_-]{20,80}$/.test(apiKey||''))throw Error('Clé publique du relais incorrecte.');
 return {apiKey,origin:u.origin};
}
// Le code de liaison évite de recopier l’adresse et la clé sur l’iPhone. Il ne contient aucun mot de passe.
export const pairingCode=config=>{const {apiKey,origin}=relayConfig(config);return 'LUCIE1.'+btoa(JSON.stringify([origin,apiKey]));};
export function readPairing(text){
 let parts;try{parts=JSON.parse(atob(String(text).trim().match(/^LUCIE1\.([A-Za-z0-9+/=]+)$/)[1]));}catch{throw Error('Code de liaison incorrect.');}
 const {apiKey,origin}=relayConfig({databaseURL:parts?.[0],apiKey:parts?.[1]});return {databaseURL:origin,apiKey};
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
  if(!/^(offres|ordres|resultats|etat|articles|suivi|lecture)(\/[A-Za-z0-9_-]{1,64})?$/.test(path))throw Error('Chemin du relais refusé.');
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
  // Écoute en direct documentée par Firebase (EventSource). `change` reçoit le chemin et la valeur, `state` dit si l’écoute marche.
  // Elle ne remplace rien : si elle coupe, l’appelant continue ses lectures régulières pendant que l’écoute réessaie.
  listen(path,{change,state=()=>{}},Source=globalThis.EventSource,later=setTimeout,forget=clearTimeout){
   if(!['','ordres'].includes(path))throw Error('Chemin du relais refusé.');
   let source=null,timer=null,over=false,tries=0;
   const close=()=>{source?.close();source=null;};
   const again=now=>{close();if(over)return;state(false);forget(timer);timer=later(open,now?0:Math.min(6e4,5000*2**tries++));};
   async function open(){
    if(over||!Source)return;
    try{
     const s=await session();if(over)return;
     const mine=source=new Source(`${origin}/lucie${path?'/'+path:''}.json?auth=${encodeURIComponent(s.id)}`),on=(name,run)=>mine.addEventListener(name,e=>{if(mine===source)run(e);});
     const read=e=>{let d;try{d=JSON.parse(e.data);}catch{return;}if(typeof d?.path==='string'){tries=0;state(true);change(d.path,d.data);}};
     on('put',read);on('patch',read);
     // Jeton d’une heure terminé : on en prend un nouveau. Refus des règles : on attend avant de réessayer.
     on('auth_revoked',()=>{live=null;again(tries++===0);});on('cancel',()=>{tries=Math.max(tries,4);again();});on('error',()=>again());
    }catch{again();}
   }
   open();return ()=>{over=true;forget(timer);close();};
  },
  read:path=>request(path),write:(path,value)=>request(path,'PUT',value),remove:path=>request(path,'DELETE')
 };
}
