'use strict';
(() => {
const q=id=>document.getElementById(id), C=LucieCore, UI=LucieUI;
let jobs=[], store, token='', expires=0, working=false; const thumbCache=new Map();
function openQueue(){return new Promise((resolve,reject)=>{const r=indexedDB.open('LucieStudioQueue',1);r.onupgradeneeded=()=>r.result.createObjectStore('jobs');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
// Keep the legacy queue untouched. Store new original bytes once, and only load them by request.
const stateKey='queueState';
let queueRevision=null,stateStamp=null;
const storage=C.keepOpen(()=>openQueue().then(d=>store=d),()=>store);
function transaction(mode,operation){
  return storage.use(store=>new Promise((resolve,reject)=>{
    const tx=store.transaction('jobs',mode);
    let value;
    tx.oncomplete=()=>resolve(value);
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(tx.error);
    try{operation(tx.objectStore('jobs'),result=>{value=result})}
    catch(error){tx.abort();reject(error)}
  }));
}
function applyState(state){
  if(state)state.rows=separateRows(state.rows);
  queueRevision=state?.revision??null;
  stateStamp=state?.stamp??null;
  if(!state)return;
  const byId=new Map(state.rows.map(row=>[row.id,row]));
  for(const job of jobs){
    const row=byId.get(job.id);
    if(row)Object.assign(job,row);
  }
}
const dataKey=id=>'jobData:'+id;
const headerKey=id=>'jobHeader:'+id;
const backupKey=id=>'jobBackup:'+id;
async function loadQueue(){
  const {records,state,headers}=await transaction('readonly',(s,result)=>{
    const read=s.get(stateKey);
    read.onsuccess=()=>{
      const state=read.result;
      const records=state?.layout===2&&!state.rows.some(row=>!row.stored)?null:s.get('queue');
      const headers=(state?.rows||[]).filter(row=>row.stored).map(row=>({id:row.id,request:s.get(headerKey(row.id))}));
      const requests=[...(records?[records]:[]),...headers.map(h=>h.request)];
      let remaining=requests.length;
      const finish=()=>result({records:records?.result,state,headers:headers.map(h=>h.request.result)});
      if(!remaining)finish();
      for(const request of requests)request.onsuccess=()=>{if(--remaining===0)finish()};
    };
  });
  jobs=records||[];
  normalize();
  if(state)state.rows=separateRows(state.rows);
  if(state?.layout===2){
    const byId=new Map(jobs.map(j=>[j.id,j]));
    for(const {id} of state.rows)if(!byId.has(id)){const record=legacyRecord(records,id);if(record)byId.set(id,{...record,id})}
    for(const header of headers){
      if(!header)throw Error('Un dossier local est indisponible. Recharge Lucie Studio.');
      header.data.photos=header.data.photos.map(photo=>({...photo,blob:photo.preview?new Blob([photo.preview],{type:'image/jpeg'}):null}));
      byId.set(header.id,header);
    }
    jobs=state.rows.map(row=>byId.get(row.id));
    if(jobs.some(job=>!job))throw Error('Une demande locale est indisponible. Recharge Lucie Studio.');
  }
  applyState(state);
}
async function refreshState(){
  const state=await transaction('readonly',(s,result)=>{
    const read=s.get(stateKey);
    read.onsuccess=()=>result(read.result);
  });
  if((state?.stamp??null)===stateStamp)return false;
  if((state?.revision??null)!==queueRevision)await loadQueue();
  else applyState(state);
  return true;
}
async function prepareRecord(job,data){
  const packed=await C.packData(data);
  const previews=[];
  for(const photo of data.photos){
    let preview=null;
    try{const thumb=await thumbnail(job.id+':'+previews.length,photo.blob||photo.original);if(thumb)preview=await thumb.arrayBuffer()}catch{}
    const {original,blob,...meta}=photo;
    previews.push({...meta,original:{type:(original||blob).type,size:(original||blob).size},preview});
  }
  const {photos,...fields}=data;
  const header={id:job.id,n:job.n,createdAt:job.createdAt,data:{...fields,photos:previews}};
  return {packed,header};
}
async function storeRecord(job,record,backup=null){
  const previous={data:job.data,stored:job.stored};
  job.stored=true;job.data={...record.header.data,photos:record.header.data.photos.map(p=>({...p,blob:p.preview?new Blob([p.preview],{type:'image/jpeg'}):null}))};
  try{await save(true,record,[],backup)}catch(error){Object.assign(job,previous);throw error}
}
async function fullJob(job){
  if(!job.stored){
    const records=await transaction('readonly',(s,result)=>{const r=s.get('queue');r.onsuccess=()=>result(r.result)});
    const fresh=legacyRecord(records,job.id);
    if(!fresh)throw Error('Les photos de cette demande sont indisponibles.');
    return {...job,data:fresh.data};
  }
  const data=await transaction('readonly',(s,result)=>{const r=s.get(dataKey(job.id));r.onsuccess=()=>result(r.result)});
  if(!data)throw Error('Les photos de cette demande sont indisponibles.');
  // The number can be corrected after the photos were stored: the request itself is the reference.
  return {...job,data:C.unpackData({...data,fields:{...data.fields,article:String(job.n)}})};
}
async function save(structure=false,record=null,removed=[],backup=null){
  const revision=structure?crypto.randomUUID():queueRevision;
  const state={layout:2,revision,stamp:crypto.randomUUID(),rows:jobs.map(({id,selected,link,remote,error,stored})=>({id,selected,link,remote,error,stored:!!stored}))};
  await transaction('readwrite',s=>{
    if(backup)s.put(backup,backupKey(record.header.id));
    if(record){
      if(record.packed)s.put(record.packed,dataKey(record.header.id));
      s.put(record.header,headerKey(record.header.id));
    }
    for(const job of removed){s.delete(backupKey(job.id));if(job.stored){s.delete(dataKey(job.id));s.delete(headerKey(job.id))}}
    if(structure&&!jobs.some(job=>!job.stored))s.delete('queue');
    s.put(state,stateKey);
  });
  queueRevision=revision;
  stateStamp=state.stamp;
}
// ---- Filter and search ----------------------------------------------------
// Buttons act on what is on screen: an article hidden by the filter is never sent or deleted.
let filter='all',search='';
const kindOf=j=>j.error?'retry':j.link?'sent':'todo';
const visible=j=>(filter==='all'||kindOf(j)===filter)&&(!search||String(j.n).includes(search));
// Outside the selection mode, everything that is not in Drive yet is concerned.
let selecting=false;
const chosen=j=>visible(j)&&(selecting?j.selected!==false:!j.link);
const today=()=>new Date().toDateString();
// Numbers saved today, kept apart from the queue so that cleaning sent articles does not reset the count.
function savedToday(){
  try{const day=JSON.parse(recall('lucieToday')||'null');if(day?.date===today()&&Array.isArray(day.numbers))return day.numbers}catch{}
  return [...new Set(jobs.filter(j=>new Date(j.createdAt).toDateString()===today()).map(j=>j.n))];
}
const rememberToday=numbers=>remember('lucieToday',JSON.stringify({date:today(),numbers:[...new Set(numbers)]}));
function syncFilter(){
  const count={all:jobs.length,todo:0,retry:0,sent:0};for(const j of jobs)count[kindOf(j)]++;
  q('queueFilters').hidden=!jobs.length;
  for(const el of q('queueFilters').querySelectorAll('[data-filter]')){
    el.querySelector('strong').textContent=count[el.dataset.filter];el.setAttribute('aria-pressed',String(el.dataset.filter===filter));
  }
  const n=savedToday().length;q('queueToday').textContent='article'+(n>1?'s':'')+' photographié'+(n>1?'s':'')+' aujourd’hui';
  const waiting=count.todo+count.retry,badge=q('queueBadge'),late=jobs.filter(j=>j.error);
  badge.hidden=!waiting;badge.textContent=waiting>99?'99+':waiting;badge.className=count.retry?'alert':'';
  badge.setAttribute('aria-label',waiting+' à envoyer'+(count.retry?', dont '+count.retry+' à reprendre':''));
  window.homeHint?.({today:n,todo:count.todo,retry:count.retry,ready:jobs.filter(j=>followOf(j)==='pret').length,todoPhotos:jobs.filter(j=>kindOf(j)==='todo').reduce((sum,j)=>sum+j.data.photos.length,0),
    retryText:late.length?'N° '+late.slice(0,3).map(j=>j.n).join(', ')+(late.length>3?'…':''):'',google:sessionValid()?'connected':account?'expired':'none'});
  for(const row of q('queueList').querySelectorAll('.queueRow')){const j=jobById(row.dataset.row);row.hidden=!!j&&!visible(j)}
  const shown=jobs.filter(visible);
  q('queueNoMatch').hidden=!jobs.length||!!shown.length;
  q('queueCount').textContent=(shown.length<jobs.length?shown.length+' sur ':'')+jobs.length+' demande(s) · '+shown.filter(chosen).length+' sélectionnée(s)';
  const ready=shown.filter(j=>chosen(j)&&(!j.link||j.remote)).length,held=paused()&&!transfer;
  q('driveUpload').textContent=(selecting?'Envoyer ou vérifier (':'Tout envoyer (')+ready+')';
  q('driveUpload').hidden=!!transfer||held;q('queueBar').hidden=!ready&&!transfer&&!held;
  q('transferPause').hidden=!transfer?.sending&&!held;
  q('selectBar').hidden=!selecting;q('menuScope').textContent=selecting?'Ces actions portent sur ta sélection.':'Partager, copier et ZIP portent sur les articles pas encore envoyés.';
}
function syncSelection(){
  const selected=new Set(jobs.filter(j=>j.selected!==false).map(j=>j.id));
  for(const el of q('queueList').querySelectorAll('input[type=checkbox]')){
    el.checked=selected.has(el.dataset.job);el.disabled=working;
  }
  for(const id of ['selectAll','selectNone','queueAdd','queueNext','batchZip','batchShare','batchPrompt'])q(id).disabled=working;
  // Only what touches Drive or an article being sent waits for the transfer.
  for(const id of ['removeSelected','removeSent','driveUpload','checkUpdate'])q(id).disabled=working||!!transfer;
  syncFilter();
}
// The capture already made a small view of each photo: storing an article decodes nothing again.
function thumbnail(key,blob){
  if(!thumbCache.has(key))thumbCache.set(key,Promise.resolve().then(()=>window.previewOf(blob)).then(p=>p.small,()=>null));
  return thumbCache.get(key);
}
// Old records had no identifier. Two old requests for the same article number are
// two different requests: the second one gets its own identifier.
const legacyId=(n,index)=>'legacy-'+n+(index?'-'+(index+1):'');
function normalize(){
  const seen=new Map();
  for(const j of jobs){
    if(!j.id){const index=seen.get(j.n)||0;seen.set(j.n,index+1);j.id=legacyId(j.n,index)}
    j.createdAt ||= '1970-01-01T00:00:00.000Z';
  }
}
function legacyRecord(records,id){
  const direct=records?.find(row=>row.id===id);if(direct)return direct;
  const [,n,rank]=/^legacy-(\d+)(?:-(\d+))?$/.exec(id)||[];
  return n?records?.filter(row=>!row.id&&String(row.n)===n)[rank?Number(rank)-1:0]:undefined;
}
// Versions before 0.5 saved both requests under one identifier: tell them apart again.
function separateRows(rows){
  const groups=new Map();
  for(const row of rows)groups.set(row.id,[...(groups.get(row.id)||[]),row]);
  const out=[];
  for(const row of rows){
    const group=groups.get(row.id);
    if(group.length===1){out.push(row);continue}
    const index=group.indexOf(row),stored=group.find(r=>r.stored);
    if(row===stored||!stored&&!index)out.push(row);
    else if(!row.stored)out.push({...row,id:row.id+'-'+(index+1)});
  }
  return out;
}
// ---- One card per article -------------------------------------------------
const FOLLOW={pret:['blue','Prêt à publier','up'],ligne:['','En ligne','tag'],vendu:['grey','Vendu','check']};
let follow={};
const followOf=j=>j.link&&follow[j.n]?.at>=Date.parse(j.createdAt)-864e5?follow[j.n].state:null;
function statusOf(j){return j.link?(j.error?'Envoyé · à vérifier':'Envoyé'):j.error?'À reprendre':j.remote?'Envoi commencé':'En attente'}
function stateBadge(j){
  const live=transfer?.live;
  if(transfer?.sending&&transfer.ids.has(j.id)&&!j.link)return live?.id===j.id?UI.badge('blue',live.done<live.total?'Envoi : '+live.done+' sur '+live.total:'Vérification…','up'):UI.badge(j.error?'red':'blue',j.error?'Interrompu':'En attente',j.error?'warn':'clock');
  if(j.error)return UI.badge('red',j.link?'À vérifier':'Interrompu','warn');
  if(!j.link)return UI.badge('blue',j.remote?'Envoi commencé':'À envoyer','up');
  const known=FOLLOW[followOf(j)];
  return known?UI.badge(known[0],known[1],known[2]):UI.badge('amber','Chez ChatGPT','clock');
}
function rowMenu(id){
  const j=jobById(id);if(!j)return;
  const locked=working||!!transfer?.ids.has(id),act=fn=>()=>run(fn);
  UI.sheet('Article '+j.n,[
    j.error&&!j.link&&{label:'Reprendre l’envoi',icon:'up',run:()=>sendThese([id]),disabled:locked||!!transfer},
    j.link&&{label:'Voir dans Drive',icon:'drive',href:j.link},
    {label:'Ouvrir une copie dans Capture',icon:'cam',run:act(()=>load(id)),disabled:locked},
    canRenumber(j)&&{label:'Corriger le n°',icon:'edit',run:()=>askRenumber(id),disabled:locked},
    !!j.error?.includes('Impossible de lire la photo originale')&&{label:'Récupérer les photos',icon:'img',run:act(()=>recoverPhotos(id)),disabled:locked},
    {label:'Retirer de cet iPhone',icon:'trash',run:()=>removeJobs([id]),disabled:locked,danger:true}
  ]);
}
// A card is redrawn only when what it shows has changed.
const rows=new Map();
const signature=j=>JSON.stringify([j.n,j.data.photos.length,C.modeOf(j),j.link,j.error,!!j.remote,!!j.stored,followOf(j),!!transfer?.sending&&transfer.ids.has(j.id)&&!j.link]);
function queueRow(j){
  const line=UI.node('article','queueRow'),check=E('input'),open=UI.node('button','queueOpen'),thumbs=UI.node('div','queueThumbs'),label=UI.node('div','queueLabel'),top=UI.node('div'),n=j.data.photos.length;
  line.dataset.row=j.id;line.dataset.kind=kindOf(j);
  check.type='checkbox';check.setAttribute('aria-label','Sélectionner article '+j.n);check.dataset.job=j.id;check.onchange=()=>selectJobs(check.checked,j.id);
  open.type='button';open.setAttribute('aria-label','Actions pour l’article '+j.n);open.onclick=()=>rowMenu(j.id);
  top.append(UI.numberTag(j.n),UI.node('small','',n+' photo'+(n>1?'s':'')+(C.modeOf(j)==='new'?'':' · '+C.MODES[C.modeOf(j)])));label.append(top,stateBadge(j));
  if(j.error)label.append(UI.node('small','queueError',j.error));
  line.append(check,thumbs,label,open);
  if(j.error&&!j.link){const again=UI.node('button','btn alert','Reprendre');again.type='button';again.dataset.retry=j.id;again.setAttribute('aria-label','Reprendre l’article '+j.n);again.onclick=()=>sendThese([j.id]);line.append(again)}
  else{const more=UI.node('span','icon-btn');more.append(UI.icon('more'));line.append(more)}
  const row={line,url:null},cover=j.data.photos[0],source=cover?.blob||cover?.original;
  if(source instanceof Blob){
    const im=E('img');im.alt='';im.decoding='async';thumbs.append(im);
    (j.stored?Promise.resolve(source):thumbnail(j.id+':0',source)).then(b=>{if(!b||rows.get(j.id)!==row)return;im.src=row.url=URL.createObjectURL(b)});
  }
  return row;
}
function dropRow(id){const row=rows.get(id);if(row?.url)URL.revokeObjectURL(row.url);row?.line.remove();rows.delete(id)}
function drawRow(j){
  const old=rows.get(j.id),sign=signature(j);if(old?.sign===sign)return old;
  const row=queueRow(j);row.sign=sign;rows.set(j.id,row);
  if(old){old.line.replaceWith(row.line);if(old.url)setTimeout(()=>URL.revokeObjectURL(old.url),1000)}
  return row;
}
// What needs a hand first, then the latest article.
const displayed=()=>[...jobs].reverse().sort((a,b)=>!!b.error-!!a.error);
function render(){
  const list=q('queueList'),kept=new Set(jobs.map(j=>j.id));
  for(const id of [...rows.keys()])if(!kept.has(id))dropRow(id);
  displayed().forEach((j,i)=>{const {line}=drawRow(j);if(list.children[i]!==line)list.insertBefore(line,list.children[i]||null)});
  syncSelection();q('queueEmpty').hidden=jobs.length>0;articleHint();
}
function refreshRow(id){const j=jobById(id);if(j&&rows.has(id))drawRow(j);syncFilter()}
// The progress of the article being sent only changes its own words.
function paintLive(id){const j=jobById(id),old=rows.get(id)?.line.querySelector('.state');if(j&&old)old.replaceWith(stateBadge(j))}
// ---- Article numbers ------------------------------------------------------
const highest=()=>Math.max(Number(recall('lucieLastNumber'))||0,...jobs.map(j=>j.n));
function nextNumber(after=highest()){const used=new Set(jobs.map(j=>j.n));let n=after+1;while(used.has(n))n++;return n<=999999?n:null}
function articleHint(){
  const box=q('numberHint'),n=number(),same=n?jobs.filter(j=>j.n===n):[],reuse=same.length&&val('processingMode')==='new';
  const proposal=(!n||reuse)&&(jobs.length||recall('lucieLastNumber'))?nextNumber():null;
  box.replaceChildren();box.hidden=!reuse&&!proposal;box.className=reuse?'notice':'mini';
  if(reuse){const text=E('span');text.textContent='Le n° '+n+' est déjà dans la file ('+statusOf(same[same.length-1]).toLowerCase()+'). ';box.append(text)}
  if(proposal){const b=button(reuse?'Utiliser le n° '+proposal:'Prochain numéro : '+proposal,'Utiliser le numéro '+proposal,()=>{set('article',proposal);renderPhotos();refresh()});box.append(b)}
}
window.articleHint=articleHint;
window.nextArticle=()=>jobs.length||recall('lucieLastNumber')?nextNumber():null;
// Numbers already on this phone, and the last one used: a new purchase must not take them.
window.phoneNumbers=()=>({photos:[...new Set([...jobs.map(j=>j.n),photos.length?number():0].filter(Boolean))],last:Number(recall('lucieLastNumber'))||0});
window.showArticles=kind=>{filter=kind;search='';q('queueSearch').value='';syncFilter()};
window.addEventListener('lucie-suivi',e=>{follow=e.detail||{};if(store&&!working)render()});
// Once its Drive folder is reserved, a request keeps its number: the folder already carries it.
const canRenumber=j=>!!j.stored&&!j.link&&!j.remote;
async function askRenumber(id){
  const j=jobById(id);if(!j)return;
  const n=await window.askNumber(j.n);
  if(n!==null&&n!==j.n)await run(()=>renumber(id,n));
}
async function renumber(id,n){
  const j=jobById(id);
  if(!j)throw Error('Cette demande a été retirée de la file.');
  if(!canRenumber(j)||transfer?.ids.has(id))throw Error('L’envoi de cet article a commencé : son numéro ne peut plus être corrigé ici.');
  if(!Number.isSafeInteger(n)||n<1||n>999999)throw Error('Numéro invalide : entre 1 et 999999.');
  if(jobs.some(x=>x.id!==id&&x.n===n)&&!confirm('Le n° '+n+' est déjà dans la file. Utiliser quand même ce numéro ?'))return;
  const header=await transaction('readonly',(s,result)=>{const r=s.get(headerKey(id));r.onsuccess=()=>result(r.result)});
  if(!header)throw Error('Cette demande est indisponible. Recharge Lucie Studio.');
  const old=j.n,day=savedToday(),fields=data=>({...data,fields:{...data.fields,article:String(n)}});
  j.n=n;j.data=fields(j.data);
  // Only the small header is rewritten, in one transaction: the original photos are not touched.
  await save(true,{header:{...header,n,data:fields(header.data)}});
  photosMoved(old,n);
  if(day.includes(old))rememberToday([...day.filter(x=>x!==old||jobs.some(k=>k.n===old)),n]);
  if(Number(recall('lucieLastNumber'))===old)remember('lucieLastNumber',String(Math.max(...jobs.map(k=>k.n))));
  // The next capture was numbered after the wrong number: follow the correction while it is still empty.
  if(!photos.length&&number()===old+1){set('article',nextNumber(n)??n);refresh()}
  toast('Article '+old+' corrigé : n° '+n+'.');
}
// The stock list keeps the photo it found for a number: tell it which ones to look for again.
const photosMoved=(...numbers)=>window.photosMoved?.(numbers);
async function withQueueLock(operation){
  await ready;
  if(!navigator.locks)throw Error('Utilise une version récente de Safari ou Chrome pour protéger la file entre fenêtres.');
  return navigator.locks.request('LucieStudioQueue-write',operation);
}
async function run(fn){
  if(working)return;
  working=true;
  syncSelection();
  try{
    await window.draftReady;
    await withQueueLock(async()=>{
      await refreshState();
      try{await fn()}catch(error){await loadQueue();throw error}
    });
  }catch(error){if(error.name!=='AbortError')toast(error.message,true)}
  finally{working=false;render()}
}
async function selectJobs(value,id){
  if(working)return;
  try{
    await withQueueLock(async()=>{
      const refreshed=await refreshState();
      for(const job of jobs)if(id===undefined?visible(job):job.id===id)job.selected=value;
      try{await save()}catch(error){await loadQueue();throw error}
      if(refreshed)render();else syncSelection();
    });
  }catch(error){render();toast(error.message,true)}
}
async function enqueue(next){if(busy)await window.photosReady?.();if(busy)throw Error('Attends la fin du chargement des photos.');const n=number();if(!n||!photos.length)throw Error('Numéro et photos requis.');C.validate(val('processingMode'),C.splitNotes(val('processingNotes')).text);if(next&&n===999999)throw Error('Numéro maximal atteint. Utilise Ajouter sans changer le numéro.');
if(val('processingMode')==='new'&&jobs.some(j=>j.n===n)&&!confirm('Le n° '+n+' est déjà dans la file. Enregistrer quand même une deuxième demande avec ce numéro ?'))return;
const captured=new Set(photos);const j={id:crypto.randomUUID(),createdAt:new Date().toISOString(),n,data:snapshot(),selected:true,link:null};const record=await prepareRecord(j,j.data),day=savedToday();jobs.push(j);await storeRecord(j,record);photosMoved(n);rememberToday([...day,n]);
// Clear only after the snapshot commits to IndexedDB, and only what it contains:
// photos or text added while it was being written belong to the capture that follows.
forgetRemoved();window.resetChecklist?.();captured.forEach(revoke);photos=photos.filter(p=>!captured.has(p));photos.forEach((p,i)=>{p.role=autoRole(i)});
remember('lucieLastNumber',String(Math.max(n,Number(recall('lucieLastNumber'))||0)));
const untouched=k=>q(k).value===j.data.fields[k];for(const k of FIELDS)if(!['maxSize','quality','processingMode','article'].includes(k)&&untouched(k))set(k,'');if(untouched('processingMode'))set('processingMode','new');if(untouched('article'))set('article',next?nextNumber(n)??n:n);q('reviewPhotos').checked=false;q('reviewText').checked=false;q('jsonPaste').value='';renderPhotos();go(0);q('processingMode').dispatchEvent(new Event('change'));await persist();navigator.storage?.persist?.().catch(()=>{});window.scrollTo?.(0,0);toast('Article '+n+' enregistré'+(next&&number()?'. Suivant : le '+number()+'.':'.'));}
async function load(id){if(busy)throw Error('Traitement photo en cours.');const entry=jobs.find(x=>x.id===id);if(!entry)return;const j=await fullJob(entry);if((photos.length||val('title')||val('description'))&&!confirm('Ouvrir cette copie ? La capture actuelle sera remplacée. Enregistre-la d’abord si nécessaire.'))return;forgetRemoved();window.resetChecklist?.();photos.forEach(revoke);for(const k of FIELDS)set(k,j.data.fields[k]??(k==='processingMode'?'new':''));photos=j.data.photos.map(p=>({...p,url:null}));lastId=Math.max(j.data.lastId||0,...photos.map(p=>p.id),0);q('reviewPhotos').checked=!!j.data.reviewPhotos;q('reviewText').checked=!!j.data.reviewText;renderPhotos();go(0);q('processingMode').dispatchEvent(new Event('change'));await persist();toast('Copie ouverte. Un nouvel ajout créera une demande distincte.');}
async function recoverPhotos(id){
  const entry=jobs.find(j=>j.id===id);
  if(!entry||entry.link)return;
  if(!confirm('Essayer de récupérer les images visibles de cet article ? Les photos lisibles gardent leurs octets. Les originaux illisibles peuvent être recréés en JPEG à partir de la vue disponible, sans retouche. Cette opération peut modifier la compression.'))return;
  if(entry.remote){
    for(const fileId of entry.remote.fileIds)if(await existing(fileId))throw Error('Cette demande contient déjà des fichiers dans Drive. Conserve-la et vérifie son dossier avant de récupérer des images.');
  }
  const source=await fullJob(entry),recovered=[];
  let count=0;
  for(const [index,photo] of source.data.photos.entries()){
    const original=photo.original||photo.blob;
    let exact;
    try{exact=new Blob([await C.readOriginalBytes(original)],{type:original.type})}catch{
      let jpeg;
      for(const candidate of new Set([original,photo.blob])){if(!candidate)continue;try{jpeg=await transform(candidate,{quality:.98});break}catch{}}
      if(!jpeg)throw Error('Photo '+(index+1)+' irrécupérable. Retrouve-la dans Photos ou garde la demande pour la reprendre.');
      exact=jpeg;count++;
      recovered.push({...photo,original:jpeg,blob:jpeg,recovered:true});continue;
    }
    let view=exact;if(photo.blob!==original){try{view=new Blob([await C.readOriginalBytes(photo.blob)],{type:photo.blob.type})}catch{}}
    recovered.push({...photo,original:exact,blob:view});
  }
  const next={...source.data,photos:recovered};
  for(const key of thumbCache.keys())if(key.startsWith(id+':'))thumbCache.delete(key);
  dropRow(id);
  const record=await prepareRecord(entry,next);
  // The unreadable record stays on this device beside its replacement.
  const backup=count?await transaction('readonly',(s,result)=>{const r=s.get(entry.stored?dataKey(id):'queue');r.onsuccess=()=>result(entry.stored?r.result:legacyRecord(r.result,id)?.data)}):null;
  await storeRecord(entry,record,backup);
  entry.error=null;await save();
  toast(count?count+' photo(s) récupérée(s) en JPEG. Relance l’envoi.':'Originaux récupérés. Relance l’envoi.');
}
function selected(){const a=jobs.filter(chosen);if(!a.length)throw Error('Sélectionne au moins un article affiché.');return a}
function promptFor(a){return 'Lucie : appliquer le prompt officiel https://docs.google.com/document/d/1M_KG_K-DyWM_yL10c5QZ9pzQ8PMuK0gcRFv8smp7T9w/edit. Lire instructions.json pour chaque demande prête ; ne pas traiter un dépôt incomplet.\n\n'+a.map(j=>C.requestText(j)+(j.link?'Originaux : '+j.link:'Photos à joindre ou envoi à terminer.')).join('\n\n')}
function instructionFiles(j){return [{name:'DEMANDE.txt',blob:new Blob([C.requestText(j)],{type:'text/plain;charset=utf-8'})},{name:'instructions.json',blob:new Blob([JSON.stringify(C.instructions(j),null,2)],{type:'application/json'})}]}
// One article at a time: the originals of the whole batch are never in memory together.
async function* batchFiles(a){
  for(const entry of a){const j=await fullJob(entry);for(const f of [...C.rawFiles(j),...instructionFiles(j)])yield {...f,name:'Article '+j.n+' - '+j.id+'/'+f.name}}
  yield {name:'LIRE-MOI.txt',blob:new Blob([promptFor(a)],{type:'text/plain'})};
}
async function exportBatch(){const a=selected();toast('Préparation du ZIP…');download(await makeZip(batchFiles(a)),'Lucie-lot-originaux.zip')}
async function shareBatch(){const a=selected();const files=[];for(const entry of a){const j=await fullJob(entry);files.push(...C.rawFiles(j).map(f=>new File([f.blob],j.id+'-'+f.name,{type:f.blob.type})))}if(!navigator.canShare?.({files}))throw Error('Partage indisponible : utilise le ZIP ou Drive.');await navigator.share({files,text:promptFor(a),title:'Lucie — articles à traiter'})}
// ---- Google session -------------------------------------------------------
// The token stays in this window only (sessionStorage): it survives a reload,
// never a real restart of the app, and Google limits it to about one hour.
let account='',folderName='',expiryTimer;
const remember=(key,value)=>{try{if(value)localStorage.setItem(key,value);else localStorage.removeItem(key)}catch{}};
const recall=key=>{try{return localStorage.getItem(key)||''}catch{return ''}};
const cfg=()=>({client:q('oauthClient').value.trim(),parent:q('driveParent').value.trim(),key:q('pickerKey').value.trim(),folder:folderName});
function configSave(){localStorage.setItem('lucieDriveConfig',JSON.stringify(cfg()))}
const sessionValid=()=>!!token&&Date.now()<expires-60000;
function sessionError(){return Object.assign(Error('Reconnecte Google dans Réglages, puis relance l’envoi.'),{session:true,stop:true})}
function keepSession(){try{if(token)sessionStorage.setItem('lucieDriveSession',JSON.stringify({token,expires,account}));else sessionStorage.removeItem('lucieDriveSession')}catch{}}
function restoreSession(){
  account=recall('lucieDriveAccount');
  try{const s=JSON.parse(sessionStorage.getItem('lucieDriveSession')||'null');if(s?.token&&s.expires>Date.now()+60000){token=s.token;expires=s.expires;account=s.account||account}}catch{}
}
function renderDrive(){
  const connected=sessionValid(),known=!connected&&!!account;
  const state=q('driveState');
  state.dataset&&(state.dataset.state=connected?'connected':known?'expired':'none');
  state.textContent=connected?'Connecté'+(account&&account!=='?'?' · '+account:'')+'\nSession Google valable jusqu’à '+new Date(expires).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})+' environ.'
    :known?'Reconnexion nécessaire'+(account!=='?'?' · '+account:'')+'\nGoogle limite chaque connexion à environ une heure. Rien n’est perdu : l’envoi reprend après la reconnexion.':'Déconnecté';
  q('driveConnect').textContent=connected?'Renouveler la connexion':known?'Reconnecter Google':'Connecter Google';
  q('driveSwitch').hidden=q('driveDisconnect').hidden=!connected&&!known;
  for(const id of ['driveSwitch','driveDisconnect','driveConnect','drivePick'])q(id).disabled=!!transfer;
  q('driveFolder').textContent='Dossier d’envoi : '+(folderName||(cfg().parent?'dossier indiqué dans les réglages techniques':'Mon Drive'))+'.';
  syncFilter();window.googleChanged?.();
}
function endSession(){token='';expires=0;keepSession();renderDrive()}
async function connect(change=false){
  const {client}=cfg();
  if(!client.endsWith('.apps.googleusercontent.com'))throw Error('Renseigne ton ID client OAuth Web dans Réglages.');
  if(!window.google?.accounts?.oauth2)throw Error('Google Identity non chargé. Vérifie Internet et HTTPS.');
  configSave();
  await new Promise((resolve,reject)=>{
    const c=google.accounts.oauth2.initTokenClient({client_id:client,scope:'https://www.googleapis.com/auth/drive.file',
      callback:r=>{if(r.error)reject(Error('Connexion Google refusée.'));else{token=r.access_token;expires=Date.now()+Number(r.expires_in||3600)*1000;resolve()}},
      error_callback:()=>reject(Error('Connexion Google annulée ou fenêtre bloquée.'))});
    const hint=!change&&account.includes('@')?{login_hint:account}:{};
    c.requestAccessToken({prompt:change||!account?'select_account':'',...hint});
  });
  account='?';
  try{account=(await api('drive/v3/about?fields=user(emailAddress)')).user?.emailAddress||'?'}catch{}
  remember('lucieDriveAccount',account);keepSession();renderDrive();
  clearTimeout(expiryTimer);expiryTimer=setTimeout(renderDrive,Math.max(0,expires-Date.now()-59000));
  resumeTransfer();
}
function disconnect(){account='';remember('lucieDriveAccount','');endSession();toast('Google déconnecté de cet appareil. Tes fichiers Drive et ta file restent en place.')}
let pickerLoading;
function loadPicker(){
  return pickerLoading||=new Promise((resolve,reject)=>{
    const fail=()=>{pickerLoading=null;reject(Error('Sélecteur Google indisponible. Colle le lien du dossier à la place.'))};
    const script=document.createElement('script');script.src='https://apis.google.com/js/api.js';script.onerror=fail;
    script.onload=()=>window.gapi.load('picker',{callback:resolve,onerror:fail});
    document.head.append(script);
  });
}
async function openPicker(title,viewOf,chosen){
  if(!sessionValid())await connect();
  await loadPicker();
  const {client,key}=cfg(),P=google.picker,view=viewOf(P);
  // The app id (project number) is what lets drive.file reach the chosen folder or sheet.
  const builder=new P.PickerBuilder().addView(view).setOAuthToken(token).setAppId(client.split('-')[0]).setOrigin(location.origin).setLocale('fr').setTitle(title)
    .setCallback(data=>{if(data.action===P.Action.PICKED&&data.docs?.[0]?.id)chosen(data.docs[0])});
  if(key)builder.setDeveloperKey(key);
  builder.build().setVisible(true);
}
const pickFolder=()=>openPicker('Dossier de réception des photos',P=>new P.DocsView(P.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes('application/vnd.google-apps.folder'),folder=>{
  q('driveParent').value=folder.id;folderName=folder.name||'';
  try{configSave();toast('Dossier choisi : '+(folder.name||folder.id)+'.')}catch{toast('Réglages non sauvegardés.',true)}
  renderDrive();
});
// ---- Tracking sheet: this window's Google session ------------------------
async function sheetCall(path,body){
  if(!sessionValid())throw Object.assign(Error('Reconnecte Google pour relire ton tableau.'),{session:true});
  let r;const options=body?{method:'POST',body:JSON.stringify(body)}:{};
  try{r=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+path,{...options,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(30000):undefined})}
  catch{throw Object.assign(Error('Pas de réseau : le tableau n’a pas pu être '+(body?'rempli':'relu')+'.'),{network:true})}
  if(r.ok)return r.json();
  if(r.status===401){endSession();throw Object.assign(Error('Reconnecte Google pour relire ton tableau.'),{session:true})}
  let detail='';try{detail=JSON.stringify((await r.json()).error||'')}catch{}
  if(r.status===403&&/SERVICE_DISABLED|has not been used|is disabled/.test(detail))throw Object.assign(Error('Google Sheets API n’est pas activée dans ton projet Google.'),{disabled:true});
  if(r.status===403||r.status===404)throw Object.assign(Error('Lucie n’a pas accès à ce tableau. Choisis-le à nouveau.'),{access:true});
  if(r.status===400)throw body?Object.assign(Error('Google a refusé cette saisie. Rien n’a été écrit.'),{refused:true}):Object.assign(Error('Onglet introuvable : Lucie lit Ventes, À republier et Bilan mensuel.'),{missing:true});
  throw Error(r.status===429?'Google demande de patienter une minute avant de relire le tableau.':'Google n’a pas pu lire le tableau (erreur '+r.status+').');
}
window.lucieGoogle={valid:sessionValid,known:()=>!!account,expires:()=>expires,connect:()=>connect(),drive:(path,opts)=>api(path,opts),readSheet:path=>sheetCall(path),
  writeSheet:(id,requests)=>sheetCall(encodeURIComponent(id)+':batchUpdate',{requests}),project:()=>cfg().client.split('-')[0],folder:()=>folderName,
  pickSheet:chosen=>openPicker('Ton tableau de suivi',P=>new P.DocsView(P.ViewId.SPREADSHEETS).setIncludeFolders(false).setQuery('Suivi Achat-revente'),chosen)};
// ---- Drive requests -------------------------------------------------------
const FILE_FIELDS='id,name,mimeType,size,parents,trashed,appProperties,sha256Checksum';
async function driveError(r){
  let reason='';try{reason=(await r.json()).error?.errors?.[0]?.reason||''}catch{}
  const throttled=r.status===429||r.status===403&&/^(userRateLimitExceeded|rateLimitExceeded)$/.test(reason);
  const full=reason==='storageQuotaExceeded';
  const text=throttled?'Drive : trop de demandes en même temps. Réessaie dans quelques minutes.'
    :full?'Ton Google Drive est plein. Libère de la place, puis relance l’envoi.'
    :r.status===403?'Drive : accès refusé ou quota atteint. Vérifie le dossier dans Réglages.'
    :r.status===401?'Session expirée : reconnecte Google.':'Drive : erreur '+r.status+'. Réessaie l’envoi.';
  return Object.assign(Error(text),{status:r.status,throttled,transient:throttled||r.status>=500,session:r.status===401,stop:r.status===401||full});
}
async function api(path,{raw=false,...opts}={}){
  if(!sessionValid())throw sessionError();
  // A large original on a weak connection needs more than two minutes: allow 20 KB/s.
  const timeout=120000+Math.round((opts.body?.byteLength||0)/20);
  let r;
  try{r=await fetch('https://www.googleapis.com/'+path,{...opts,headers:{Authorization:'Bearer '+token,...opts.headers},signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(timeout):undefined})}
  catch(cause){throw Object.assign(Error('Connexion interrompue : '+(cause?.name||'réseau')+'. La reprise conserve les fichiers déjà déposés.'),{transient:true,network:true})}
  if(!r.ok){const e=await driveError(r);if(e.session)endSession();throw e}
  return raw?r.blob():r.json();
}
async function existing(id){try{return await api('drive/v3/files/'+encodeURIComponent(id)+'?fields='+FILE_FIELDS)}catch(e){if(e.status===404)return null;throw e}}
function verify(meta,j,name,parent,size,checksum){
  if(meta.trashed||meta.name!==name||!meta.parents?.includes(parent)||meta.appProperties?.lucie_request!==j.id||(size!==undefined&&Number(meta.size)!==size)
    ||(checksum&&meta.sha256Checksum&&meta.sha256Checksum.toLowerCase()!==checksum))throw Error('Le dépôt Drive a été modifié. Vérifie le dossier avant de reprendre ; aucun fichier écrasé.');
}
const checksums=new WeakMap();
async function sha256(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')}
async function checksumOf(blob){
  if(!checksums.has(blob))checksums.set(blob,await sha256(await C.readOriginalBytes(blob)));
  return checksums.get(blob);
}
// `fresh` skips the preliminary check: the identifier was reserved or found free a moment ago.
async function createOnce(j,id,name,parent,blob,{fresh=false}={}){
  let current=fresh?null:await existing(id);
  if(current){if(!blob&&current.trashed)return false;verify(current,j,name,parent,blob?.size,blob&&await checksumOf(blob));return true}
  const metadata={id,name,parents:[parent],appProperties:{lucie_request:j.id}};
  let created,checksum;
  try{
    if(!blob){metadata.mimeType='application/vnd.google-apps.folder';created=await api('drive/v3/files?fields='+FILE_FIELDS,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(metadata)})}
    else{
      const boundary='lucie_'+crypto.randomUUID();
      const encoder=new TextEncoder();
      const header=encoder.encode('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(metadata)+'\r\n--'+boundary+'\r\nContent-Type: '+(blob.type||'application/octet-stream')+'\r\n\r\n');
      const footer=encoder.encode('\r\n--'+boundary+'--\r\n');
      // IndexedDB can restore a disk-backed File. Read its bytes before handing the body to WebKit.
      const bytes=new Uint8Array(await C.readOriginalBytes(blob));
      checksum=await checksumOf(blob);
      const body=new Uint8Array(header.length+bytes.length+footer.length);
      body.set(header);
      body.set(bytes,header.length);
      body.set(footer,header.length+bytes.length);
      created=await api('upload/drive/v3/files?uploadType=multipart&fields='+FILE_FIELDS,{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
    }
  }catch(e){
    if(e.status!==409)throw e;
    current=await existing(id);
    if(!blob&&(!current||current.trashed))return false;
    // Drive never accepts the identifier of a deleted file again.
    if(!current||current.trashed)throw Object.assign(e,{gone:true});
    created=current;
  }
  // Success is what Drive reports about this very file, not the mere absence of an error.
  if(created?.id!==id||!created.name)created=await existing(id);
  if(!created)throw Error('Drive n’a pas confirmé la création du fichier. Relance l’envoi.');
  verify(created,j,name,parent,blob?.size,checksum);
  return true;
}
async function reserveIds(count){
  const {ids}=await api('drive/v3/files/generateIds?count='+count+'&space=drive&type=files');
  if(ids?.length!==count)throw Error('Impossible de préparer les identifiants Drive.');
  return ids;
}
async function reserveDeposit(id,parent,count){
  const ids=await retry(()=>reserveIds(count+1));
  await update(id,j=>{j.remote={parent,folderId:ids[0],fileIds:ids.slice(1),folderName:'Lucie - originaux - Article '+String(j.n).padStart(4,'0')+' - '+j.id,...(account.includes('@')?{account}:{})}});
}
async function renewIds(id,indexes){
  if(!indexes.length)return;
  const ids=await retry(()=>reserveIds(indexes.length));
  await update(id,j=>{const fileIds=[...j.remote.fileIds];indexes.forEach((index,i)=>{fileIds[index]=ids[i]});j.remote={...j.remote,fileIds}});
}
function driveQueryLiteral(value){
  return "'"+value.replaceAll("\\","\\\\").replaceAll("'","\\'")+"'";
}
async function listFiles(query,fields){
  const params=new URLSearchParams({q:query,fields:'nextPageToken,incompleteSearch,files('+fields+')',includeItemsFromAllDrives:'true',supportsAllDrives:'true'}),files=[];
  do{
    const page=await retry(()=>api('drive/v3/files?'+params));
    if(page.incompleteSearch||!Array.isArray(page.files))throw Error('Drive n’a pas pu vérifier les doublons. Réessaie l’envoi.');
    files.push(...page.files);
    if(!page.nextPageToken)return files;
    params.set('pageToken',page.nextPageToken);
  }while(true);
}
async function ensureNoActiveDeposit(j){
  const {parent,folderName}=j.remote;
  const found=await listFiles("trashed = false and mimeType = 'application/vnd.google-apps.folder' and (appProperties has { key='lucie_request' and value="+driveQueryLiteral(j.id)+" } or ("+driveQueryLiteral(parent)+" in parents and name = "+driveQueryLiteral(folderName)+"))",'id');
  if(found.length)throw Error('Un dossier Drive actif existe pour cette demande. Vérifie-le avant de reprendre.');
}
// Returns true when every file identifier was just reserved, so nothing can exist yet.
async function ensureDeposit(id,parent,count){
  let fresh=!jobById(id).remote;
  if(fresh)await reserveDeposit(id,parent,count);
  if(jobById(id).remote.parent!==parent)throw Error('Cette demande a commencé dans un autre dossier. Rétablis sa destination pour la reprendre.');
  const createFolder=()=>retry(attempt=>{const j=jobById(id);return createOnce(j,j.remote.folderId,j.remote.folderName,j.remote.parent,undefined,{fresh:fresh&&!attempt})});
  if(await createFolder())return fresh;
  // A deleted folder can leave a reserved ID that Drive will no longer accept.
  await ensureNoActiveDeposit(jobById(id));
  await reserveDeposit(id,parent,count);
  fresh=true;
  if(!await createFolder())throw Error('Drive n’a pas accepté le nouvel identifiant du dossier. Réessaie l’envoi.');
  return true;
}
// ---- Pace: up to three files at once, fewer when Drive or the network struggles ----
const MAX_PARALLEL=3,pace={limit:MAX_PARALLEL,good:0};
function slowDown(){pace.limit=Math.max(1,pace.limit-1);pace.good=0}
function wentWell(){if(pace.limit<MAX_PARALLEL&&++pace.good>=8){pace.limit++;pace.good=0}}
async function retry(fn){for(let i=0;;i++){try{return await fn(i)}catch(e){if(e.transient)slowDown();if(!e.transient||i>=(e.throttled?4:2))throw e;await new Promise(r=>setTimeout(r,700*Math.pow(2,i)+Math.random()*250))}}}
async function inParallel(items,worker){
  const waiting=[...items],active=new Set();let failure=null;
  while(active.size||waiting.length&&!failure){
    while(waiting.length&&!failure&&active.size<pace.limit){
      const task=worker(waiting.shift()).catch(e=>{failure||=e}).finally(()=>active.delete(task));
      active.add(task);
    }
    if(active.size)await Promise.race(active);
  }
  if(failure)throw failure;
}
// ---- Transfer -------------------------------------------------------------
// The transfer never holds the capture lock: it takes the queue lock only for the
// short writes that record its progress, so articles can be saved meanwhile.
let transfer=null;
const jobById=id=>jobs.find(j=>j.id===id);
async function update(id,change){
  await withQueueLock(async()=>{
    await refreshState();
    const job=jobById(id);
    if(!job)throw Error('Cette demande a été retirée de la file.');
    change(job);
    try{await save()}catch(error){await loadQueue();throw error}
  });
  refreshRow(id);
}
const depositFiles=j=>[...C.rawFiles(j),...instructionFiles(j)];
// Compare the whole folder with what was sent. Throws when a file was altered.
async function missingFiles(j,files){
  const found=new Map((await listFiles(driveQueryLiteral(j.remote.folderId)+' in parents and trashed = false',FILE_FIELDS)).map(f=>[f.id,f]));
  const missing=[];
  for(const [index,file] of files.entries()){
    const id=j.remote.fileIds[index];
    // A listing can lag behind a creation: ask for the file itself before concluding.
    const meta=found.get(id)||await retry(()=>existing(id));
    if(!meta||meta.trashed){missing.push({index,trashed:!!meta});continue}
    verify(meta,j,file.name,j.remote.folderId,file.blob.size,j.remote.checksums?.[index]||file.blob instanceof Blob&&await checksumOf(file.blob));
  }
  return missing;
}
function sameAccount(j){if(j.remote?.account&&account.includes('@')&&j.remote.account!==account)throw Error('Envoi commencé avec le compte '+j.remote.account+'. Reconnecte ce compte pour le reprendre ou le vérifier.')}
async function inspectSent(j){
  sameAccount(j);
  const folder=await retry(()=>existing(j.remote.folderId));
  if(!folder||folder.trashed)return {folder:false,missing:[]};
  verify(folder,j,j.remote.folderName,j.remote.parent);
  // Deposits made before 0.5 carry no checksum: read their originals once.
  const source=j.remote.checksums?j:await fullJob(j),files=depositFiles(source);
  const missing=await missingFiles(j,files);
  return {folder:true,missing,files};
}
const photoBytes=j=>j.data.photos.reduce((sum,p)=>sum+(p.original||p.blob).size,0);
function showProgress(stats,n){
  q('transferCard').hidden=false;q('transferClose').hidden=true;
  q('transferTitle').textContent='Article '+Math.min(stats.done+1,stats.articles)+' sur '+stats.articles;
  q('transferCount').textContent=stats.photos+' photo'+(stats.photos>1?'s':'')+' sur '+stats.totalPhotos;
  q('transferStatus').textContent=(transfer?.paused?'Pause demandée : fin des photos en cours, n° '+n+'.':'Envoi du n° '+n+' · '+fmt(stats.bytes)+' sur '+fmt(stats.totalBytes)+(pace.limit<MAX_PARALLEL?' · ralenti (connexion ou Drive)':''))
    +'\nGarde Lucie ouverte. Si tu changes d’appli, l’iPhone suspend l’envoi et il reprend à ton retour.';
  const bar=q('transferBar');bar.hidden=false;bar.max=Math.max(1,stats.totalBytes);bar.value=stats.bytes;
}
// ---- Pause ----
// The photos already leaving are finished and checked; nothing new starts until « Reprendre ».
const paused=()=>recall('luciePause')==='1'&&pendingIds().some(id=>{const j=jobById(id);return j&&!j.link});
const pauseError=()=>Object.assign(Error('Envoi en pause.'),{pause:true,stop:true});
function checkPause(){if(transfer?.paused)throw pauseError()}
function showPaused(){
  q('transferCard').hidden=false;q('transferBar').hidden=true;q('transferClose').hidden=true;
  const left=pendingIds().filter(id=>{const j=jobById(id);return j&&!j.link}).length;
  q('transferTitle').textContent='Envoi en pause';q('transferCount').textContent=left+' article'+(left>1?'s':'')+' à envoyer';
  q('transferStatus').textContent='Rien n’est perdu : ce qui est déjà dans Drive ne sera pas renvoyé.';q('pauseText').textContent='Reprendre l’envoi';
}
function togglePause(){
  if(transfer){transfer.paused=true;remember('luciePause','1');q('transferPause').disabled=true;q('transferStatus').textContent='Pause demandée : fin des photos en cours.';return}
  remember('luciePause','');q('pauseText').textContent='Mettre en pause';
  if(sessionValid())resumeTransfer();else connect().catch(e=>{remember('luciePause','1');showPaused();syncFilter();toast(e.message,true)});
}
async function sendJob(id,parent,stats){
  let stage='Vérification du dépôt',counted=0,photosCounted=0;
  const entry=jobById(id),n=entry?.n;
  const live=done=>{if(transfer&&entry){transfer.live={id,done,total:entry.data.photos.length};paintLive(id)}};
  const count=(bytes)=>{stats.photos++;photosCounted++;stats.bytes+=bytes;counted+=bytes;showProgress(stats,n);live(photosCounted)};
  try{
    checkPause();
    if(!entry)throw Error('Cette demande a été retirée de la file.');
    showProgress(stats,n);live(0);
    sameAccount(entry);
    let missing=null;
    if(entry.link){
      const state=await inspectSent(entry);
      if(state.folder&&!state.missing.length){
        if(entry.error)await update(id,j=>{j.error=null});
        return null;
      }
      // Never keep showing "Envoyé" while photos are absent from Drive.
      await update(id,j=>{j.link=null});
      if(state.folder){missing=state.missing.map(m=>m.index);await renewIds(id,missing)}
    }
    stage='Lecture des photos';
    let source=await fullJob(jobById(id));
    if(!entry.stored){
      // Read legacy bytes before network operations and pin them in an independent binary record.
      const record=await prepareRecord(entry,source.data);
      await withQueueLock(async()=>{await refreshState();const j=jobById(id);if(!j)throw Error('Cette demande a été retirée de la file.');await storeRecord(j,record)});
      source={...jobById(id),data:C.unpackData(record.packed)};
    }
    const files=depositFiles(source),photoCount=files.length-2;
    stage='Préparation du dossier';
    if(!missing){
      const fresh=await ensureDeposit(id,parent,files.length);
      if(fresh)missing=files.map((_,i)=>i);
      else{
        const state=await missingFiles(jobById(id),files);
        missing=state.map(m=>m.index);
        await renewIds(id,state.filter(m=>m.trashed).map(m=>m.index));
      }
    }
    const todo=new Set(missing);
    for(let i=0;i<photoCount;i++)if(!todo.has(i))count(files[i].blob.size);
    const send=async index=>{
      checkPause();
      const file=files[index];
      try{
        const deliver=()=>retry(attempt=>{const j=jobById(id);if(!j)throw Error('Cette demande a été retirée de la file.');return createOnce(j,j.remote.fileIds[index],file.name,j.remote.folderId,file.blob,{fresh:!attempt})});
        try{await deliver()}catch(e){if(!e.gone)throw e;await renewIds(id,[index]);await deliver()}
      }catch(e){e.stage||=file.name;throw e}
      wentWell();
      if(index<photoCount)count(file.blob.size);
    };
    // instructions.json declares the deposit ready: it always leaves last, alone.
    const last=files.length-1;
    await inParallel(missing.filter(i=>i!==last),send);
    if(todo.has(last))await send(last);
    stage='Vérification finale';
    const absent=await missingFiles(jobById(id),files);
    if(absent.length)throw Error(absent.length+' fichier(s) absent(s) du dossier Drive. Relance l’envoi.');
    const sums=[];for(const file of files)sums.push(await checksumOf(file.blob));
    await update(id,j=>{j.link='https://drive.google.com/drive/folders/'+j.remote.folderId;j.error=null;j.remote={...j.remote,checksums:sums}});
    return null;
  }catch(e){
    // Do not leave uncertain photos counted as sent.
    stats.photos-=photosCounted;stats.bytes-=counted;
    if(!e.pause&&jobById(id))await update(id,j=>{j.error=(e.stage||stage)+' — '+e.message}).catch(()=>{});
    return e;
  }finally{stats.done++}
}
const pendingIds=()=>{try{return JSON.parse(localStorage.getItem('lucieTransfer')||'[]')}catch{return []}};
const setPending=ids=>remember('lucieTransfer',ids.length?JSON.stringify(ids):'');
const duration=ms=>{const s=Math.max(1,Math.round(ms/1000));return s<60?s+' s':Math.floor(s/60)+' min '+String(s%60).padStart(2,'0')+' s'};
async function upload(only=null){
  const list=(only?jobs.filter(j=>only.includes(j.id)):selected()).filter(j=>!j.link||j.remote);
  if(!list.length){if(!only)toast('La sélection est déjà envoyée.');return}
  if(transfer){transfer.ids=new Set(list.map(j=>j.id));transfer.sending=true;transfer.keepCard=true}
  remember('luciePause','');q('pauseText').textContent='Mettre en pause';q('transferPause').disabled=false;q('transferCard').hidden=false;q('transferClose').hidden=true;q('transferTitle').textContent='Envoi vers Drive';q('transferCount').textContent='';
  let pending=list.filter(j=>!j.link).map(j=>j.id);
  setPending(pending);
  if(transfer)render();else syncSelection();
  q('transferStatus').textContent='Préparation du transfert…';
  const parentInput=C.driveId(cfg().parent);
  configSave();
  const parent=await retry(()=>api('drive/v3/files/'+encodeURIComponent(parentInput)+'?fields=id,name,mimeType,capabilities(canAddChildren)'));
  if(parent.mimeType!=='application/vnd.google-apps.folder'||parent.capabilities?.canAddChildren===false)throw Error('Destination Drive inaccessible en écriture. Essaie Mon Drive (champ vide).');
  Object.assign(pace,{limit:MAX_PARALLEL,good:0});
  const unsent=list.filter(j=>!j.link);
  const stats={articles:list.length,done:0,photos:0,bytes:0,totalPhotos:unsent.reduce((s,j)=>s+j.data.photos.length,0),totalBytes:unsent.reduce((s,j)=>s+photoBytes(j),0)};
  const started=Date.now();let failures=0,networkFailures=0,stopped=null;
  for(const {id} of list){
    const error=await sendJob(id,parent.id,stats);
    if(error?.pause){stopped=error;break}
    if(!error||!error.transient&&!error.session){pending=pending.filter(x=>x!==id);setPending(pending)}
    if(!error){networkFailures=0;continue}
    failures++;
    networkFailures=error.network?networkFailures+1:0;
    // No point failing every article one by one without a session, space or network.
    if(error.stop||networkFailures>=2||error.network&&navigator.onLine===false){stopped=error;break}
  }
  if(stopped?.pause){if(!transfer?.ids.size||pending.length)showPaused();return}
  const waiting=list.length-stats.done,seconds=(Date.now()-started)/1000;
  const summary=stats.photos?stats.photos+' photo(s) dans Drive, '+fmt(stats.bytes)+' en '+duration(Date.now()-started)+(seconds>=1?' ('+fmt(stats.bytes/seconds)+'/s)':'')+'.':'';
  const late=list.map(j=>jobById(j.id)).filter(j=>j&&(j.error||!j.link)),sentCount=list.length-late.length;
  q('transferTitle').textContent=failures?(sentCount?sentCount+' envoyé'+(sentCount>1?'s':'')+', '+late.length+' à reprendre':'Envoi à reprendre'):list.length>1?list.length+' articles envoyés':'Article envoyé';
  q('transferCount').textContent='';q('transferClose').hidden=false;
  q('transferStatus').textContent=failures?(failures+waiting)+' demande(s) à reprendre. Les envois terminés restent conservés.'+(late.length?'\nÀ reprendre : n° '+late.map(j=>j.n).join(', ')+'.':'')+(stopped?'\n'+stopped.message:'')+(summary?'\n'+summary:'')
    :'Envoi terminé et vérifié. Copie la demande pour Lucie dans ChatGPT.'+(summary?'\n'+summary:'');
  toast(failures?'Certains envois restent à reprendre.':'Sélection envoyée et vérifiée sur Drive.',!!failures);
}
let wakeLock=null;
async function keepAwake(){
  if(!transfer||wakeLock||!navigator.wakeLock)return;
  try{const lock=await navigator.wakeLock.request('screen');if(!transfer){lock.release();return}wakeLock=lock;lock.addEventListener('release',()=>{wakeLock=null})}catch{}
}
// One Drive operation at a time, across all Lucie windows.
async function withTransfer(operation){
  if(transfer)return;
  transfer={ids:new Set()};
  syncSelection();renderDrive();
  try{
    await window.draftReady;
    await withQueueLock(refreshState);
    await navigator.locks.request('LucieStudioQueue-transfer',{ifAvailable:true},async lock=>{
      if(!lock)throw Error('Un envoi est déjà en cours dans une autre fenêtre Lucie.');
      keepAwake();
      return operation();
    });
  }catch(error){q('transferCard').hidden=false;q('transferTitle').textContent='Envoi impossible';q('transferCount').textContent='';q('transferClose').hidden=false;q('transferStatus').textContent=error.message;toast(error.message,true)}
  finally{const again=transfer.returned&&!transfer.paused;transfer=null;q('transferPause').disabled=false;wakeLock?.release().catch(()=>{});wakeLock=null;q('transferBar').hidden=true;renderDrive();if(working)syncSelection();else render();
    // Back from another app while a request was failing: take up the rest once.
    if(again)setTimeout(resumeTransfer,1200)}
}
const sendThese=async ids=>{try{if(!sessionValid())await connect()}catch(e){toast(e.message,true);return}await withTransfer(()=>upload(ids))};
function resumeTransfer(){
  if(transfer){transfer.returned=true;return}
  if(paused()){showPaused();syncFilter();return}
  if(!store||!sessionValid()||navigator.onLine===false)return;
  const ids=pendingIds().filter(id=>{const j=jobById(id);return j&&!j.link});
  if(ids.length)withTransfer(()=>upload(ids));
}
// ---- Local cleanup --------------------------------------------------------
// A sent article leaves this device only after its photos were seen again in Drive.
async function removeJobs(ids,sentOnly=false){
  const list=ids.map(jobById).filter(Boolean),sent=list.filter(j=>j.link);
  if(!list.length){toast('Aucune demande à supprimer.');return}
  const verified=new Set();let reason='';
  if(sent.length){
    if(!sessionValid())reason='Reconnecte Google pour vérifier les photos dans Drive.';
    else await withTransfer(async()=>{
      transfer.ids=new Set(sent.map(j=>j.id));syncSelection();
      for(const [i,j] of sent.entries()){
        q('transferCard').hidden=false;q('transferClose').hidden=true;q('transferTitle').textContent='Vérification dans Drive';q('transferCount').textContent='';q('transferStatus').textContent='Vérification avant suppression : '+(i+1)+'/'+sent.length;
        try{
          if(!j.remote)throw Error('ancien envoi sans détail des fichiers');
          const state=await inspectSent(j);
          if(!state.folder||state.missing.length)throw Error('photos absentes de Drive');
          verified.add(j.id);
        }catch(e){reason='N° '+j.n+' : '+e.message;if(e.stop||e.network)break}
      }
      q('transferClose').hidden=false;q('transferStatus').textContent=verified.size+' envoi(s) vérifié(s) dans Drive sur '+sent.length+'.';
    });
  }
  await run(()=>removeLocal(sentOnly?[...verified]:list.map(j=>j.id),verified,reason,sentOnly?sent.length-verified.size:0));
}
// A sent article leaves its small cover behind: the stock list still shows it once the originals are gone.
let thumbKeys=null;
const loadThumbKeys=()=>thumbKeys||=ready.then(()=>transaction('readonly',(s,result)=>{const r=s.getAllKeys(IDBKeyRange.bound('thumb:','thumb;'));r.onsuccess=()=>result(new Set(r.result))}));
async function keepThumbs(list){
  const covers=[];
  for(const j of list){const blob=j.data.photos[0]?.blob;if(j.stored&&blob)covers.push(['thumb:'+j.n,await blob.arrayBuffer()])}
  if(!covers.length)return;
  await transaction('readwrite',s=>{for(const [key,bytes] of covers)s.put(bytes,key)});
  const known=await loadThumbKeys();for(const [key] of covers)known.add(key);
}
window.articleThumb=async n=>{
  await ready;
  const own=jobs.findLast?.(j=>j.n===n&&j.stored&&j.data.photos[0]?.blob);if(own)return own.data.photos[0].blob;
  if(!(await loadThumbKeys()).has('thumb:'+n))return null;
  const bytes=await transaction('readonly',(s,result)=>{const r=s.get('thumb:'+n);r.onsuccess=()=>result(r.result)});
  return bytes?new Blob([bytes],{type:'image/jpeg'}):null;
};
async function removeLocal(ids,verified,reason,kept){
  const chosen=jobs.filter(j=>ids.includes(j.id)&&!transfer?.ids.has(j.id));
  if(!chosen.length){toast(kept?'Rien n’a été supprimé. '+reason:'Aucune demande à supprimer.',!!kept);return}
  const pending=chosen.filter(j=>!j.link).length,doubtful=chosen.filter(j=>j.link&&!verified.has(j.id)).length;
  if(!confirm('Supprimer '+chosen.length+' demande(s) de cet appareil ? '
    +(pending?pending+' non envoyée(s) : leurs photos locales seront perdues. ':'')
    +(doubtful?doubtful+' envoyée(s) mais non vérifiée(s) dans Drive ('+reason+') : leurs photos locales pourraient être les seules copies. ':'')
    +(kept?kept+' envoi(s) non vérifié(s) sont conservés. ':'')+'Les fichiers Drive restent intacts.'))return;
  await keepThumbs(chosen.filter(j=>j.link)).catch(()=>{});
  jobs=jobs.filter(j=>!chosen.includes(j));
  for(const key of thumbCache.keys())if(chosen.some(j=>key.startsWith(j.id+':')))thumbCache.delete(key);
  await save(true,null,chosen);photosMoved(...chosen.map(j=>j.n));
  toast('File locale nettoyée.'+(kept?' '+kept+' envoi(s) non vérifié(s) conservé(s). '+reason:''),!!kept);
}
q('selectAll').onclick=()=>selectJobs(true);q('selectNone').onclick=()=>selectJobs(false);q('removeSelected').onclick=()=>removeJobs(jobs.filter(chosen).map(j=>j.id));q('removeSent').onclick=()=>removeJobs(jobs.filter(j=>j.link).map(j=>j.id),true);
for(const el of q('queueFilters').querySelectorAll('[data-filter]'))el.onclick=()=>{filter=el.dataset.filter;syncFilter()};
q('queueSearch').addEventListener('input',()=>{search=q('queueSearch').value.replace(/\D/g,'').replace(/^0+/,'');syncFilter()});
q('queueAdd').onclick=()=>run(()=>enqueue(false));q('queueNext').onclick=()=>run(()=>enqueue(true));q('batchZip').onclick=()=>run(exportBatch);q('batchShare').onclick=()=>run(shareBatch);q('batchPrompt').onclick=()=>run(()=>copy(promptFor(selected())));q('driveUpload').onclick=async()=>{try{if(!sessionValid())await connect()}catch(e){toast(e.message,true);return}withTransfer(()=>upload())};
q('transferPause').onclick=togglePause;q('transferClose').onclick=()=>{q('transferCard').hidden=true};
q('queueMore').onclick=()=>{if(!window.stockMenu?.())q('queueMenu').showModal()};
function setSelecting(on){selecting=on;document.body.classList.toggle('selecting',on);if(on)selectJobs(false);else syncFilter()}
q('selectMode').onclick=()=>setSelecting(!selecting);q('selectDone').onclick=()=>setSelecting(false);
q('searchToggle').onclick=()=>{const box=q('queueSearch'),on=box.hidden;box.hidden=!on;q('searchToggle').setAttribute('aria-expanded',String(on));if(on)box.focus();else if(search){box.value='';search='';syncFilter()}};
window.connectGoogle=()=>connect().catch(e=>toast(e.message,true));
const attempt=fn=>()=>Promise.resolve().then(fn).catch(e=>toast(e.message,true));
q('driveConnect').onclick=attempt(()=>connect());q('driveSwitch').onclick=attempt(()=>connect(true));q('driveDisconnect').onclick=attempt(disconnect);q('drivePick').onclick=attempt(pickFolder);
for(const id of ['oauthClient','driveParent','pickerKey'])q(id).addEventListener('change',()=>{if(id==='driveParent')folderName='';renderDrive();try{configSave()}catch{toast('Réglages non sauvegardés.',true)}});
try{const c=JSON.parse(localStorage.getItem('lucieDriveConfig')||'{}');q('oauthClient').value=c.client||'';q('driveParent').value=c.parent||'';q('pickerKey').value=c.key||'';folderName=c.folder||'';}catch{}
try{follow=JSON.parse(localStorage.getItem('lucieSuivi')||'{}')}catch{}
restoreSession();renderDrive();
const ready=storage.start().then(async()=>{await loadQueue();render()});ready.then(resumeTransfer,()=>{});ready.catch(()=>{toast('Stockage indisponible : garde la capture ouverte et exporte-la.',true)});
window.addEventListener('focus',()=>{if(!working&&store)withQueueLock(async()=>{if(!working&&await refreshState())render()}).catch(()=>{})});
window.addEventListener('online',resumeTransfer);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible')return;renderDrive();keepAwake();resumeTransfer()});
let registration;
function updateMessage(){q('updateStatus').textContent=registration?.waiting?'Mise à jour prête. Ferme toutes les fenêtres Lucie puis rouvre l’application. Les données restent conservées.':'Tu as la dernière version connue ('+document.querySelector('.pill').textContent+').';}
q('checkUpdate').onclick=async()=>{try{if(busy||working||transfer)throw Error('Attends la fin du traitement.');await persist();if(!registration)throw Error('Mise à jour indisponible hors HTTPS.');await registration.update();updateMessage()}catch(e){q('updateStatus').textContent=e.message}};
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(r=>{registration=r;updateMessage();r.addEventListener('updatefound',()=>{const w=r.installing;w?.addEventListener('statechange',()=>{if(w.state==='installed')updateMessage()})});r.update().catch(()=>{})}).catch(()=>{q('updateStatus').textContent='Mode hors ligne indisponible. Réessaie avec Internet.'});
})();
