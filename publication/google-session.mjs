// Renouvellement de la connexion Google sans fenêtre. Même accès en lecture que drive-online.mjs, aucun secret enregistré.
import {authRequest,oauthRedirect,parseAuthResponse} from './drive-online.mjs';
const EARLY=5*6e4,RETRY=6e4;

// Google répond sans rien afficher si l’accès a déjà été accordé et si Chrome est encore connecté au compte.
export async function renewDrive(api,clientID,{account='',firefox=false}={}){
 const redirect=oauthRedirect(api,firefox),state=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
 const url=new URL(authRequest(clientID,redirect,state));url.searchParams.set('prompt','none');if(account)url.searchParams.set('login_hint',account);
 return parseAuthResponse(await api.identity.launchWebAuthFlow({url:url.href,interactive:false}),redirect,state);
}
// Adresse du compte, pour renouveler le bon quand Chrome en connaît plusieurs.
export async function driveAccount(session,fetcher=fetch){
 const r=await fetcher('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)',{headers:{Authorization:'Bearer '+session.token},credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)});
 if(!r.ok)return '';const mail=(await r.json())?.user?.emailAddress;return typeof mail==='string'?mail:'';
}
// Garde la session ouverte tant que le panneau vit. Une seconde tentative, puis `onLost` : jamais de boucle.
export function keepAlive({renew,onSession,onLost,timers=globalThis,now=Date.now}){
 let timer=null,turn=0;
 const stop=()=>{turn++;timers.clearTimeout(timer);timer=null;};
 const attempt=async(mine,left)=>{
  let session;try{session=await renew();}catch(error){if(mine!==turn)return false;if(left>0){timer=timers.setTimeout(()=>attempt(mine,left-1),RETRY);return false;}onLost(error);return false;}
  if(mine!==turn)return false;watch(session);onSession(session);return true;
 };
 function watch(session){stop();const mine=turn;timer=timers.setTimeout(()=>attempt(mine,1),Math.max(0,session.expiresAt-now()-EARLY));}
 return {watch,stop,restore(){stop();return attempt(turn,0);}};
}
