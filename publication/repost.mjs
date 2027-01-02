// Republier : copier l’ancienne annonce, enregistrer un brouillon sur Vinted, le relire, puis seulement supprimer l’ancienne.
// Au moindre doute, l’ancienne annonce reste. Lucie ne publie jamais.
import {sizeFit} from './online.mjs';
import {priceNumber} from './core.mjs';
import {vary} from './variant.mjs';
export const REPOST={perDay:20,gapMinutes:2,keepDays:14};
const STATES=['Neuf avec étiquette','Neuf sans étiquette','Très bon état','Bon état','Satisfaisant'],CORE=new Set(['Titre','Description','Prix','Photos']);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const plain=s=>String(s??'').normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
// « 9,00 € », « 9,00 » ou « 9.00 » ; null si ce n’est pas un prix.
const amount=value=>{try{return Number(priceNumber(value));}catch{return null;}};
const after=(a,b)=>BigInt(a)>BigInt(b);

// ---- Demandes : une par article, gardées dans l’extension et montrées à l’iPhone ----
// États : attente → encours → pret (ancienne supprimée) | garde (ancienne encore en ligne) | echec ; puis publie.
export const repostRef=number=>'brouillon-'+String(number).padStart(12,'0');
// Les règles Firebase n’acceptent qu’un état, un texte et une heure : le brouillon et le prix choisi sont en tête du texte.
export const publicRepost=r=>({state:r.state,at:r.at,reason:[r.draft||'',r.asked||'',r.text||''].join('|').slice(0,200)});
export function askedRepost(list,{number,price=null},now=Date.now()){
 const known=list[number],day=new Date(now).toDateString();
 if(['attente','encours'].includes(known?.state))return {ok:false,reason:`La republication du ${number} est déjà demandée.`};
 if(Object.values(list).filter(r=>r.startedAt&&new Date(r.startedAt).toDateString()===day||r.state==='attente').length>=REPOST.perDay)return {ok:false,reason:`Limite de ${REPOST.perDay} republications par jour atteinte.`};
 list[number]={number,state:'attente',at:now,...(price?{asked:price}:{}),...(known?.draft||known?.previous?{previous:known.draft||known.previous}:{}),...(known?.startedAt?{startedAt:known.startedAt}:{})};return {ok:true};
}
export function nextRepost(list,now=Date.now()){
 const last=Math.max(0,...Object.values(list).map(r=>r.endedAt||0));if(now<last+REPOST.gapMinutes*6e4)return null;
 return Object.values(list).filter(r=>r.state==='attente').sort((a,b)=>a.at-b.at)[0]||null;
}
// Chrome fermé en plein travail : rien ne recommence seul.
export function recoverReposts(list,now=Date.now()){
 for(const r of Object.values(list)){
  if(r.state==='encours')Object.assign(r,{state:'echec',at:now,endedAt:now,text:'Interrompu. Regarde tes brouillons et ton ancienne annonce sur Vinted avant de recommencer.'});
  else if(r.state!=='attente'&&now-r.at>REPOST.keepDays*864e5)delete list[r.number];
 }
 return list;
}

// ---- Contenu du brouillon ----
// Texte et photos de la fiche, champs de l’ancienne annonce : ses libellés sont ceux de Vinted. Sans fiche, tout vient de l’ancienne annonce.
export function compose({old=null,fiche=null,price=null}){
 const notes=[];if(!old&&!fiche)throw Error('Ni fiche dans Drive, ni ancienne annonce à copier.');
 const from=fiche||old,details=old?{...old.details,category:old.path.at(-1),categoryPath:old.path.join(' > ')}:{...fiche.details};
 if(old&&fiche){
  const state=STATES.find(s=>plain(s)===plain(fiche.details?.condition));if(state)details.condition=state;
  if(fiche.details?.size&&details.size&&sizeFit({title:'',size:details.size},{size:fiche.details.size})<0)notes.push(`Taille : ${details.size} reprise, ta fiche dit ${fiche.details.size}.`);
 }
 if(!fiche)notes.push('Texte et photos copiés de l’ancienne annonce.');
 const value=price??amount(old?.price)??fiche?.price;if(!value)throw Error('Prix introuvable : écris-le en demandant la republication.');
 const said=vary({title:from.title,description:from.description,details});
 return {data:{title:said.title,description:said.description,price:priceNumber(value),photos:fiche?fiche.photos:[],details,overwrite:false},notes};
}
export function checkDraft(data,read){
 const wrong=[];if(plain(read.title)!==plain(data.title))wrong.push('titre');if(plain(read.description)!==plain(data.description))wrong.push('description');
 if(amount(read.price)!==Number(data.price))wrong.push('prix');if(read.photoURLs.length!==data.photos.length)wrong.push(`photos (${read.photoURLs.length} sur ${data.photos.length})`);return wrong;
}

// ---- Déroulement ----
// `web` : open(url), close(onglet), call(onglet, bibliothèque, fonction, valeur). `photo` télécharge une photo de l’ancienne annonce.
export async function republish({item=null,member,fiche=null,price=null,previous=null,web,photo,say=()=>{},pause=wait}){
 const LIB='LucieRepublish',FORM='LucieRepost';
 const until=async(read,{tries=25,ms=1000}={})=>{let error;for(let i=0;i<tries;i++){await pause(ms);try{const v=await read();if(v)return v;}catch(e){error=e;}}throw error||Error('Vinted n’a pas répondu à temps.');};
 const visit=async(url,work)=>{const tab=await web.open('https://www.vinted.fr'+url);try{return await work(tab);}finally{await web.close(tab);}};
 const readForm=id=>visit(`/items/${id}/edit`,tab=>until(async()=>{const r=await web.call(tab,FORM,'capture');return r.title.trim()&&r.photoURLs.length&&r;}));
 // Deux lectures identiques de suite : la liste a fini de s’afficher.
 const readDrafts=()=>visit('/member/'+member,async tab=>{let last='';await until(()=>web.call(tab,LIB,'showDrafts'));await pause(1500);return until(async()=>{const r=await web.call(tab,LIB,'drafts'),now=JSON.stringify(r),same=now===last;last=now;return same&&r.loaded&&r.items.length>=Math.min(r.total,20)&&r.items;});});
 let old=null;
 if(item){
  say('Lecture de l’ancienne annonce…');const shown=await visit('/items/'+item,tab=>until(()=>web.call(tab,LIB,'listing',item))),form=await readForm(item);
  old={...shown,...form,path:shown.path};
 }
 const {data,notes}=compose({old,fiche,price});
 if(!data.photos.length)for(const [i,url] of old.photoURLs.entries())data.photos.push(await photo(url,i));
 const before=await readDrafts();if(previous&&before.some(d=>d.item===previous))throw Error('Un brouillon de cet article attend déjà sur Vinted : publie-le ou efface-le.');
 const newest=before.reduce((max,d)=>after(d.item,max)?d.item:max,'0');
 say('Remplissage du brouillon…');
 const checks=await visit('/items/new',async tab=>{
  await until(()=>web.call(tab,FORM,'ready'));const result=await web.call(tab,FORM,'fill',data),bad=result.checks.filter(c=>!c.ok&&CORE.has(c.label));
  if(bad.length)throw Error('Brouillon non enregistré, à vérifier : '+bad.map(c=>c.label.toLowerCase()+' ('+c.message+')').join(', ')+'.');
  await until(()=>web.call(tab,LIB,'uploaded',data.photos.length),{tries:20}).catch(()=>{});await pause(1500);
  await web.call(tab,LIB,'saveDraft',data.title);
  // Vinted quitte le formulaire quand le brouillon est enregistré ; la liste des brouillons tranche ensuite.
  await until(async()=>!/^\/items\/new/.test(await web.call(tab,LIB,'where')),{tries:45}).catch(()=>{});
  return result.checks;
 });
 const unsure=reason=>Error(reason+' Regarde tes brouillons Vinted. L’ancienne annonce n’a pas été touchée.');
 say('Vérification du brouillon…');let draft=null;
 for(let i=0;i<3&&!draft;i++){
  if(i)await pause(4000);const fresh=(await readDrafts().catch(()=>[])).filter(d=>after(d.item,newest)),same=fresh.filter(d=>plain(d.title)===plain(data.title)),found=same.length?same:fresh;
  if(found.length>1)throw unsure('Plusieurs nouveaux brouillons se ressemblent.');draft=found[0]?.item||null;
 }
 if(!draft)throw unsure('Le brouillon n’apparaît pas sur Vinted.');
 const todo=checks.filter(c=>!c.ok&&!CORE.has(c.label)).map(c=>c.label.toLowerCase());if(todo.length)notes.unshift('À compléter : '+todo.join(', ')+'.');
 const done=(deleted,note)=>({draft,title:data.title,price:Number(data.price),deleted,text:[note,...notes].filter(Boolean).join(' ')});
 if(!old)return done(true,'');
 const keep=why=>done(false,`Ancienne annonce encore en ligne : ${why}. Supprime-la toi-même avant de publier.`);
 let wrong;try{wrong=checkDraft(data,await readForm(draft));}catch{return keep('le brouillon n’a pas pu être relu');}
 if(wrong.length)return keep('brouillon à vérifier, '+wrong.join(', '));
 say('Suppression de l’ancienne annonce…');let clicked=false;
 try{
  await visit('/items/'+item,async tab=>{
   // Réservée entre-temps, ou autre page : `listing` refuse et rien n’est supprimé.
   await until(()=>web.call(tab,LIB,'listing',item));await web.call(tab,LIB,'askDelete',item);await until(()=>web.call(tab,LIB,'deleteReady'),{tries:10,ms:500});
   clicked=true;await web.call(tab,LIB,'confirmDelete',item).catch(e=>{if(e.before){clicked=false;throw e;}});
   // Vinted ramène à la page du vendeur seulement quand la suppression est faite.
   await until(async()=>/^\/member\//.test(await web.call(tab,LIB,'where')));
  });
 }catch(e){return keep(clicked?'suppression non confirmée par Vinted, à vérifier':e.message.replace(/\.$/,''));}
 return done(true,'');
}

const FILES={LucieRepublish:'repost-dom.js',LucieRepost:'dom.js'};
// Onglets Vinted pilotés depuis le panneau. `before` : erreur levée dans la page, donc avant tout clic.
export const vintedWeb=api=>({
 open:async url=>(await api.tabs.create({url,active:true})).id,
 close:id=>Promise.resolve(api.tabs.remove(id)).catch(()=>{}),
 async call(tabId,lib,name,value=null){
  await api.scripting.executeScript({target:{tabId},files:[FILES[lib]]});
  const [r]=await api.scripting.executeScript({target:{tabId},func:async(lib,name,value)=>{try{return {ok:true,data:await globalThis[lib][name](value)};}catch(e){return {ok:false,error:e.message};}},args:[lib,name,value]});
  if(!r?.result)throw Error('Page Vinted sans réponse.');if(!r.result.ok)throw Object.assign(Error(r.result.error),{before:true});return r.result.data;
 }
});
