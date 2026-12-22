import {listAvailableStock,readStockRows,normalizeNumber} from './stock.mjs';
import {DEFAULTS,GROUPS,readToday,buildTasks,splitTasks,relistCheck,rowLink,serialOf} from './today.mjs';
import {readArchive} from './legacy.mjs';
import {searchArticle} from './drive-search.mjs';
import {oauthRedirect,connectDrive,revokeDrive,importOnlineFolder} from './drive-online.mjs';
import {renewDrive,driveAccount,keepAlive} from './google-session.mjs';
import {mountMessaging} from './messaging-panel.mjs';
import {importArticleFolder} from './drive-import.mjs';
import * as db from './db.mjs';
import {MAX_PHOTOS,MAX_PHOTO_BYTES,vintedURL,imageURL,driveURL,priceNumber,cleanText,fromCSV,validateRecord} from './core.mjs';
const api=globalThis.browser||chrome, $=id=>document.getElementById(id);
let records=[],current=null,dirty=false,busy=false,tabRequest=0,draftTimer=null,history=[];
const labels={category:'Catégorie',brand:'Marque',size:'Taille',condition:'État',color:'Couleur',material:'Matière',package:'Colis'};
function status(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error);}
function el(tag,text,className){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;}
async function run(action){if(busy)return;busy=true;document.querySelectorAll('button:not(#stockStop)').forEach(b=>b.disabled=true);try{await action();}catch(e){status(e.message||String(e),true);}finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);}}
function draftKey(id){return 'lucie-draft-'+id;}
async function clearDraft(id){if(draftTimer){clearTimeout(draftTimer);draftTimer=null;}if(id)await api.storage.local.remove(draftKey(id));}
function canLeave(){if(!dirty)return true;if(!confirm('Cette fiche contient des changements non enregistrés. Les abandonner ?'))return false;clearDraft(current?.id).catch(()=>{});return true;}
function scheduleDraft(){if(!current)return;clearTimeout(draftTimer);const id=current.id,values={};for(const k of ['article','title','description','price','drive'])values[k]=$(k).value;draftTimer=setTimeout(()=>{draftTimer=null;api.storage.local.set({[draftKey(id)]:values}).then(()=>{if(current?.id===id&&dirty)$('draftHint').textContent='Brouillon texte récupérable · enregistre la fiche pour conserver les photos.';}).catch(()=>{if(current?.id===id)$('draftHint').textContent='Sauvegarde du brouillon indisponible : enregistre la fiche.';});},250);}
async function openSaved(id){const r=await db.get(id);if(!r)throw Error('Fiche locale introuvable.');show(r);const saved=await api.storage.local.get(draftKey(id));const d=saved[draftKey(id)];if(d&&current?.id===id){for(const k of ['article','title','description','price','drive'])if(typeof d[k]==='string'&&!(k==='article'&&r.stockTracked))$(k).value=d[k];dirty=true;$('draftHint').textContent='Brouillon texte récupéré · enregistre la fiche après vérification.';}}
async function reload(){records=(await db.summaries()).sort((a,b)=>(b.updated||'').localeCompare(a.updated||''));renderList();}
function renderList(){
  $('count').textContent=String(records.length);$('list').replaceChildren();const q=$('search').value.toLocaleLowerCase('fr');
  const filtered=records.filter(r=>`${r.article} ${r.title} ${r.details?.brand||''}`.toLocaleLowerCase('fr').includes(q)&&(!$('localFilter').value||($('localFilter').value==='review'?r.reviewRequired:r.status===$('localFilter').value)));
  $('recordPicker').replaceChildren();const placeholder=el('option','Choisir une fiche…');placeholder.value='';$('recordPicker').append(placeholder);
  for(const r of filtered){
    const option=el('option',(r.reviewRequired?'⚠ ':'')+(r.article?'N° '+r.article+' · ':'')+r.title);option.value=r.id;$('recordPicker').append(option);
    const b=el('button',undefined,'card'+(r.id===current?.id?' active':''));b.type='button';
    b.append(el('strong',(r.article?'N° '+r.article+' · ':'')+r.title),el('span',`${r.status} · ${r.photoCount} photo(s)`));
    b.onclick=()=>{if(!busy&&canLeave())run(()=>openSaved(r.id));};$('list').append(b);
  }
  $('recordPicker').value=current?.id||'';
  if(!records.length)$('list').append(el('p','Aucune annonce sauvegardée.','muted'));
}
function show(r){
  current=structuredClone(r);dirty=false;$('draftHint').textContent='Fiche enregistrée.';$('transferReport').replaceChildren();$('empty').hidden=true;$('editor').hidden=false;
  for(const id of ['article','title','description','price','drive'])$(id).value=r[id]||'';
  $('article').readOnly=Boolean(r.stockTracked);$('legacyReview').checked=false;$('legacyReviewPanel').hidden=!r.reviewRequired;$('reviewNote').textContent=r.reviewNote||'Contrôle les informations et les photos importées avant de transférer.';$('overwrite').checked=false;$('savedState').textContent=r.status;renderPhotos();renderDetails();renderList();
}
function renderPhotos(){
  $('photoCount').textContent=`(${current.photos.length}/${MAX_PHOTOS})`;$('gallery').replaceChildren();
  current.photos.forEach((p,i)=>{
    const card=el('div',undefined,'photo'), img=el('img');img.src=p.data;img.alt=i===0?'Photo de couverture':'Photo '+(i+1);
    const row=el('div',undefined,'row');
    for(const [text,fn] of [['←',()=>movePhoto(i,-1)],['→',()=>movePhoto(i,1)],['×',()=>{current.photos.splice(i,1);dirty=true;$('legacyReview').checked=false;renderPhotos();}]]){
      const b=el('button',text,'secondary');b.type='button';b.setAttribute('aria-label',text==='×'?'Retirer la photo '+(i+1):'Déplacer la photo '+(i+1)+(text==='←'?' vers le début':' vers la fin'));b.onclick=fn;row.append(b);
    }
    card.append(img,row);$('gallery').append(card);
  });
}
function movePhoto(i,d){const j=i+d;if(j<0||j>=current.photos.length)return;[current.photos[i],current.photos[j]]=[current.photos[j],current.photos[i]];dirty=true;$('legacyReview').checked=false;renderPhotos();}
function renderDetails(){
  $('details').replaceChildren();
  for(const [k,label]of Object.entries(labels)){
    let value=current.details[k]||'À compléter';
    if(k==='package'&&value.startsWith('package_type_selector_'))value=({'1':'Petit','2':'Moyen','3':'Grand','8':'Volumineux et lourd'})[value.split('_').at(-1)]||value;
    $('details').append(el('dt',label),el('dd',value));
  }
}
function formRecord(){
  const r={...current};for(const id of ['article','title','description','price','drive'])r[id]=$(id).value.trim();
  if(r.drive&&!driveURL(r.drive))throw new Error('Le lien photos doit être un lien https://drive.google.com/.');
  if(!r.title)throw new Error('Ajoute un titre.');
  r.updated=new Date().toISOString();return {...r,...validateRecord(r)};
}
async function persist(){const r=formRecord();await db.save(r);await clearDraft(r.id);current=r;dirty=false;$('draftHint').textContent='Fiche enregistrée.';await reload();$('savedState').textContent=r.status;return r;}
async function tabs(preferred){
  const seq=++tabRequest,previous=Number($('target').value),list=(await api.tabs.query({url:'https://www.vinted.fr/*',currentWindow:true})).sort((a,b)=>(b.lastAccessed||0)-(a.lastAccessed||0));
  if(seq!==tabRequest)return list;
  const active=list.find(t=>t.active),choice=preferred||($('followTab').checked?active?.id:previous);
  $('target').replaceChildren();for(const t of list){const o=el('option',t.title||t.url);o.value=String(t.id);$('target').append(o);}
  if(list.some(t=>t.id===choice))$('target').value=String(choice);
  else{const o=el('option',list.length?'Choisis un onglet Vinted ci-dessus':'Aucun onglet Vinted ouvert');o.value='';$('target').prepend(o);$('target').value='';}return list;
}
async function callPage(op,data,tabId=Number($('target').value)){
  if(!tabId)throw new Error('Ouvre Vinted dans cette fenêtre ou sélectionne son onglet dans la liste.');
  const t=await api.tabs.get(tabId);if(!vintedURL(t.url))throw new Error('Choisis le formulaire « Modifier » ou une nouvelle annonce Vinted.');
  await api.scripting.executeScript({target:{tabId},files:['dom.js']});
  const result=await api.scripting.executeScript({target:{tabId},func:async(op,data)=>{try{return {ok:true,data:await globalThis.LucieRepost[op](data)};}catch(e){return {ok:false,error:e.message};}},args:[op,data??null]});
  const r=result[0]?.result;if(!r?.ok)throw new Error(r?.error||'Le formulaire a changé ou n’est pas chargé.');return r.data;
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
  if(!canLeave())return;status('Lecture du formulaire affiché…');const snap=await callPage('capture');
  if(!snap.title.trim())throw new Error('Cette annonce n’a pas de titre.');
  if(!snap.photoURLs.length||snap.photoURLs.length>MAX_PHOTOS)throw new Error('Photos non détectées ou trop nombreuses. Attends leur chargement ; sinon importe le texte et ajoute les photos depuis ton ordinateur.');
  const photos=[];for(let i=0;i<snap.photoURLs.length;i++){status(`Sauvegarde de la photo ${i+1}/${snap.photoURLs.length}…`);photos.push(await fetchPhoto(snap.photoURLs[i],i));}
  const previous=records.find(r=>r.source===snap.source);
  if(previous&&!confirm('Cette annonce est déjà sauvegardée. Remplacer sa copie locale par la version affichée sur Vinted ?'))return;
  const r={...validateRecord({...snap,photos,status:'À préparer',article:previous?.article||'',stockTracked:Boolean(previous?.stockTracked),reviewRequired:Boolean(previous?.reviewRequired),reviewNote:previous?.reviewNote||''}),id:previous?.id||crypto.randomUUID(),updated:new Date().toISOString()};
  await db.save(r);await clearDraft(r.id);await reload();show(r);status(`${photos.length} photos sauvegardées avec le texte. Indique le numéro de ton suivi, puis enregistre.`);
});
$('editor').oninput=e=>{if(['article','title','description','price','drive'].includes(e.target.id)){dirty=true;$('legacyReview').checked=false;scheduleDraft();}};
$('editor').onsubmit=e=>{e.preventDefault();run(async()=>{await persist();status('Fiche enregistrée dans ce navigateur.');});};
$('clean').onclick=()=>{$('description').value=cleanText($('description').value);$('title').value=$('title').value.replace(/\s+/g,' ').trim();dirty=true;$('legacyReview').checked=false;scheduleDraft();status('Mise en forme nettoyée. Aucun détail ajouté et aucune reformulation IA.');};
$('refresh').onclick=()=>run(async()=>{await tabs();status('Onglets actualisés. Choisis le formulaire Vinted à utiliser.');});
$('search').oninput=renderList;
$('recordPicker').onchange=()=>{const r=records.find(r=>r.id===$('recordPicker').value);if(!busy&&r&&canLeave())run(()=>openSaved(r.id));else $('recordPicker').value=current?.id||'';};
$('followTab').onchange=()=>run(()=>tabs());
// Update the target only; changing browser tabs never reads or edits an announcement.
api.tabs.onActivated.addListener(()=>{if($('followTab').checked)tabs().catch(e=>status(e.message,true));});
api.tabs.onUpdated.addListener((id,change)=>{if(change.status==='complete')tabs().catch(e=>status(e.message,true));});
api.tabs.onRemoved.addListener(()=>tabs().catch(e=>status(e.message,true)));
$('new').onclick=()=>run(async()=>{
  if(!await confirmRelist($('article').value))return;
  await persist();const t=await api.tabs.create({url:'https://www.vinted.fr/items/new',active:true});await tabs(t.id);
  status('Nouvelle annonce ouverte à côté de Lucie. Après son chargement, clique sur « Préremplir ».');
});
$('fill').onclick=()=>run(async()=>{
  const targetId=Number($('target').value);
  if(current?.reviewRequired&&!$('legacyReview').checked)throw Error('Valide la vérification des informations et des photos de cette fiche avant de transférer.');
  const checkedNumber=normalizeNumber($('article').value);if(current?.stockTracked||(checkedNumber&&googleSession?.expiresAt>Date.now())){const {rows,reasons}=await readStockRows(googleSession);if((current?.stockTracked||rows.has(checkedNumber))&&rows.get(checkedNumber)!==true)throw Error(`Transfert bloqué, article #${checkedNumber} : ${reasons.get(checkedNumber)||'absent du tableau de suivi'}.`);}
  const r=await persist(),price=priceNumber(r.price);
  if(!r.description.trim())throw new Error('Complète la description avant de préremplir.');
  if(!r.photos.length)throw new Error('Ajoute d’abord les photos.');
  status('Préremplissage en cours…');const result=await callPage('fill',{title:r.title,description:r.description,price,photos:r.photos,details:r.details,overwrite:$('overwrite').checked},targetId);
  r.status=result.complete?'Prérempli':'À préparer';r.updated=new Date().toISOString();await db.save(r);current=r;await reload();$('savedState').textContent=r.status;
  $('transferReport').replaceChildren();
  for(const check of result.checks)$('transferReport').append(el('li',(check.ok?'✓ ':'⚠ ')+check.label+' : '+check.message));
  status((result.complete?'Transfert vérifié.':'Transfert à compléter : consulte le contrôle ci-dessous.')+' Aucune annonce publiée ni aucun brouillon enregistré automatiquement.');
});
$('addPhotos').onclick=()=>$('photoFile').click();
$('photoFile').onchange=()=>run(async()=>{
  const files=[...$('photoFile').files];$('photoFile').value='';
  if(current.photos.length+files.length>MAX_PHOTOS)throw new Error('20 photos maximum. Retire quelques photos avant d’en ajouter.');
  const additions=[];for(const f of files){if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>MAX_PHOTO_BYTES)throw new Error('Photos JPG, PNG ou WebP, 12 Mo maximum chacune.');additions.push({name:f.name,data:await toDataURL(f)});}
  const merged=[...current.photos,...additions];validateRecord({...current,photos:merged});current.photos=merged;dirty=true;$('legacyReview').checked=false;renderPhotos();status('Photos ajoutées à la fiche. Enregistre pour les conserver.');
});
$('openDrive').onclick=()=>run(async()=>{const u=$('drive').value.trim();if(!driveURL(u))throw new Error('Ajoute d’abord un lien de dossier Drive valide.');await api.tabs.create({url:u});});
$('original').onclick=()=>run(async()=>{if(!vintedURL(current.source))throw new Error('Cette fiche n’a pas de lien source Vinted.');await api.tabs.create({url:current.source});});
$('sheet').onclick=()=>api.tabs.create({url:'https://docs.google.com/spreadsheets/d/1KZrlg6nCGEzTm616shZ-q1CU4Zqb6Vyv1-h0toiKMDM/edit'});
$('mark').onclick=()=>run(async()=>{if(!confirm('As-tu terminé la publication toi-même sur Vinted ? Ce statut concerne uniquement Lucie.'))return;const r=await persist();r.status='Publié manuellement';await db.save(r);await logPublication(r);await reload();show(r);status('Marqué publié dans Lucie. Le suivi Sheets n’a pas été modifié.');});
$('delete').onclick=()=>run(async()=>{if(!confirm('Effacer cette copie locale et ses photos ? L’annonce Vinted et les fichiers Drive restent inchangés. Exporte la fiche avant si tu veux la conserver.'))return;await db.remove(current.id);await clearDraft(current.id);current=null;dirty=false;$('editor').hidden=true;$('empty').hidden=false;await reload();status('Copie locale effacée.');});
async function logPublication(r){history.unshift({article:r.article,title:r.title,price:r.price,at:new Date().toISOString()});history=history.slice(0,500);try{await api.storage.local.set({lucieHistory:history});}catch{}renderHistory();renderToday();}
function renderHistory(){const box=$('historyList');box.replaceChildren();if(!history.length){box.append(el('p','Aucune publication confirmée dans cette installation.','muted'));return;}for(const item of history.slice(0,30)){const row=el('div',undefined,'history-entry'),left=el('div'),right=el('span',item.price?item.price.replace('.',',')+' €':'Prix non renseigné');left.append(el('strong',(item.article?'#'+item.article+' · ':'')+item.title),el('span',new Date(item.at).toLocaleString('fr-FR')));row.append(left,right);box.append(row);}}
function download(records,name){const blob=new Blob([JSON.stringify({format:'lucie-republication',version:1,exported:new Date().toISOString(),records},null,2)],{type:'application/json'});const u=URL.createObjectURL(blob),a=el('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);}
$('export').onclick=()=>run(async()=>{const r=await persist();download([r],`Lucie-article-${r.article||'sans-numero'}.json`);status('Sauvegarde exportée avec les photos.');});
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
  dirty=false;await reload();const selected=records.find(r=>r.id===current?.id)||records[0];if(selected)await openSaved(selected.id);
  status(`${added} fiche(s) importée(s), ${skipped} doublon(s) ignoré(s). Les photos d’un CSV sont à joindre depuis ton ordinateur ; les sauvegardes JSON les contiennent.`);
});
window.addEventListener('beforeunload',e=>{if(dirty||busy){e.preventDefault();e.returnValue='';}});
await run(async()=>{await reload();await tabs();});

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

let googleSession=null;
const todayStore=await api.storage.local.get(['lucieToday','lucieTodayMarks','lucieTodaySettings']);
let todayData=Array.isArray(todayStore.lucieToday?.rows)?todayStore.lucieToday:null,todayMarks=todayStore.lucieTodayMarks||{},todayFresh=false;
const todayChoices=todayStore.lucieTodaySettings||{},expanded=new Set();
const todaySerial=()=>serialOf(new Date());
const todaySettings=()=>{const base={...DEFAULTS,relistDays:todayData?.sheetDays??DEFAULTS.relistDays};return {...base,...todayChoices};};
const todayContext=()=>({today:todaySerial(),settings:todaySettings(),history});
async function refreshToday(){
  $('todaySummary').textContent='Lecture du suivi…';
  try{const data=await readToday(googleSession);todayData={...data,at:new Date().toISOString()};todayFresh=true;await api.storage.local.set({lucieToday:todayData});}
  finally{renderToday();}
}
async function markToday(key,mark){if(mark)todayMarks[key]=mark;else delete todayMarks[key];await api.storage.local.set({lucieTodayMarks:todayMarks});renderToday();}
function todayItem(task,hidden){
  const item=el('li'),row=el('div',undefined,'row'),add=(text,label,action)=>{const b=el('button',text,'secondary small');b.type='button';b.title=label;b.setAttribute('aria-label',label+' : article '+task.number);b.onclick=()=>run(action);row.append(b);};
  item.append(el('strong',`#${task.number}${task.name?' · '+task.name:''}`),el('p',task.text));
  if(hidden)add('Remettre dans la liste','Remettre dans la liste',()=>markToday(task.key));
  else{
    if(task.prepare)add('Fiche','Ouvrir la fiche',()=>prepareToday(task));
    add('Suivi','Voir dans le suivi',()=>api.tabs.create({url:rowLink(task.line)}));
    add('Fait','Fait',async()=>{await markToday(task.key,{state:'done',at:todaySerial()});status('Ligne masquée dans Lucie. Pense à mettre ton suivi à jour : Lucie ne le modifie pas.');});
    add('+7 jours','Reporter de 7 jours',async()=>{await markToday(task.key,{state:'later',until:todaySerial()+7,at:todaySerial()});status('Ligne reportée de 7 jours.');});
  }
  item.append(row);return item;
}
function renderToday(){
  const settings=todaySettings(),defaults={...DEFAULTS,relistDays:todayData?.sheetDays??DEFAULTS.relistDays};
  for(const [id,key] of [['todayDays','relistDays'],['todayMargin','margin'],['todayCash','cashDays']]){$(id).placeholder=String(defaults[key]);$(id).value=todayChoices[key]??'';}
  $('todayList').replaceChildren();$('todayHidden').hidden=true;if(!todayData)return;
  const {visible,hidden}=splitTasks(buildTasks(todayData.rows,todayContext()),todayMarks,todaySerial());
  $('todaySummary').textContent=(visible.length?`${visible.length} à faire`:'Rien à faire')+` · suivi lu le ${new Date(todayData.at).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}`+(todayFresh?'':' · peut avoir changé, connecte Google pour actualiser')+` · invendu après ${settings.relistDays} jours`;
  for(const [group,title] of GROUPS){
    const tasks=visible.filter(t=>t.group===group);if(!tasks.length)continue;
    const list=el('ul',undefined,'today-items');list.append(...(expanded.has(group)?tasks:tasks.slice(0,5)).map(t=>todayItem(t)));
    $('todayList').append(el('h3',`${title} (${tasks.length})`),list);
    if(tasks.length>5){const b=el('button',expanded.has(group)?'Réduire':`Tout voir (${tasks.length})`,'secondary small');b.type='button';b.onclick=()=>{if(!expanded.delete(group))expanded.add(group);renderToday();};$('todayList').append(b);}
  }
  $('todayHidden').hidden=!hidden.length;$('todayHiddenTitle').textContent=`Lignes masquées ou reportées (${hidden.length})`;$('todayHiddenList').replaceChildren(...hidden.map(t=>todayItem(t,true)));
}
// Une ligne ancienne est toujours revérifiée dans le suivi avant de préparer l’article.
async function prepareToday(task){
  if(!canLeave())return;await refreshToday();
  const fresh=buildTasks(todayData.rows,todayContext()).find(t=>t.key===task.key);
  if(!fresh?.prepare)throw Error(`L’article #${task.number} n’est plus à proposer : ton suivi a changé.`);
  const saved=records.find(r=>normalizeNumber(r.article)===task.number);
  if(saved){await openSaved(saved.id);$('editor').scrollIntoView();status(`Fiche #${task.number} ouverte. ${fresh.text}`);return;}
  dirty=false;$('driveNumber').value=task.number;const found=await findArticle();$('drivePanel').scrollIntoView();
  if(found===1)status(`Dossier #${task.number} trouvé. Clique sur « Récupérer les textes et photos ». ${fresh.text}`);
}
async function confirmRelist(value){
  const number=normalizeNumber(value);if(!number)return true;
  if(googleSession?.expiresAt>Date.now())await refreshToday();
  const row=todayData?.rows.find(r=>r.number===number),check=relistCheck(row,number,todayContext());
  if(check.blocked)throw Error(`Nouvelle annonce bloquée, article #${number} : ${check.blocked}.${todayFresh?'':' Connecte Google si ton suivi a changé.'}`);
  return !check.warnings.length||confirm(`Article #${number}\n\n${check.warnings.join('\n\n')}\n\nOuvrir une nouvelle annonce ?`);
}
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
const googleKeeper=keepAlive({
  renew:()=>renewDrive(api,$('googleClient').value.trim(),{account:googleAccount,firefox}),
  onSession:session=>{googleSession=session;$('googleState').textContent='Connecté à Google Drive. La connexion se renouvelle seule.';},
  onLost:()=>{googleSession=null;$('googleState').textContent='Google demande une nouvelle connexion : clique sur « Connecter Google Drive ».';}
});
$('googleConnect').onclick=()=>run(async()=>{
  const client=$('googleClient').value.trim();
  googleKeeper.stop();googleSession=null;archiveCache=null;$('googleState').textContent='Connexion en cours…';
  try{
    const session=await connectDrive(api,client,firefox);
    googleSession=session;
    try{googleAccount=await driveAccount(session);}catch{googleAccount='';}
    await api.storage.local.set({googleClient:client,googleAccount,googleKeep:true});googleKeeper.watch(session);
    $('googleState').textContent='Connecté à Google Drive. Tu peux récupérer un article.';
    status('Connexion Google autorisée. Colle le lien du dossier puis clique sur « Récupérer cet article depuis Drive ».');
    try{await refreshToday();}catch(e){$('todaySummary').textContent='Liste non actualisée : '+e.message;}
  }catch(e){$('googleState').textContent='Non connecté. Vérifie le client OAuth et son adresse de retour.';throw e;}
});
$('googleDisconnect').onclick=()=>run(async()=>{
  googleKeeper.stop();googleAccount='';await api.storage.local.remove(['googleAccount','googleKeep']);
  const old=googleSession;googleSession=null;archiveCache=null;$('googleState').textContent='Déconnecté. Les fiches déjà importées restent dans Lucie.';
  await revokeDrive(old);status('Connexion Google fermée.');
});
$('onlineImport').onclick=()=>run(async()=>{
  if(!canLeave())return;
  const url=$('onlineFolder').value.trim();
  const imported=await importOnlineFolder(url,googleSession,toDataURL,text=>status(text));
  const existing=records.find(r=>normalizeNumber(r.article)&&normalizeNumber(r.article)===normalizeNumber(imported.article));
  if(existing&&!confirm('Cet article est déjà dans Lucie. Remplacer sa copie locale par la version du dossier Drive ?')){status('Import annulé.');return;}
  const item={...imported,stockTracked:Boolean(existing?.stockTracked),id:existing?.id||crypto.randomUUID(),updated:new Date().toISOString()};
  await db.save(item);await clearDraft(item.id);await api.storage.local.set({onlineFolder:url});await reload();show(item);
  status(`${item.photos.length} photo(s), titre et description récupérés directement depuis Drive. ${item.price?'Vérifie la fiche puis ouvre une nouvelle annonce.':'Ajoute le prix avant de préremplir.'} Aucun brouillon encore enregistré sur Vinted.`);
});

const rootSetting=await api.storage.local.get('driveRoot');
$('driveRoot').value=rootSetting.driveRoot||'https://drive.google.com/drive/folders/1fmCcOV4MBvTf7NIOak2nFdEyC-O3fL7W';
async function findArticle(){
  $('driveMatches').replaceChildren();$('onlineFolder').value='';status('Recherche du dossier par numéro…');
  const root=$('driveRoot').value.trim(),matches=await searchArticle(root,$('driveNumber').value,googleSession);
  await api.storage.local.set({driveRoot:root});
  const placeholder=el('option',matches.length?'Choisis le dossier…':'Aucun dossier correspondant');placeholder.value='';$('driveMatches').append(placeholder);
  for(const m of matches){const o=el('option',m.name);o.value='https://drive.google.com/drive/folders/'+m.id;$('driveMatches').append(o);}
  if(matches.length===1){$('driveMatches').value='https://drive.google.com/drive/folders/'+matches[0].id;$('onlineFolder').value=$('driveMatches').value;}
  status(matches.length===1?'Dossier trouvé. Clique sur « Récupérer les textes et photos ».':matches.length?'Plusieurs dossiers correspondent : choisis le bon avant de récupérer.':'Aucun dossier trouvé parmi les sous-dossiers directs. Tu peux toujours coller son lien.');
  return matches.length;
}
$('findArticle').onclick=()=>run(findArticle);
$('driveMatches').onchange=()=>{if($('driveMatches').value)$('onlineFolder').value=$('driveMatches').value;};

let stock=[],stopBulk=false,archiveCache=null;
const stockKey=r=>normalizeNumber(r.article);
function renderStock(){const q=$('stockFilter').value.toLocaleLowerCase('fr').trim(),previous=$('stockPicker').value;$('stockPicker').replaceChildren();const blank=el('option','Choisir un article disponible…');blank.value='';$('stockPicker').append(blank);for(const r of stock.filter(r=>`${r.number} ${r.name}`.toLocaleLowerCase('fr').includes(q))){const o=el('option',`#${r.number} · ${r.name}`);o.value=r.id;$('stockPicker').append(o);}if([...$('stockPicker').options].some(o=>o.value===previous))$('stockPicker').value=previous;}
// Les ventes normales sont seulement comptées ; ce qui demande une action est listé avec sa raison.
function renderBlocked(blocked=[]){const other=blocked.filter(b=>b.reason!=='vendu'),sold=blocked.length-other.length;$('stockBlocked').hidden=!blocked.length;$('stockBlockedTitle').textContent=`Articles bloqués : ${sold} vendus, ${other.length} à regarder`;$('stockBlockedList').replaceChildren(...other.map(b=>el('li',`${b.number?'#'+b.number:b.name} · ${b.reason}`)));}
async function syncStock(){stock=[];renderStock();renderBlocked();$('stockSummary').textContent='Vérification en cours…';try{const result=await listAvailableStock($('driveRoot').value.trim(),googleSession);stock=result.available;renderBlocked(result.blocked);$('stockSummary').textContent=`${stock.length} disponibles · ${result.excluded} exclus ou incertains · ${new Date().toLocaleTimeString('fr-FR')}`;renderStock();return result;}catch(e){$('stockSummary').textContent='Contrôle impossible : aucun import groupé autorisé.';throw e;}}
$('stockSync').onclick=()=>run(async()=>{await syncStock();status('Stock synchronisé. Choisis une fiche ou lance un import groupé.');});
$('stockFilter').oninput=renderStock;
async function saveStockArticle(entry){const archive=archiveCache??(archiveCache=await readArchive(googleSession));const imported=await importOnlineFolder(entry.url,googleSession,toDataURL,t=>status(`#${entry.number} · ${t}`),fetch,{entry,archive});if(stockKey(imported)!==entry.number)throw new Error('Numéro JSON différent du dossier.');const {rows,reasons}=await readStockRows(googleSession);if(rows.get(entry.number)!==true)throw Error('Bloqué par le suivi : '+(reasons.get(entry.number)||'numéro absent')+'.');const item={...imported,stockTracked:true,id:crypto.randomUUID(),updated:new Date().toISOString()};if(records.some(r=>stockKey(r)===entry.number))return null;await db.save(item);records.push(db.summary(item));return item;}
$('stockOpen').onclick=()=>run(async()=>{if(!canLeave())return;const wanted=$('stockPicker').value;if(!wanted)throw new Error('Choisis un article.');await syncStock();const entry=stock.find(r=>r.id===wanted);if(!entry)throw new Error('Article désormais exclu du stock : voir la liste des articles bloqués.');const existing=records.find(r=>stockKey(r)===entry.number);if(existing){const r=await db.get(existing.id);if(!r)throw Error('Fiche locale introuvable.');if(!r.stockTracked){r.stockTracked=true;await db.save(r);await reload();}await openSaved(r.id);status('Copie locale existante ouverte, sans écrasement.');return;}const item=await saveStockArticle(entry);await reload();if(item)show(item);status(item?.reviewRequired?'Fiche provisoire importée : vérifie les textes, mesures et photos avant le transfert.':'Fiche importée, vérifie les détails avant transfert.');});
$('stockStop').onclick=()=>{stopBulk=true;$('stockStop').textContent='Arrêt demandé…';};
$('stockBulk').onclick=()=>run(async()=>{if(!canLeave())return;await syncStock();const pending=stock.filter(e=>!records.some(r=>stockKey(r)===e.number));if(!pending.length){status('Aucune nouvelle fiche à importer.');return;}if(!confirm(`Importer ${pending.length} fiches au maximum dans Lucie ? Les copies locales existantes sont conservées. Aucune annonce Vinted ni donnée Drive ne sera modifiée.`))return;stopBulk=false;$('stockReport').textContent='';$('stockStop').hidden=false;$('stockStop').textContent='Arrêter après cet article';let added=0,failed=0,review=0,checked=0;const errors=[];try{for(const entry of pending){if(stopBulk)break;checked++;try{const item=await saveStockArticle(entry);if(item){added++;if(item.reviewRequired)review++;}}catch(e){failed++;errors.push(`#${entry.number} : ${e.message}`);if(/expir|session|quota|accès refusé/i.test(e.message))stopBulk=true;}$('stockReport').textContent=`${checked}/${pending.length} traités · ${added} importés (dont ${review} à relire) · ${failed} erreurs\n`+errors.join('\n');}}finally{$('stockStop').hidden=true;await reload();if(current&&!dirty){const r=records.find(r=>r.id===current.id);if(r)await openSaved(r.id);}status(`${added} importés (dont ${review} à relire) · ${failed} erreurs · ${pending.length-checked} non traités. Aucun fichier Drive modifié.`);}});
$('localFilter').onchange=renderList;
async function navigateRecord(d){if(!canLeave())return;const ids=[...$('recordPicker').options].map(o=>o.value).filter(Boolean);if(!ids.length)return;const i=ids.indexOf(current?.id);const next=i<0?0:Math.min(ids.length-1,Math.max(0,i+d));const r=records.find(r=>r.id===ids[next]);if(r)await openSaved(r.id);}
$('prevRecord').onclick=()=>run(()=>navigateRecord(-1));$('nextRecord').onclick=()=>run(()=>navigateRecord(1));
for(const [button,field] of [['copyTitle','title'],['copyDescription','description']])$(button).onclick=()=>run(async()=>{await navigator.clipboard.writeText($(field).value);status('Texte copié.');});
const appearance=await api.storage.local.get(['lucieDark','lucieCompact','lucieHistory']);history=Array.isArray(appearance.lucieHistory)?appearance.lucieHistory:[];renderHistory();renderToday();
function setAppearance(){document.body.classList.toggle('dark',Boolean(appearance.lucieDark));document.body.classList.toggle('compact',Boolean(appearance.lucieCompact));$('themeToggle').textContent=appearance.lucieDark?'Mode clair':'Mode sombre';$('compactToggle').textContent=appearance.lucieCompact?'Mode normal':'Mode compact';}
setAppearance();$('themeToggle').onclick=async()=>{appearance.lucieDark=!appearance.lucieDark;setAppearance();await api.storage.local.set({lucieDark:appearance.lucieDark});};$('compactToggle').onclick=async()=>{appearance.lucieCompact=!appearance.lucieCompact;setAppearance();await api.storage.local.set({lucieCompact:appearance.lucieCompact});};
$('editor').addEventListener('input',e=>{if(['article','title','description','price','drive'].includes(e.target.id))$('draftHint').textContent='Modifications en cours · pense à enregistrer la fiche.';});
await mountMessaging({api,$,el,run,status,sheet:()=>({rows:todayData?.rows||[],at:todayFresh?new Date(todayData.at).getTime():NaN,refresh:refreshToday})}).catch(e=>{$('messageSummary').textContent='Offres indisponibles : '+e.message;});
if(googleSettings.googleKeep&&googleSettings.googleClient&&await googleKeeper.restore())await refreshToday().catch(e=>{$('todaySummary').textContent='Liste non actualisée : '+e.message;});
