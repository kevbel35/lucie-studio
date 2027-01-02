import {listAvailableStock,readStockRows,normalizeNumber,request} from './stock.mjs';
import {DEFAULTS,GROUPS,readToday,buildTasks,splitTasks,relistCheck,rowLink,serialOf} from './today.mjs';
import {readArchive} from './legacy.mjs';
import {searchArticle} from './drive-search.mjs';
import {oauthRedirect,connectDrive,revokeDrive,importOnlineFolder} from './drive-online.mjs';
import {renewDrive,driveAccount,keepAlive} from './google-session.mjs';
import {mountMessaging} from './messaging-panel.mjs';
import {importArticleFolder} from './drive-import.mjs';
import {readReady,followStates} from './follow.mjs';
import {another,marks} from './variant.mjs';
import * as db from './db.mjs';
import {MAX_PHOTOS,MAX_PHOTO_BYTES,vintedURL,imageURL,driveURL,priceNumber,cleanText,fromCSV,validateRecord} from './core.mjs';
const api=globalThis.browser||chrome, $=id=>document.getElementById(id);
const UI=globalThis.LucieUI;UI.installIcons();
let messaging=null,records=[],current=null,dirty=false,draftTimer=null,history=[],googleSession=null,archiveCache=null;
const labels={category:'Catégorie',brand:'Marque',size:'Taille',condition:'État',color:'Couleur',material:'Matière',package:'Colis'};
const todayStore=await api.storage.local.get(['lucieToday','lucieTodayMarks','lucieTodaySettings','lucieFollow']);
let todayData=Array.isArray(todayStore.lucieToday?.rows)?todayStore.lucieToday:null,todayMarks=todayStore.lucieTodayMarks||{},todayFresh=false;
const todayChoices=todayStore.lucieTodaySettings||{},expanded=new Set();
// ---- Écrans et message d’état ----
const VIEWS=['today','articles','offers','settings'];let view='today',before='today',statusTimer=null;
function go(next){
  if(!VIEWS.includes(next))next='today';if(next==='settings'&&view!=='settings')before=view;view=next;
  for(const s of document.querySelectorAll('[data-view]'))s.hidden=s.dataset.view!==view;
  for(const b of document.querySelectorAll('[data-go]'))if(b.dataset.go===view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  $('openSettings').setAttribute('aria-pressed',String(view==='settings'));scrollTo(0,0);placeStatus();
}
for(const b of document.querySelectorAll('[data-go]'))b.onclick=()=>{if(b.dataset.go==='articles'&&view==='articles'&&!$('fiche').hidden&&!closeFiche())return;go(b.dataset.go);};
$('openSettings').onclick=()=>go(view==='settings'?before:'settings');$('settingsBack').onclick=()=>go(before);$('googleChip').onclick=$('offersLink').onclick=()=>go('settings');
// Le message flotte en bas, au-dessus des boutons fixes : il ne déplace jamais le contenu.
function placeStatus(){
  if($('statusBar').hidden)return;
  const foot=[...document.querySelectorAll('.foot')].find(f=>f.offsetHeight);
  $('statusBar').style.bottom=(foot?.offsetHeight||0)+'px';
}
new ResizeObserver(placeStatus).observe(document.querySelector('main'));
// Une erreur reste affichée, avec le bouton qui la répare quand il existe.
const FIXES=[
  [/(re)?connecte[^.]*(google|drive)|session google/i,'Connecter Google',()=>$('googleConnect').click()],
  [/connecté à Vinted/i,'Ouvrir Vinted',()=>api.tabs.create({url:'https://www.vinted.fr/'})],
  [/^(Complète la description|Ajoute d’abord les photos|Ajoute un titre|Prix )/,'Modifier la fiche',()=>{if($('fiche').hidden)return;go('articles');showTransfer(null);edit(true);$('editor').scrollIntoView({block:'start'});}],
  [/Firebase/,'Ouvrir les réglages',()=>go('settings')]
];
let fixing=null;
function status(text,error=false){
  clearTimeout(statusTimer);$('status').textContent=text;$('statusBar').hidden=!text;$('statusBar').classList.toggle('error',error);
  const fix=error&&FIXES.find(([sign])=>sign.test(text));fixing=fix?.[2]||null;$('statusFix').hidden=!fix;$('statusFix').textContent=fix?.[1]||'';document.body.classList.toggle('with-error',Boolean(text&&error));placeStatus();
  if(text&&!error)statusTimer=setTimeout(()=>{$('statusBar').hidden=true;},7000);
}
$('statusFix').onclick=()=>{const fix=fixing;status('');fix?.();};$('statusClose').onclick=()=>status('');
function el(tag,text,className){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;}
// ---- Actions ----
// Une action ne bloque que les boutons de sa file (« fiche » ou « offres »). Les onglets, la recherche et les réglages restent libres.
const active=new Set(),lanesOf=b=>(b.dataset.lane??b.closest('[data-lane]')?.dataset.lane??'').split(' ').filter(Boolean);
function lock(){for(const b of document.querySelectorAll('main button'))if(lanesOf(b).length)b.disabled=lanesOf(b).some(l=>active.has(l));}
async function runIn(lanes,action,quiet=false){
  if(lanes.some(l=>active.has(l))){if(!quiet)status('Une action est déjà en cours. Attends sa fin.');return;}
  for(const l of lanes)active.add(l);lock();
  try{await action();}catch(e){status(e.message||String(e),true);}finally{for(const l of lanes)active.delete(l);lock();}
}
const run=action=>runIn(['fiche'],action);
function draftKey(id){return 'lucie-draft-'+id;}
async function clearDraft(id){if(draftTimer){clearTimeout(draftTimer);draftTimer=null;}if(id)await api.storage.local.remove(draftKey(id));}
function canLeave(){if(!dirty)return true;if(!confirm('Cette fiche contient des changements non enregistrés. Les abandonner ?'))return false;clearDraft(current?.id).catch(()=>{});return true;}
function scheduleDraft(){if(!current)return;clearTimeout(draftTimer);const id=current.id,values={};for(const k of ['article','title','description','price','drive'])values[k]=$(k).value;draftTimer=setTimeout(()=>{draftTimer=null;api.storage.local.set({[draftKey(id)]:values}).then(()=>{if(current?.id===id&&dirty)$('draftHint').textContent='Texte gardé en brouillon. Enregistre la fiche pour garder aussi les photos.';}).catch(()=>{if(current?.id===id)$('draftHint').textContent='Sauvegarde du brouillon indisponible : enregistre la fiche.';});},250);}
async function openSaved(id){const r=await db.get(id);if(!r)throw Error('Fiche locale introuvable.');show(r);const saved=await api.storage.local.get(draftKey(id));const d=saved[draftKey(id)];if(d&&current?.id===id){for(const k of ['article','title','description','price','drive'])if(typeof d[k]==='string'&&!(k==='article'&&r.stockTracked))$(k).value=d[k];dirty=true;$('draftHint').textContent='Brouillon texte récupéré. Enregistre la fiche après vérification.';edit(true);renderFiche();}}
async function reload(){records=(await db.summaries()).sort((a,b)=>(b.updated||'').localeCompare(a.updated||''));renderList();}
const euro=v=>{const text=String(v??'').trim(),n=Number(text.replace(',','.'));return !text?'':Number.isFinite(n)?UI.euros(n):text+' €';};
const folded=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr');
const localOf=number=>records.find(r=>normalizeNumber(r.article)===number);
function picture(number){
  const thumb=localOf(number)?.thumb;if(!thumb){const box=el('span',undefined,'thumb');box.append(UI.icon('tag',20));return box;}
  const img=el('img',undefined,'thumb');img.src=thumb;img.alt='';img.loading='lazy';return img;
}
// Un numéro se cherche en entier ; une marque ou un titre, par morceaux et sans accents.
function matches(query,number,text){
  const wanted=normalizeNumber(query);if(wanted)return normalizeNumber(number)===wanted||String(number||'').startsWith(query.trim());
  const all=folded(number+' '+text);return folded(query).split(/\s+/).filter(Boolean).every(word=>all.includes(word));
}
// Mêmes mots, mêmes couleurs et mêmes dessins que dans l’appli. Le suivi passe avant ce que Lucie a noté.
function stateOf(r){
  const row=rowOf(r.article);
  if(row?.reason?.startsWith('retour'))return ['red','Retour','rot'];
  if(row?.sold)return row.paid?['grey','Encaissé','check']:['amber','À encaisser','euro'];
  if(r.reviewRequired)return ['amber','À vérifier','warn'];
  if(!(r.photoCount??r.photos?.length))return ['grey','À préparer','cam'];
  if(row?.vinted||row?.ebay)return ['','En ligne','tag'];
  if(r.status==='Publié manuellement')return ['','Publié sur Vinted','tag'];
  return r.status==='Prérempli'?['blue','Rempli, à publier','up']:['blue','Prêt à publier','up'];
}
function card(number,name,[kind,state,icon],action){
  const b=el('button',undefined,'card'),what=el('div',undefined,'what');b.type='button';
  if(number)what.append(UI.numberTag(number));what.append(el('span',name,'name'),UI.badge(kind,state,icon));b.append(picture(number),what);b.onclick=action;return b;
}
function renderList(){
  const query=$('search').value.trim(),filter=$('localFilter').value;$('count').textContent=String(records.length);
  const mine=records.filter(r=>(!query||matches(query,r.article,r.title+' '+(r.details?.brand||'')))&&(!filter||(filter==='review'?r.reviewRequired:r.status===filter)));
  const cards=mine.map(r=>{const b=card(normalizeNumber(r.article)||r.article,r.title,stateOf(r),()=>{if(canLeave())run(()=>openSaved(r.id));});if(!normalizeNumber(r.article)&&r.thumb){const img=el('img',undefined,'thumb');img.src=r.thumb;img.alt='';b.firstChild.replaceWith(img);}return b;});
  const box=$('list');box.replaceChildren(...cards);
  // Les articles du suivi qui ne sont pas encore dans Lucie se cherchent dans la même case.
  const others=query&&!filter?(todayData?.rows||[]).filter(r=>!localOf(r.number)&&matches(query,r.number,r.name)):[];
  if(others.length){box.append(el('p','Pas encore dans Lucie','list-title'));for(const r of others.slice(0,30))box.append(card(r.number,r.name||'Article',r.reason?['grey',r.reason[0].toUpperCase()+r.reason.slice(1),'close']:['blue','À récupérer dans Drive','drive'],()=>{if(canLeave())run(()=>openNumber(r.number));}));if(others.length>30)box.append(el('p','Précise ta recherche pour voir la suite.','list-title'));}
  if(cards.length||others.length)return;
  const empty=el('div',undefined,'empty'),number=normalizeNumber(query);
  empty.append(el('p',number?`Le ${number} n’est pas encore dans Lucie.`:query?'Aucun article ne correspond.':filter?'Aucune fiche dans cet état.':'Tape le numéro d’un article : Lucie va chercher ses photos et son texte dans Drive.'));
  if(number){const b=el('button',`Récupérer le ${number}`,'btn soft');b.type='button';b.onclick=()=>{if(canLeave())run(()=>openNumber(number));};empty.append(b);}
  box.append(empty);
}
$('findForm').onsubmit=e=>{e.preventDefault();const query=$('search').value.trim(),number=normalizeNumber(query);if(!query)return $('search').focus();if(!canLeave())return;
  if(number)return run(()=>openNumber(number));
  const only=$('list').querySelectorAll('.card');if(only.length===1)only[0].click();else status(only.length?'Touche l’article voulu dans la liste.':'Aucun article ne correspond.');
};
// Le chemin principal : un numéro, et la fiche s’ouvre, déjà dans Lucie ou récupérée dans Drive.
async function openNumber(number){
  const known=localOf(number);if(known)return openSaved(known.id);
  if(!(googleSession?.expiresAt>Date.now()))throw Error(`Le ${number} n’est pas encore dans Lucie. Connecte Google pour aller le chercher dans Drive.`);
  status(`Recherche du ${number} dans Drive…`);
  const [folders,stockRows]=await Promise.all([searchArticle($('driveRoot').value.trim(),number,googleSession),readStockRows(googleSession)]);
  await api.storage.local.set({driveRoot:$('driveRoot').value.trim()});
  if(stockRows.rows.has(number)&&stockRows.rows.get(number)!==true)throw Error(`Article ${number} : ${stockRows.reasons.get(number)||'statut incertain dans ton suivi'}.`);
  if(!folders.length)throw Error(`Aucun dossier « Article ${number} » dans Drive. ChatGPT ne l’a peut-être pas encore préparé.`);
  if(folders.length>1){status('Plusieurs dossiers portent ce numéro : choisis le bon.');UI.sheet('Quel dossier pour le '+number+' ?',folders.map(f=>({label:f.name,icon:'drive',run:()=>run(()=>importFolder(number,f,stockRows))})));return;}
  await importFolder(number,folders[0],stockRows);
}
async function importFolder(number,folder,{rows,metadata}){
  const entry={number,id:folder.id,name:folder.name,meta:metadata.get(number)||{},url:'https://drive.google.com/drive/folders/'+folder.id};
  const tracked=rows.has(number),archive=tracked?archiveCache??(archiveCache=await readArchive(googleSession)):null;
  const imported=await importOnlineFolder(entry.url,googleSession,toDataURL,text=>status(`${number} · ${text}`),fetch,tracked?{entry,archive}:null);
  if(normalizeNumber(imported.article)!==number)throw Error('Le numéro écrit dans la fiche n’est pas celui du dossier.');
  const item={...imported,stockTracked:tracked,id:crypto.randomUUID(),updated:new Date().toISOString()};
  await db.save(item);await reload();show(item);status(item.reviewRequired?'Fiche récupérée depuis un ancien dossier : vérifie tout avant de remplir Vinted.':'Fiche récupérée.');
}
function show(r){
  current=structuredClone(r);dirty=false;$('draftHint').textContent='';
  for(const id of ['article','title','description','price','drive'])$(id).value=r[id]||'';
  $('article').readOnly=Boolean(r.stockTracked);$('legacyReview').checked=false;$('legacyReviewPanel').hidden=!r.reviewRequired;$('reviewNote').textContent=r.reviewNote||'Contrôle les informations et les photos importées.';
  $('results').hidden=$('findForm').hidden=true;$('fiche').hidden=false;edit(false);showTransfer(null);showVariant(null);renderPhotos();go('articles');
}
function closeFiche(){if(!canLeave())return false;current=null;dirty=false;$('fiche').hidden=true;$('results').hidden=$('findForm').hidden=false;renderList();return true;}
$('ficheBack').onclick=closeFiche;
function edit(open){$('editor').hidden=!open;$('editToggle').setAttribute('aria-expanded',String(open));$('editToggle').textContent=open?'Fermer la modification':'Modifier la fiche avant';}
$('editToggle').onclick=()=>{if(!$('transfer').hidden)return showTransfer(null);edit($('editor').hidden);if(!$('editor').hidden)$('editor').scrollIntoView({block:'start'});};
function check(kind,title,detail){const li=el('li',undefined,kind),text=el('span');text.append(el('strong',title));if(detail)text.append(el('small',detail));li.append(UI.icon(kind==='ok'?'check':kind==='bad'?'close':kind==='next'?'next':'warn',18),text);return li;}
const names=list=>list.length?list[0]+list.slice(1).map((n,i)=>(i===list.length-2?' et ':', ')+n.toLocaleLowerCase('fr')).join(''):'';
const rowOf=number=>todayData?.rows.find(r=>r.number===normalizeNumber(number));
const readAt=()=>new Date(todayData.at).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
// Ce que Kevin voit avant de remplir : photo, titre, prix, vendu ou non, et ce qui manque.
function renderFiche(){
  if(!current)return;
  const number=normalizeNumber($('article').value),row=rowOf(number),photos=current.photos,details=current.details||{},checks=[];
  $('ficheTag').replaceChildren(number?UI.numberTag(number):el('span','Sans numéro','muted'));$('ficheTitle').textContent=$('title').value||'Sans titre';$('fichePrice').textContent=euro($('price').value)||'Prix absent';$('savedState').replaceChildren(UI.badge(...stateOf(current)));
  $('cover').hidden=!photos.length;if(photos.length&&$('cover').src!==photos[0].data)$('cover').src=photos[0].data;
  if(!number)checks.push(check('warn','Vente non vérifiée','Ajoute le numéro du suivi à cette fiche.'));
  else if(row?.reason)checks.push(check('bad',row.reason==='vendu'?'Déjà vendu':'Bloqué par ton suivi',row.reason==='vendu'?'Lucie ne remplira pas Vinted.':row.reason));
  else if(row)checks.push(check('ok','Pas encore vendu','Suivi lu le '+readAt()+', revérifié avant de remplir.'));
  else checks.push(check('warn','Vente pas encore vérifiée',todayData?'Ce numéro est absent de ton suivi.':'Connecte Google : Lucie vérifie avant de remplir.'));
  if(!photos.length)checks.push(check('warn','Il manque les photos','Ajoute-les dans la fiche.'));
  if(!$('description').value.trim())checks.push(check('warn','Il manque la description'));
  if(!$('price').value.trim())checks.push(check('warn','Il manque le prix'));
  const fields=Object.entries(labels),have=k=>k==='category'?(details.categoryPath||'').includes('>'):Boolean(details[k]),known=fields.filter(([k])=>have(k)).map(x=>x[1]),missing=fields.filter(([k])=>!have(k)).map(x=>x[1]);
  if(known.length)checks.push(check('ok',names(known)));
  if(missing.length)checks.push(check('warn','Il manque : '+names(missing).toLocaleLowerCase('fr'),'À choisir sur Vinted.'));
  const again=Boolean(row?.vinted&&!row.reason);$('repost').hidden=!again||!$('transfer').hidden;$('fill').classList.toggle('primary',!again);
  $('checks').replaceChildren(...checks);$('variant').hidden=!$('description').value.trim();
}
// Republication : quelques tournures changent, les faits jamais. Le texte d’avant reste à un clic, et Drive n’est pas modifié.
let variant=null;
function showVariant(v){
  if(!v)variant=null;$('variantShown').hidden=!v;$('variantLabel').textContent=v?'Autre version':'Varier un peu le texte';if(!v)return;
  const marked=(was,now)=>marks(was,now).map(p=>p.changed?el('mark',p.text):document.createTextNode(p.text));
  $('variantTitle').replaceChildren(...marked(variant.base.title,v.title));$('variantText').replaceChildren(...marked(variant.base.description.replace(/\r\n?/g,'\n'),v.description));
}
function putText({title,description}){$('title').value=title;$('description').value=description;touched();scheduleDraft();renderFiche();}
$('variantNew').onclick=()=>{
  variant??={base:{title:$('title').value,description:$('description').value,details:current.details},seen:[],clean:!dirty};
  const v=another(variant.base,variant.seen);
  if(!v.changes){variant=null;status('Lucie ne reconnaît aucune tournure à varier dans ce texte. Change-le à la main avec « Modifier la fiche avant ».');return;}
  variant.seen.push(v.description);showVariant(v);putText(v);
};
$('variantUndo').onclick=()=>{const {base,clean}=variant;showVariant(null);putText(base);if(clean){dirty=false;$('draftHint').textContent='';clearDraft(current.id).catch(()=>{});}status('Texte d’avant remis.');};
// Après le remplissage : ce qui reste à faire, puis ce qui est déjà fait.
const DONE={Titre:'Titre',Description:'Description',Prix:'Prix',Photos:'Photos'},TODO={Titre:'Vérifier le titre',Description:'Vérifier la description',Prix:'Vérifier le prix',Photos:'Vérifier les photos','Catégorie':'Choisir la catégorie',Marque:'Choisir la marque',Taille:'Choisir la taille','État':'Choisir l’état',Couleur:'Choisir la couleur','Matière':'Choisir la matière',Colis:'Choisir le format du colis'};
function showTransfer(result){
  $('transfer').hidden=$('mark').hidden=!result;if(result)$('repost').hidden=true;else if(current)renderFiche();$('ficheCard').hidden=Boolean(result);$('fill').hidden=Boolean(result);edit(false);if(!result)return;$('editToggle').textContent='Revenir à la fiche';
  const todo=result.checks.filter(c=>!c.ok),done=result.checks.filter(c=>c.ok);
  const number=normalizeNumber(current.article),mine=el('div',undefined,'what');if(number)mine.append(UI.numberTag(number));mine.append(el('span',current.title,'name'));
  const cover=current.photos[0]?.data,shown=cover?el('img',undefined,'thumb'):picture(number);if(cover){shown.src=cover;shown.alt='';}$('transferItem').replaceChildren(shown,mine);
  $('transferTitle').textContent=todo.length?`Il te reste ${todo.length} chose${todo.length>1?'s':''} à faire sur Vinted`:'Tout est rempli';
  $('transferTodo').replaceChildren(...todo.map(c=>check('warn',TODO[c.label]||c.label,c.message)),check('next','Relire l’annonce, puis la publier toi-même'));
  $('transferFilled').open=false;$('transferFilled').hidden=!done.length;$('transferFilledTitle').textContent=`Déjà rempli (${done.length})`;$('transferDone').replaceChildren(...done.map(c=>check('ok',DONE[c.label]||c.label,/confirmé$/.test(c.message)&&c.label!=='Colis'?c.message.replace(/ ?confirmé$/,'').replace(/^texte$/,''):'')));
  $('transferTitle').focus();scrollTo(0,0);
}
function renderPhotos(){
  $('photoCount').textContent=`${current.photos.length}/${MAX_PHOTOS}`;
  const strip=current.photos.slice(1,current.photos.length>6?5:6).map((p,i)=>{const img=el('img');img.src=p.data;img.alt='Photo '+(i+2);return img;});
  if(current.photos.length>6)strip.push(el('span','+'+(current.photos.length-5)));$('strip').replaceChildren(...strip);$('strip').hidden=!strip.length;
  $('gallery').replaceChildren(...current.photos.map((p,i)=>{
    const box=el('div',undefined,'photo'),img=el('img'),row=el('div');img.src=p.data;img.alt=i===0?'Photo de couverture':'Photo '+(i+1);
    for(const [icon,label,fn] of [['back',`Déplacer la photo ${i+1} vers le début`,()=>movePhoto(i,-1)],['next',`Déplacer la photo ${i+1} vers la fin`,()=>movePhoto(i,1)],['trash','Retirer la photo '+(i+1),()=>{current.photos.splice(i,1);touched();renderPhotos();}]]){
      const b=el('button',undefined,'icon-btn');b.type='button';b.setAttribute('aria-label',label);b.append(UI.icon(icon,18));b.onclick=fn;row.append(b);
    }
    box.append(img,row);return box;
  }));renderFiche();
}
function touched(){dirty=true;$('legacyReview').checked=false;$('draftHint').textContent='Modifications en cours. Enregistre la fiche pour les garder.';}
function movePhoto(i,d){const j=i+d;if(j<0||j>=current.photos.length)return;[current.photos[i],current.photos[j]]=[current.photos[j],current.photos[i]];touched();renderPhotos();}
function formRecord(){
  const r={...current};for(const id of ['article','title','description','price','drive'])r[id]=$(id).value.trim();
  if(r.drive&&!driveURL(r.drive))throw new Error('Le lien photos doit être un lien https://drive.google.com/.');
  if(!r.title)throw new Error('Ajoute un titre.');
  r.updated=new Date().toISOString();return {...r,...validateRecord(r)};
}
async function persist(){const r=formRecord();await db.save(r);await clearDraft(r.id);current=r;dirty=false;$('draftHint').textContent='Fiche enregistrée.';await reload();renderFiche();return r;}
// ---- Onglets Vinted ----
const vintedTabs=async()=>(await api.tabs.query({url:'https://www.vinted.fr/*',currentWindow:true})).sort((a,b)=>Number(b.active)-Number(a.active)||(b.lastAccessed||0)-(a.lastAccessed||0));
const isNew=url=>{try{return new URL(url).pathname.replace(/\/$/,'')==='/items/new';}catch{return false;}};
async function callPage(op,data,tabId){
  const t=await api.tabs.get(tabId);if(!vintedURL(t.url))throw new Error('Choisis le formulaire « Modifier » ou une nouvelle annonce Vinted.');
  await api.scripting.executeScript({target:{tabId},files:['dom.js']});
  const result=await api.scripting.executeScript({target:{tabId},func:async(op,data)=>{try{return {ok:true,data:await globalThis.LucieRepost[op](data)};}catch(e){return {ok:false,error:e.message};}},args:[op,data??null]});
  const r=result[0]?.result;if(!r?.ok)throw new Error(r?.error||'Le formulaire a changé ou n’est pas chargé.');return r.data;
}
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// Le formulaire « nouvelle annonce » affiché, ou un nouvel onglet dont on attend le chargement.
async function newListing(){
  const shown=(await vintedTabs())[0];let id=shown?.active&&isNew(shown.url)?shown.id:null;
  if(!id){status('Ouverture d’une nouvelle annonce sur Vinted…');id=(await api.tabs.create({url:'https://www.vinted.fr/items/new',active:true})).id;}
  for(let i=0;i<60;i++){try{if(await callPage('ready',null,id))return id;}catch{}await pause(500);}
  throw Error('Le formulaire Vinted ne s’affiche pas. Vérifie que tu es connecté à Vinted, puis réessaie.');
}
function toDataURL(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});}
async function fetchPhoto(url,index){
  if(!imageURL(url))throw new Error('Lien photo non reconnu. Utilise tes fichiers locaux.');
  const response=await fetch(url,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw new Error('Une photo ne peut pas être téléchargée ('+response.status+'). L’ancienne annonce est intacte.');
  const blob=await response.blob();if(!['image/jpeg','image/png','image/webp'].includes(blob.type)||blob.size>MAX_PHOTO_BYTES)throw new Error('Une photo dépasse 12 Mo ou son format est inconnu.');
  return {data:await toDataURL(blob),name:'photo-'+(index+1)+(blob.type==='image/png'?'.png':blob.type==='image/webp'?'.webp':'.jpg')};
}
$('capture').onclick=()=>run(async()=>{
  if(!canLeave())return;status('Lecture du formulaire affiché…');const tab=(await vintedTabs()).find(t=>t.active);if(!tab)throw Error('Affiche d’abord ton annonce Vinted, page « Modifier », dans cette fenêtre.');const snap=await callPage('capture',null,tab.id);
  if(!snap.title.trim())throw new Error('Cette annonce n’a pas de titre.');
  if(!snap.photoURLs.length||snap.photoURLs.length>MAX_PHOTOS)throw new Error('Photos non détectées ou trop nombreuses. Attends leur chargement ; sinon importe le texte et ajoute les photos depuis ton ordinateur.');
  const photos=[];for(let i=0;i<snap.photoURLs.length;i++){status(`Sauvegarde de la photo ${i+1}/${snap.photoURLs.length}…`);photos.push(await fetchPhoto(snap.photoURLs[i],i));}
  const previous=records.find(r=>r.source===snap.source);
  if(previous&&!confirm('Cette annonce est déjà sauvegardée. Remplacer sa copie locale par la version affichée sur Vinted ?'))return;
  const r={...validateRecord({...snap,photos,status:'À préparer',article:previous?.article||'',stockTracked:Boolean(previous?.stockTracked),reviewRequired:Boolean(previous?.reviewRequired),reviewNote:previous?.reviewNote||''}),id:previous?.id||crypto.randomUUID(),updated:new Date().toISOString()};
  await db.save(r);await clearDraft(r.id);await reload();show(r);status(`${photos.length} photos sauvegardées avec le texte. Indique le numéro de ton suivi, puis enregistre.`);
});
$('editor').oninput=e=>{if(['article','title','description','price','drive'].includes(e.target.id)){if(/^(title|description)$/.test(e.target.id))showVariant(null);touched();scheduleDraft();renderFiche();}};
$('editor').onsubmit=e=>{e.preventDefault();run(async()=>{await persist();edit(false);status('Fiche enregistrée dans ce navigateur.');});};
$('clean').onclick=()=>{showVariant(null);$('description').value=cleanText($('description').value);$('title').value=$('title').value.replace(/\s+/g,' ').trim();touched();scheduleDraft();renderFiche();status('Mise en forme nettoyée. Aucun détail ajouté et aucune reformulation IA.');};
$('search').oninput=renderList;
// Le contrôle « déjà vendu ? » se fait toujours sur le suivi relu à l’instant.
async function checkSold(){
  const number=normalizeNumber($('article').value);
  if(!number){if(!confirm('Cette fiche n’a pas de numéro : Lucie ne peut pas vérifier si l’article est déjà vendu. Remplir Vinted quand même ?'))throw Error('Remplissage annulé.');return;}
  if(!(googleSession?.expiresAt>Date.now()))throw Error('Connecte Google : Lucie doit vérifier que l’article n’est pas déjà vendu.');
  const {rows,reasons}=await readStockRows(googleSession);
  if((current.stockTracked||rows.has(number))&&rows.get(number)!==true)throw Error(`Remplissage bloqué, article ${number} : ${reasons.get(number)||'absent du tableau de suivi'}.`);
}
$('fill').onclick=()=>run(async()=>{
  if(current?.reviewRequired&&!$('legacyReview').checked)throw Error('Coche d’abord la vérification des informations et des photos.');
  if(!$('description').value.trim())throw new Error('Complète la description avant de remplir.');
  if(!current.photos.length)throw new Error('Ajoute d’abord les photos.');
  priceNumber($('price').value);status('Vérification dans ton suivi…');await checkSold();
  if(!await confirmRelist($('article').value)){status('Remplissage annulé.');return;}
  const r=await persist(),data={title:r.title,description:r.description,price:priceNumber(r.price),photos:r.photos,details:r.details,overwrite:false};
  const id=await newListing();status('Remplissage en cours, laisse l’onglet Vinted affiché…');let result;
  try{result=await callPage('fill',data,id);}
  catch(e){if(!/contient déjà du texte/.test(e.message)||!confirm('Le formulaire Vinted contient déjà du texte. Le remplacer par cette fiche ?'))throw e;result=await callPage('fill',{...data,overwrite:true},id);}
  r.status=result.complete?'Prérempli':'À préparer';r.updated=new Date().toISOString();await db.save(r);current=r;await reload();renderFiche();
  showTransfer(result);status('Formulaire rempli. Rien n’est publié ni enregistré sur Vinted.');
});
$('repost').onclick=()=>{
  const number=normalizeNumber($('article').value);if(dirty)return status('Enregistre d’abord la fiche.',true);
  if(confirm(`Republier le ${number} ?\n\nLucie crée un brouillon sur Vinted, le vérifie, puis supprime l’ancienne annonce avec ses vues, ses favoris et ses discussions. Tu publies ensuite le brouillon toi-même.`))messaging?.repost(number);
};
// Fiche pour une republication, sans toucher à l’écran : celle de Lucie, sauf si Drive en a une plus récente. Rien d’utilisable : l’ancienne annonce sera copiée.
async function ficheFor(number,say){
  const known=localOf(number),saved=known&&await db.get(known.id),usable=saved?.photos?.length&&saved.description.trim()&&!saved.reviewRequired?saved:null;
  const folders=await searchArticle($('driveRoot').value.trim(),number,googleSession);if(folders.length!==1)return usable;
  const q=new URLSearchParams({q:`'${folders[0].id}' in parents and trashed = false and name = 'annonce.json'`,fields:'files(id,modifiedTime)'}),{files=[]}=await request(googleSession,'https://www.googleapis.com/drive/v3/files?'+q);
  if(files.length!==1||usable&&!(new Date(files[0].modifiedTime)>new Date(usable.updated)))return usable;
  try{
    const r=await importOnlineFolder('https://drive.google.com/drive/folders/'+folders[0].id,googleSession,toDataURL,say);
    return r.reviewRequired||normalizeNumber(r.article)!==number?usable:r;
  }catch(e){if(/session|expir|quota|accès/i.test(e.message))throw e;return usable;}
}
$('addPhotos').onclick=()=>$('photoFile').click();
$('photoFile').onchange=()=>run(async()=>{
  const files=[...$('photoFile').files];$('photoFile').value='';
  if(current.photos.length+files.length>MAX_PHOTOS)throw new Error('20 photos maximum. Retire quelques photos avant d’en ajouter.');
  const additions=[];for(const f of files){if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>MAX_PHOTO_BYTES)throw new Error('Photos JPG, PNG ou WebP, 12 Mo maximum chacune.');additions.push({name:f.name,data:await toDataURL(f)});}
  const merged=[...current.photos,...additions];validateRecord({...current,photos:merged});current.photos=merged;touched();renderPhotos();status('Photos ajoutées à la fiche. Enregistre pour les conserver.');
});
$('ficheMenu').onclick=()=>{
  const drive=$('drive').value.trim(),copy=field=>async()=>{await navigator.clipboard.writeText($(field).value);status('Texte copié.');};
  UI.sheet(normalizeNumber($('article').value)?'Article '+normalizeNumber($('article').value):'Cette fiche',[
    {label:'Copier le titre',icon:'copy',run:()=>run(copy('title'))},{label:'Copier la description',icon:'copy',run:()=>run(copy('description'))},
    driveURL(drive)&&{label:'Ouvrir le dossier Drive',icon:'drive',run:()=>api.tabs.create({url:drive})},
    driveURL(drive)&&{label:'Récupérer à nouveau depuis Drive',icon:'rot',run:()=>run(()=>importLink(drive))},
    vintedURL(current.source)&&{label:'Ouvrir l’ancienne annonce',icon:'tag',run:()=>api.tabs.create({url:current.source})},
    {label:'Exporter cette fiche',icon:'up',run:()=>run(async()=>{const r=await persist();download([r],`Lucie-article-${r.article||'sans-numero'}.json`);status('Fiche exportée avec ses photos.');})},
    {label:'Marquer comme publiée',icon:'check',run:()=>run(markPublished)},
    {label:'Effacer de Lucie',icon:'trash',danger:true,run:()=>run(deleteFiche)}]);
};
$('openSheet').onclick=()=>api.tabs.create({url:'https://docs.google.com/spreadsheets/d/1KZrlg6nCGEzTm616shZ-q1CU4Zqb6Vyv1-h0toiKMDM/edit'});
async function markPublished(){
  if(!confirm('As-tu publié cette annonce toi-même sur Vinted ? Ce statut concerne uniquement Lucie.'))return;
  const r=await persist();r.status='Publié manuellement';r.updated=new Date().toISOString();await db.save(r);await logPublication(r);await reload();show(r);
  const number=normalizeNumber(r.article),told=number&&await messaging?.published(number).catch(()=>false);
  status(told?'Marquée publiée. Ton iPhone te propose de noter le '+number+' en ligne dans ton suivi.':'Marquée publiée dans Lucie. Pense à cocher « En ligne sur Vinted » dans ton suivi.');
}
$('mark').onclick=()=>run(markPublished);
async function deleteFiche(){
  if(!confirm('Effacer cette fiche et ses photos de Lucie ? L’annonce Vinted et les fichiers Drive ne changent pas.'))return;
  await db.remove(current.id);await clearDraft(current.id);dirty=false;await reload();closeFiche();status('Fiche effacée de Lucie.');
}
async function logPublication(r){history.unshift({article:r.article,title:r.title,price:r.price,at:new Date().toISOString()});history=history.slice(0,500);try{await api.storage.local.set({lucieHistory:history});}catch{}renderHistory();renderToday();}
function renderHistory(){const box=$('historyList');box.replaceChildren();if(!history.length){box.append(el('p','Aucune publication confirmée dans cette installation.','muted'));return;}for(const item of history.slice(0,30)){const row=el('div',undefined,'history-entry'),left=el('div',undefined,'what'),right=el('span',euro(item.price)||'Sans prix');left.append(el('strong',(item.article?'N° '+item.article+' · ':'')+item.title),el('span',new Date(item.at).toLocaleString('fr-FR')));row.append(picture(normalizeNumber(item.article)),left,right);box.append(row);}}
function download(records,name){const blob=new Blob([JSON.stringify({format:'lucie-republication',version:1,exported:new Date().toISOString(),records},null,2)],{type:'application/json'});const u=URL.createObjectURL(blob),a=el('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);}
$('exportAll').onclick=()=>run(async()=>{if(dirty)await persist();const cap=110*1024*1024,groups=[];let batch=[],size=0;for(const r of records){const bytes=(r.photoBytes||0)+25000;if(batch.length&&size+bytes>cap){groups.push(batch);batch=[];size=0;}batch.push(r.id);size+=bytes;}if(batch.length)groups.push(batch);if(!groups.length)throw Error('Aucune fiche à sauvegarder.');if(groups.length>1&&!confirm(`La sauvegarde contient ${groups.length} fichiers. Autorise les téléchargements multiples si le navigateur le demande. Continuer ?`))return;for(let i=0;i<groups.length;i++){const data=[];for(const id of groups[i]){const r=await db.get(id);if(r)data.push(r);}download(data,groups.length===1?'Lucie-sauvegarde-annonces.json':`Lucie-sauvegarde-${i+1}-sur-${groups.length}.json`);}status(`${groups.length} fichier(s) de sauvegarde exporté(s). Conserve-les avant de désinstaller l’extension.`);});
$('import').onclick=()=>{if(canLeave())$('importFile').click();};
$('importFile').onchange=()=>run(async()=>{
  const f=$('importFile').files[0];$('importFile').value='';if(!f)return;if(f.size>150*1024*1024)throw new Error('Fichier trop volumineux (150 Mo maximum).');
  const text=await f.text();let incoming;
  if(f.name.toLowerCase().endsWith('.json')){const parsed=JSON.parse(text);if(parsed.format!=='lucie-republication'||parsed.version!==1||!Array.isArray(parsed.records))throw new Error('Sauvegarde Lucie non reconnue.');incoming=parsed.records;}
  else incoming=fromCSV(text);
  if(incoming.length>500)throw new Error('500 fiches maximum par import.');
  const checked=incoming.map(validateRecord);let added=0,skipped=0;
  const existing=new Set(records.map(r=>r.article?'article:'+(normalizeNumber(r.article)||r.article):'titre:'+r.title));
  for(const r of checked){const key=r.article?'article:'+(normalizeNumber(r.article)||r.article):'titre:'+r.title;if(existing.has(key)){skipped++;continue;}const item={...r,id:crypto.randomUUID(),updated:new Date().toISOString()};await db.save(item);existing.add(key);added++;}
  dirty=false;await reload();if(current){const selected=records.find(r=>r.id===current.id);if(selected)await openSaved(selected.id);}
  status(`${added} fiche(s) importée(s), ${skipped} doublon(s) ignoré(s). Les photos d’un CSV sont à joindre depuis ton ordinateur ; les sauvegardes JSON les contiennent.`);
});
window.addEventListener('beforeunload',e=>{if(dirty||active.size){e.preventDefault();e.returnValue='';}});
await run(reload);go('today');

$('driveImport').onclick=()=>{if(canLeave())$('driveFolder').click();};
$('driveFolder').onchange=()=>run(async()=>{
  const files=[...$('driveFolder').files];$('driveFolder').value='';if(!files.length)return;
  status('Lecture du dossier sélectionné…');
  const imported=await importArticleFolder(files,toDataURL);
  const existing=records.find(r=>normalizeNumber(r.article)&&normalizeNumber(r.article)===normalizeNumber(imported.article));
  if(existing&&!confirm('Cet article existe déjà dans Lucie. Remplacer sa copie locale par le dossier sélectionné ?')){status('Import annulé.');return;}
  const item={...imported,stockTracked:Boolean(existing?.stockTracked),id:existing?.id||crypto.randomUUID(),updated:new Date().toISOString()};
  await db.save(item);await clearDraft(item.id);await reload();show(item);
  status(`${item.photos.length} photo(s), titre et description importés. ${item.price?'Vérifie la fiche puis ouvre une nouvelle annonce.':'Prix absent : renseigne-le avant de préremplir.'} Aucune annonce ni aucun brouillon créé sur Vinted à ce stade.`);
});

const todaySerial=()=>serialOf(new Date());
const todaySettings=()=>{const base={...DEFAULTS,relistDays:todayData?.sheetDays??DEFAULTS.relistDays};return {...base,...todayChoices};};
const todayContext=()=>({today:todaySerial(),settings:todaySettings(),history});
async function refreshToday(){
  $('todaySummary').textContent='Lecture du suivi…';
  try{const data=await readToday(googleSession);todayData={...data,at:new Date().toISOString()};todayFresh=true;await api.storage.local.set({lucieToday:todayData});}
  finally{renderToday();renderList();renderFiche();}
  await updateFollow();
}
// Prêt, en ligne ou vendu : la liaison envoie ensuite ces états à l’iPhone.
let follow=todayStore.lucieFollow||null,ready=null,readyAt=0;
async function updateFollow(){
  if(Date.now()-readyAt>6e5)try{ready=await readReady($('driveRoot').value.trim(),googleSession);readyAt=Date.now();}catch{}
  if(!ready)return;follow=followStates({rows:todayData.rows,ready,previous:follow||{}});await api.storage.local.set({lucieFollow:follow});
}
async function markToday(key,mark){if(mark)todayMarks[key]=mark;else delete todayMarks[key];await api.storage.local.set({lucieTodayMarks:todayMarks});renderToday();}
const GROUP_ACTION=task=>task.prepare?['Préparer','Ouvrir la fiche',()=>prepareToday(task)]:['Voir','Voir dans le suivi',()=>api.tabs.create({url:rowLink(task.line)})];
// Une ligne : photo, numéro, nom, raison, et un seul bouton. Toucher l’article ouvre le détail et les autres actions.
function todayItem(task,hidden){
  const item=el('li'),open=el('button',undefined,'open'),what=el('span',undefined,'what'),head=el('span',undefined,'head');item.dataset.number=task.number;
  head.append(UI.numberTag(task.number));if(task.name)head.append(el('strong',task.name.replace(' — ',' '),'name'));what.append(head,el('span',task.short,'why'));
  open.type='button';open.dataset.lane='';open.append(picture(task.number),what);open.onclick=()=>todayDetails(task,hidden);
  const [text,label,action]=hidden?['Remettre','Remettre dans la liste',()=>markToday(task.key)]:GROUP_ACTION(task),main=el('button',text,'btn soft');
  main.type='button';main.setAttribute('aria-label',label+' : article '+task.number);main.onclick=()=>run(action);item.append(open,main);return item;
}
function todayDetails(task,hidden){
  UI.sheet('Article '+task.number,hidden?[]:[
    task.prepare&&{label:'Ouvrir la fiche',icon:'edit',run:()=>run(()=>prepareToday(task))},
    {label:'Voir dans le suivi',icon:'list',run:()=>api.tabs.create({url:rowLink(task.line)})},
    {label:'C’est fait',icon:'check',run:()=>run(async()=>{await markToday(task.key,{state:'done',at:todaySerial()});status('Ligne masquée dans Lucie. Pense à mettre ton suivi à jour : Lucie ne le modifie pas.');})},
    {label:'Reporter de 7 jours',icon:'clock',run:()=>run(async()=>{await markToday(task.key,{state:'later',until:todaySerial()+7,at:todaySerial()});status('Ligne reportée de 7 jours.');})}]);
  document.querySelector('#sheet h2').after(...(task.name?[el('p',task.name,'sheet-name')]:[]),el('p',task.text));
}
function renderToday(){
  const settings=todaySettings(),defaults={...DEFAULTS,relistDays:todayData?.sheetDays??DEFAULTS.relistDays};
  for(const [id,key] of [['todayDays','relistDays'],['todayMargin','margin'],['todayCash','cashDays']]){$(id).placeholder=String(defaults[key]);if(document.activeElement!==$(id))$(id).value=todayChoices[key]??'';}
  $('todayList').replaceChildren();$('todayHidden').hidden=true;$('todayConnect').hidden=Boolean(todayData)||googleSession?.expiresAt>Date.now();$('todayRefresh').hidden=!$('todayConnect').hidden;if(!todayData)return;
  const {visible,hidden}=splitTasks(buildTasks(todayData.rows,todayContext()),todayMarks,todaySerial());
  $('todaySummary').textContent=(visible.length?`${visible.length} à faire`:'Rien à faire aujourd’hui')+` · suivi lu le ${readAt()}`+(todayFresh?'':', à actualiser');
  for(const [group,title] of GROUPS){
    const tasks=visible.filter(t=>t.group===group);if(!tasks.length)continue;
    const list=el('ul',undefined,'rows'),box=el('section',undefined,'group'),title2=el('h3',title);title2.append(el('span',String(tasks.length),'muted'));list.append(...(expanded.has(group)?tasks:tasks.slice(0,5)).map(t=>todayItem(t)));
    box.append(title2,list);$('todayList').append(box);
    if(tasks.length>5){const b=el('button',expanded.has(group)?'Réduire':`Tout voir (${tasks.length})`,'link');b.type='button';b.onclick=()=>{if(!expanded.delete(group))expanded.add(group);renderToday();};box.append(b);}
  }
  $('todayHidden').hidden=!hidden.length;$('todayHiddenTitle').textContent=`Lignes masquées ou reportées (${hidden.length})`;$('todayHiddenList').replaceChildren(...hidden.map(t=>todayItem(t,true)));
}
// Une ligne ancienne est toujours revérifiée dans le suivi avant de préparer l’article.
async function prepareToday(task){
  if(!canLeave())return;await refreshToday();
  const fresh=buildTasks(todayData.rows,todayContext()).find(t=>t.key===task.key);
  if(!fresh?.prepare)throw Error(`Le n° ${task.number} n’est plus à proposer : ton suivi a changé.`);
  await openNumber(task.number);if(localOf(task.number))status(fresh.text);
}
async function confirmRelist(value){
  const number=normalizeNumber(value);if(!number)return true;
  if(googleSession?.expiresAt>Date.now())await refreshToday();
  const row=todayData?.rows.find(r=>r.number===number),check=relistCheck(row,number,todayContext());
  if(check.blocked)throw Error(`Nouvelle annonce bloquée, n° ${number} : ${check.blocked}.${todayFresh?'':' Connecte Google si ton suivi a changé.'}`);
  return !check.warnings.length||confirm(`Article n° ${number}\n\n${check.warnings.join('\n\n')}\n\nRemplir quand même une nouvelle annonce ?`);
}
$('todayGoogle').onclick=()=>$('googleConnect').click();
$('todayRefresh').onclick=()=>run(async()=>{await refreshToday();status('Liste actualisée. Ton suivi n’a pas été modifié.');});
$('todaySave').onclick=()=>run(async()=>{
  const next={};
  for(const [id,key,min,max,whole] of [['todayDays','relistDays',1,365,true],['todayMargin','margin',0,10000,false],['todayCash','cashDays',1,365,true]]){
    const field=$(id);if(field.validity.badInput)throw Error('Réglage illisible : utilise un nombre.');if(!field.value.trim())continue;
    const n=Number(field.value);if(!(n>=min&&n<=max)||whole&&!Number.isInteger(n))throw Error(`Réglage refusé : choisis un nombre entre ${min} et ${max}.`);next[key]=n;
  }
  for(const key of Object.keys(todayChoices))delete todayChoices[key];Object.assign(todayChoices,next);
  await api.storage.local.set({lucieTodaySettings:next});renderToday();status('Réglages enregistrés dans ce navigateur.');
});
renderToday();
const firefox=Boolean(globalThis.browser?.runtime?.getBrowserInfo);
$('googleRedirect').value=oauthRedirect(api,firefox);
const googleSettings=await api.storage.local.get(['googleClient','onlineFolder','googleAccount','googleKeep']);
$('googleClient').value=googleSettings.googleClient||'';
$('onlineFolder').value=googleSettings.onlineFolder||'';
// La connexion se renouvelle sans fenêtre tant que Google l’accepte ; sinon Lucie le dit et attend un clic.
let googleAccount=googleSettings.googleAccount||'';
function googleSays(text){$('googleState').textContent=text;const on=googleSession?.expiresAt>Date.now();$('googleChip').textContent=on?'Google connecté':'Google déconnecté';$('googleChip').classList.toggle('on',on);$('googleConnect').hidden=on;$('googleDisconnect').hidden=!on;renderToday();}
const googleKeeper=keepAlive({
  renew:()=>renewDrive(api,$('googleClient').value.trim(),{account:googleAccount,firefox}),
  onSession:session=>{googleSession=session;googleSays('Connecté à Google Drive. La connexion se renouvelle seule.');},
  onLost:()=>{googleSession=null;googleSays('Google demande une nouvelle connexion : touche « Connecter Google ».');}
});
$('googleConnect').onclick=()=>run(async()=>{
  const client=$('googleClient').value.trim();
  googleKeeper.stop();googleSession=null;archiveCache=null;googleSays('Connexion en cours…');
  try{
    const session=await connectDrive(api,client,firefox);
    googleSession=session;
    try{googleAccount=await driveAccount(session);}catch{googleAccount='';}
    await api.storage.local.set({googleClient:client,googleAccount,googleKeep:true});googleKeeper.watch(session);
    googleSays('Connecté à Google. La connexion se renouvelle seule.');
    status('Google est connecté.');
    try{await refreshToday();}catch(e){$('todaySummary').textContent='Liste non actualisée : '+e.message;}
  }catch(e){googleSays('Non connecté. Si cela recommence, vérifie les réglages techniques ci-dessous.');throw e;}
});
$('googleDisconnect').onclick=()=>run(async()=>{
  googleKeeper.stop();googleAccount='';await api.storage.local.remove(['googleAccount','googleKeep']);
  const old=googleSession;googleSession=null;archiveCache=null;googleSays('Déconnecté. Les fiches déjà importées restent dans Lucie.');
  await revokeDrive(old);status('Connexion Google fermée.');
});
async function importLink(url){
  if(!canLeave())return;
  const imported=await importOnlineFolder(url,googleSession,toDataURL,text=>status(text));
  const existing=records.find(r=>normalizeNumber(r.article)&&normalizeNumber(r.article)===normalizeNumber(imported.article));
  if(existing&&!confirm('Cet article est déjà dans Lucie. Remplacer sa copie locale par la version du dossier Drive ?')){status('Import annulé.');return;}
  const item={...imported,stockTracked:Boolean(existing?.stockTracked),id:existing?.id||crypto.randomUUID(),updated:new Date().toISOString()};
  await db.save(item);await clearDraft(item.id);await api.storage.local.set({onlineFolder:url});await reload();show(item);
  status(`${item.photos.length} photo(s), titre et description récupérés directement depuis Drive. ${item.price?'Vérifie la fiche puis ouvre une nouvelle annonce.':'Ajoute le prix avant de préremplir.'} Aucun brouillon encore enregistré sur Vinted.`);
}
$('onlineImport').onclick=()=>run(()=>importLink($('onlineFolder').value.trim()));

const rootSetting=await api.storage.local.get('driveRoot');
$('driveRoot').value=rootSetting.driveRoot||'https://drive.google.com/drive/folders/1fmCcOV4MBvTf7NIOak2nFdEyC-O3fL7W';
let stock=[],stopBulk=false;
const stockKey=r=>normalizeNumber(r.article);
// Les ventes normales sont seulement comptées ; ce qui demande une action est listé avec sa raison.
function renderBlocked(blocked=[]){const other=blocked.filter(b=>b.reason!=='vendu'),sold=blocked.length-other.length;$('stockBlocked').hidden=!blocked.length;$('stockBlockedTitle').textContent=`Articles bloqués : ${sold} vendus, ${other.length} à regarder`;$('stockBlockedList').replaceChildren(...other.map(b=>el('li',`${b.number?'N° '+b.number:b.name} · ${b.reason}`)));}
async function syncStock(){stock=[];renderBlocked();$('stockSummary').textContent='Vérification en cours…';try{const result=await listAvailableStock($('driveRoot').value.trim(),googleSession);stock=result.available;renderBlocked(result.blocked);$('stockSummary').textContent=`${stock.length} disponibles · ${result.excluded} exclus ou incertains · ${new Date().toLocaleTimeString('fr-FR')}`;return result;}catch(e){$('stockSummary').textContent='Contrôle impossible : aucun import groupé autorisé.';throw e;}}
$('stockSync').onclick=()=>run(async()=>{await syncStock();status('Stock vérifié. Rien n’a été importé.');});
async function saveStockArticle(entry){const archive=archiveCache??(archiveCache=await readArchive(googleSession));const imported=await importOnlineFolder(entry.url,googleSession,toDataURL,t=>status(`n° ${entry.number} · ${t}`),fetch,{entry,archive});if(stockKey(imported)!==entry.number)throw new Error('Le numéro écrit dans la fiche n’est pas celui du dossier.');const {rows,reasons}=await readStockRows(googleSession);if(rows.get(entry.number)!==true)throw Error('Bloqué par le suivi : '+(reasons.get(entry.number)||'numéro absent')+'.');const item={...imported,stockTracked:true,id:crypto.randomUUID(),updated:new Date().toISOString()};if(records.some(r=>stockKey(r)===entry.number))return null;await db.save(item);records.push(db.summary(item));return item;}
$('stockStop').onclick=()=>{stopBulk=true;$('stockStop').textContent='Arrêt demandé…';};
$('stockBulk').onclick=()=>run(async()=>{if(!canLeave())return;await syncStock();const pending=stock.filter(e=>!records.some(r=>stockKey(r)===e.number));if(!pending.length){status('Aucune nouvelle fiche à importer.');return;}if(!confirm(`Importer ${pending.length} fiches au maximum dans Lucie ? Les copies locales existantes sont conservées. Aucune annonce Vinted ni donnée Drive ne sera modifiée.`))return;stopBulk=false;$('stockReport').textContent='';$('stockStop').hidden=false;$('stockStop').textContent='Arrêter après cet article';let added=0,failed=0,review=0,checked=0;const errors=[];try{for(const entry of pending){if(stopBulk)break;checked++;try{const item=await saveStockArticle(entry);if(item){added++;if(item.reviewRequired)review++;}}catch(e){failed++;errors.push(`n° ${entry.number} : ${e.message}`);if(/expir|session|quota|accès refusé/i.test(e.message))stopBulk=true;}$('stockReport').textContent=`${checked}/${pending.length} traités · ${added} importés (dont ${review} à relire) · ${failed} erreurs\n`+errors.join('\n');}}finally{$('stockStop').hidden=true;await reload();if(current&&!dirty){const r=records.find(r=>r.id===current.id);if(r)await openSaved(r.id);}status(`${added} importés (dont ${review} à relire) · ${failed} erreurs · ${pending.length-checked} non traités. Aucun fichier Drive modifié.`);}});
$('localFilter').onchange=renderList;
const appearance=await api.storage.local.get(['lucieDark','lucieHistory']);if(appearance.lucieDark&&UI.theme()==='auto'){UI.setTheme('dark');await api.storage.local.remove('lucieDark');}
history=Array.isArray(appearance.lucieHistory)?appearance.lucieHistory:[];renderHistory();renderToday();
$('themeChoice').value=UI.theme();$('themeChoice').onchange=()=>UI.setTheme($('themeChoice').value);
$('version').textContent=api.runtime?.getManifest?.().version||'';
const runOffers=(action,quiet)=>runIn(['offres'],action,quiet),runVinted=(action,quiet)=>runIn(['fiche','offres'],action,quiet);
messaging=await mountMessaging({api,$,el,run:runOffers,runVinted,status,picture,fiches:()=>db.summaries(),fiche:ficheFor,photo:fetchPhoto,badge:n=>{$('offersCount').textContent=String(n);$('offersCount').hidden=!n;},sheet:()=>({rows:todayData?.rows||[],follow,at:todayFresh?new Date(todayData.at).getTime():NaN,refresh:refreshToday})}).catch(e=>{$('messageSummary').textContent='Offres indisponibles : '+e.message;});
if(googleSettings.googleKeep&&googleSettings.googleClient&&await googleKeeper.restore())await refreshToday().catch(e=>{$('todaySummary').textContent='Liste non actualisée : '+e.message;});
// Le suivi est relu de temps en temps tant que le panneau reste ouvert ; les résumés manquants se complètent sans bruit.
setInterval(()=>{if(document.visibilityState==='visible'&&googleSession?.expiresAt>Date.now()&&!active.size)refreshToday().catch(()=>{});},9e5);
if(await db.refreshSummaries().catch(()=>0)){await reload();renderToday();}
