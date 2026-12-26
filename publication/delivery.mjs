// Envoi d’une offre déjà validée. Tout est vérifié avant l’unique clic ; après lui, aucun doute n’est jugé favorablement.
import {amount,readConversation} from './inbox.mjs';
import {articleGate,floorPrice} from './negotiation.mjs';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export const offerURL=({buyer,item})=>'https://www.vinted.fr/inbox/want_it?'+new URLSearchParams({receiver_id:buyer,item_id:item});

// Le suivi a pu changer depuis la validation.
export function checkArticle(entry,row,{sheetAt,now=Date.now()}){
 const gate=articleGate(row,{sheetAt,now});if(gate.state!=='ok')return gate.reason;
 // Le minimum se calcule sur le prix lu sur Vinted ; `checkConversation` vérifie qu’il y est toujours affiché.
 const minimum=floorPrice({...row,price:entry.shown});if(!minimum.ok)return minimum.reason;
 return entry.price<minimum.floor?'L’offre est passée sous ton minimum.':'';
}
// Une offre à un favori ouvre la discussion : au moindre échange déjà présent, Kevin reprend la main.
export function checkConversation(entry,raw){
 const c=readConversation(raw);
 if(c.buyer!==entry.buyer)return 'Vinted a ouvert la conversation d’une autre personne.';
 if(c.item!==entry.item)return 'Vinted a ouvert la conversation d’une autre annonce.';
 if(raw.events.length)return 'Une discussion existe déjà avec cette personne : à voir toi-même.';
 const price=amount(raw.price);
 return price===entry.shown?'':`Le prix affiché sur Vinted (${raw.price||'illisible'}) n’est pas celui de cette offre. Relance « Lire mes favoris » : elle sera recalculée.`;
}
const delivered=(entry,raw)=>raw.events.some(e=>e.type==='offer'&&e.from==='kevin'&&amount(e.price)===entry.price);

async function until(read,{tries,pause}){
 let error;for(let i=0;i<tries;i++){await pause(1000);try{const value=await read();if(value)return value;}catch(e){error=e;}}
 throw error||Error('Vinted n’a pas répondu à temps.');
}
// `page` : {read(), offer(action,value)} sur l’onglet ouvert. Une erreur levée ici signifie toujours : rien n’est parti.
export async function deliver({entry,message='',log,page,pause=wait,now=()=>Date.now()}){
 let last='';
 // Deux lectures identiques de suite : l’historique a fini de s’afficher.
 const raw=await until(async()=>{const r=await page.read(),text=JSON.stringify(r),same=text===last;last=text;return same&&r;},{tries:20,pause});
 const problem=checkConversation(entry,raw);if(problem)throw Error(problem);
 await page.offer('open');
 await until(()=>page.offer('fill',entry.price),{tries:8,pause});
 await until(()=>page.offer('filled',entry.price),{tries:5,pause});
 const again=checkConversation(entry,await page.read());if(again)throw Error(again);
 const claim=await log.claim(entry.key,now());if(!claim.ok)throw Error(claim.reason);
 const finish=async(state,note)=>{await log.finish(entry.key,state,note,now());return {state,note};};
 let clicked;
 try{clicked=await page.offer('submit',{price:entry.price,path:'/inbox/'+raw.id});}
 catch(e){return finish(e.before?'failed':'uncertain',e.message);}
 if(!clicked)return finish('uncertain','Réponse de la page perdue pendant l’envoi.');
 try{await until(async()=>delivered(entry,await page.read()),{tries:20,pause});}
 catch{return finish('uncertain','L’offre n’est pas apparue dans la conversation.');}
 const done=await finish('sent','');if(!message)return done;
 // L’offre est partie et notée : un problème de message ne change plus son état, et rien n’est renvoyé.
 const note=await deliverMessage({text:message,path:'/inbox/'+raw.id,log,page,pause});
 if(note)await log.annotate(entry.key,note);return {...done,note};
}
const spoken=(raw,text)=>raw.events.some(e=>e.type==='message'&&e.text.replace(/\s+/g,' ').trim()===text);
async function deliverMessage({text,path,log,page,pause}){
 try{
  if(await log.stopped())return 'message non envoyé : messagerie arrêtée.';
  await until(()=>page.offer('write',text),{tries:5,pause});await pause(1000);
 }catch(e){return 'message non envoyé : '+e.message;}
 try{await page.offer('say',{text,path});}catch(e){return e.before?'message non envoyé : '+e.message:'message à vérifier sur Vinted.';}
 try{await until(async()=>spoken(await page.read(),text),{tries:15,pause});return '';}catch{return 'message à vérifier sur Vinted.';}
}

// Onglet Vinted piloté depuis le panneau. `before` marque une erreur survenue dans la page, donc avant le clic.
export function vintedPage(api,tabId){
 const call=async(files,func,args)=>{
  await api.scripting.executeScript({target:{tabId},files});
  const [r]=await api.scripting.executeScript({target:{tabId},func,args});
  if(!r?.result)throw Error('Page Vinted sans réponse.');
  if(!r.result.ok)throw Object.assign(Error(r.result.error),{before:true});
  return r.result.data;
 };
 return {
  read:()=>call(['inbox-dom.js'],()=>{try{return {ok:true,data:globalThis.LucieInbox.conversation()};}catch(e){return {ok:false,error:e.message};}},[]),
  offer:(action,value=null)=>call(['offer-dom.js'],(name,data)=>{try{return {ok:true,data:globalThis.LucieOffer[name](data)};}catch(e){return {ok:false,error:e.message};}},[action,value])
 };
}
