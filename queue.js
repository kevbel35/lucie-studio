'use strict';
(() => {
const q=id=>document.getElementById(id), C=LucieCore;
let jobs=[], store, token='', expires=0, working=false, queueURLs=[]; const thumbCache=new Map();let thumbTail=Promise.resolve();
function openQueue(){return new Promise((resolve,reject)=>{const r=indexedDB.open('LucieStudioQueue',1);r.onupgradeneeded=()=>r.result.createObjectStore('jobs');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
// Keep the legacy queue untouched. Store new original bytes once, and only load them by request.
const stateKey='queueState';
let queueRevision=null,stateStamp=null;
function transaction(mode,operation){
  return new Promise((resolve,reject)=>{
    const tx=store.transaction('jobs',mode);
    let value;
    tx.oncomplete=()=>resolve(value);
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(tx.error);
    try{operation(tx.objectStore('jobs'),result=>{value=result})}
    catch(error){tx.abort();reject(error)}
  });
}
function applyState(state){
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
  if(state?.layout===2){
    const byId=new Map(jobs.map(j=>[j.id,j]));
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
async function storeRecord(job,record){
  const previous={data:job.data,stored:job.stored};
  job.stored=true;job.data={...record.header.data,photos:record.header.data.photos.map(p=>({...p,blob:p.preview?new Blob([p.preview],{type:'image/jpeg'}):null}))};
  try{await save(true,record)}catch(error){Object.assign(job,previous);throw error}
}
async function fullJob(job){
  if(!job.stored){
    const records=await transaction('readonly',(s,result)=>{const r=s.get('queue');r.onsuccess=()=>result(r.result)});
    const fresh=records?.find(row=>(row.id||'legacy-'+row.n)===job.id);
    if(!fresh)throw Error('Les photos de cette demande sont indisponibles.');
    return {...job,data:fresh.data};
  }
  const data=await transaction('readonly',(s,result)=>{const r=s.get(dataKey(job.id));r.onsuccess=()=>result(r.result)});
  if(!data)throw Error('Les photos de cette demande sont indisponibles.');
  return {...job,data:C.unpackData(data)};
}
async function save(structure=false,record=null,removed=[]){
  const revision=structure?crypto.randomUUID():queueRevision;
  const state={layout:2,revision,stamp:crypto.randomUUID(),rows:jobs.map(({id,selected,link,remote,error,stored})=>({id,selected,link,remote,error,stored:!!stored}))};
  await transaction('readwrite',s=>{
    if(record){
      s.put(record.packed,dataKey(record.header.id));
      s.put(record.header,headerKey(record.header.id));
    }
    for(const job of removed)if(job.stored){s.delete(dataKey(job.id));s.delete(headerKey(job.id))}
    if(structure&&!jobs.some(job=>!job.stored))s.delete('queue');
    s.put(state,stateKey);
  });
  queueRevision=revision;
  stateStamp=state.stamp;
}
function syncSelection(){
  const selected=new Set(jobs.filter(j=>j.selected!==false).map(j=>j.id));
  q('queueCount').textContent=jobs.length+' demande(s) · '+selected.size+' sélectionnée(s)';
  for(const el of q('queueList').querySelectorAll('input[type=checkbox]')){
    el.checked=selected.has(el.dataset.job);el.disabled=working;
  }
  for(const el of q('queueList').querySelectorAll('button'))el.disabled=working;
  for(const id of ['selectAll','selectNone','removeSelected','removeSent','queueAdd','queueNext','driveUpload','batchZip','batchShare','batchPrompt','checkUpdate'])q(id).disabled=working;
  q('driveUpload').textContent='Envoyer ou vérifier sur Drive ('+jobs.filter(j=>selected.has(j.id)&&(!j.link||j.remote)).length+')';
}
function thumbnail(key,blob){if(thumbCache.has(key))return thumbCache.get(key);const promise=thumbTail.then(async()=>{try{const img=await bitmap(blob);const scale=Math.min(1,180/Math.max(img.width,img.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);img.close?.();return await new Promise((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('Aperçu indisponible')),'image/jpeg',.78));}catch{return null}});thumbTail=promise;thumbCache.set(key,promise);return promise;}
function normalize(){for(const j of jobs){j.id ||= 'legacy-'+j.n;j.createdAt ||= '1970-01-01T00:00:00.000Z';}}
function btn(label,fn){return button(label,label,()=>run(fn),working)}
function render(){queueURLs.forEach(URL.revokeObjectURL);queueURLs=[];const list=q('queueList');list.replaceChildren();q('queueCount').textContent=jobs.length+' demande(s)';for(const j of jobs){const line=E('div');line.className='queueRow';const check=E('input');check.type='checkbox';check.checked=j.selected!==false;check.disabled=working;check.setAttribute('aria-label','Sélectionner article '+j.n);check.dataset.job=j.id;check.onchange=()=>{const checked=check.checked;selectJobs(checked,j.id)};const label=E('div');label.className='queueLabel';const title=E('strong');title.textContent='Article '+j.n;const sub=E('small');sub.textContent=j.data.photos.length+' photos · '+C.MODES[C.modeOf(j)]+' · '+(j.link?'Envoyé':j.error?'À reprendre':j.remote?'Envoi commencé':'En attente');label.append(title,sub);line.append(check,label,btn('Ouvrir',()=>load(j.id)),btn('Retirer',async()=>{if(confirm('Retirer cette demande de la file locale ? Les fichiers Drive restent intacts.')){jobs=jobs.filter(x=>x.id!==j.id);await save(true,null,[j])}}));const thumbs=E('div');thumbs.className='queueThumbs';for(const p of j.data.photos.slice(0,6)){const im=E('img');im.alt='Aperçu article '+j.n;im.loading='lazy';im.decoding='async';thumbs.append(im);const source=p.blob||p.original;if(source instanceof Blob)(j.stored?Promise.resolve(source):thumbnail(j.id+':'+j.data.photos.indexOf(p),source)).then(b=>{if(!im.isConnected||!b)return;const url=URL.createObjectURL(b);queueURLs.push(url);im.src=url;});}line.append(thumbs);if(j.error){const error=E('small');error.textContent=j.error;line.append(error);if(j.error.includes('Impossible de lire la photo originale'))line.append(btn('Récupérer les photos',()=>recoverPhotos(j.id)))}if(j.link){const a=E('a');a.href=j.link;a.textContent='Voir dans Drive';a.target='_blank';a.rel='noopener';line.append(a)}list.append(line)}syncSelection();q('queueEmpty').hidden=jobs.length>0;}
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
      for(const job of jobs)if(id===undefined||job.id===id)job.selected=value;
      try{await save()}catch(error){await loadQueue();throw error}
      if(refreshed)render();else syncSelection();
    });
  }catch(error){render();toast(error.message,true)}
}
async function enqueue(next){if(busy)throw Error('Attends la fin du chargement des photos.');const n=number();if(!n||!photos.length)throw Error('Numéro et photos requis.');C.validate(val('processingMode'),val('processingNotes'));if(next&&n===999999)throw Error('Numéro maximal atteint. Utilise Ajouter sans changer le numéro.');
const captured=new Set(photos);const j={id:crypto.randomUUID(),createdAt:new Date().toISOString(),n,data:snapshot(),selected:true,link:null};const record=await prepareRecord(j,j.data);jobs.push(j);await storeRecord(j,record);
// Clear only after the snapshot commits to IndexedDB, and only what it contains:
// photos or text added while it was being written belong to the capture that follows.
captured.forEach(revoke);photos=photos.filter(p=>!captured.has(p));photos.forEach((p,i)=>{p.role=i===0?'face':i===1?'dos':'detail'});
const untouched=k=>q(k).value===j.data.fields[k];for(const k of FIELDS)if(!['maxSize','quality','processingMode','article'].includes(k)&&untouched(k))set(k,'');if(untouched('processingMode'))set('processingMode','new');if(untouched('article'))set('article',next?n+1:n);q('reviewPhotos').checked=false;q('reviewText').checked=false;q('jsonPaste').value='';renderPhotos();go(0);q('processingMode').dispatchEvent(new Event('change'));await persist();navigator.storage?.persist?.().catch(()=>{});toast('Article '+n+' enregistré.');}
async function load(id){if(busy)throw Error('Traitement photo en cours.');const entry=jobs.find(x=>x.id===id);if(!entry)return;const j=await fullJob(entry);if((photos.length||val('title')||val('description'))&&!confirm('Ouvrir cette copie ? La capture actuelle sera remplacée. Enregistre-la d’abord si nécessaire.'))return;photos.forEach(revoke);for(const k of FIELDS)set(k,j.data.fields[k]??(k==='processingMode'?'new':''));photos=j.data.photos.map(p=>({...p,url:null}));lastId=Math.max(j.data.lastId||0,...photos.map(p=>p.id),0);q('reviewPhotos').checked=!!j.data.reviewPhotos;q('reviewText').checked=!!j.data.reviewText;renderPhotos();go(0);q('processingMode').dispatchEvent(new Event('change'));await persist();toast('Copie ouverte. Un nouvel ajout créera une demande distincte.');}
async function removeLocal(sentOnly){const chosen=jobs.filter(j=>sentOnly?!!j.link:j.selected!==false);if(!chosen.length){toast('Aucune demande à supprimer.');return}const pending=chosen.filter(j=>!j.link).length;if(!confirm('Supprimer '+chosen.length+' demande(s) de cet appareil ? '+(pending?pending+' non envoyée(s) : leurs photos locales seront perdues. ':'')+'Les fichiers Drive restent intacts.'))return;const ids=new Set(chosen.map(j=>j.id));jobs=jobs.filter(j=>!ids.has(j.id));for(const key of thumbCache.keys())if(chosen.some(j=>key.startsWith(j.id+':')))thumbCache.delete(key);await save(true,null,chosen);toast('File locale nettoyée.');}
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
  const record=await prepareRecord(entry,next);
  await storeRecord(entry,record);
  entry.error=null;await save();
  toast(count?count+' photo(s) récupérée(s) en JPEG. Relance l’envoi.':'Originaux récupérés. Relance l’envoi.');
}
function selected(){const a=jobs.filter(j=>j.selected!==false);if(!a.length)throw Error('Sélectionne au moins un article.');return a}
function promptFor(a){return 'Lucie : appliquer le prompt officiel https://docs.google.com/document/d/1M_KG_K-DyWM_yL10c5QZ9pzQ8PMuK0gcRFv8smp7T9w/edit. Lire instructions.json pour chaque demande prête ; ne pas traiter un dépôt incomplet.\n\n'+a.map(j=>C.requestText(j)+(j.link?'Originaux : '+j.link:'Photos à joindre ou envoi à terminer.')).join('\n\n')}
function instructionFiles(j){return [{name:'DEMANDE.txt',blob:new Blob([C.requestText(j)],{type:'text/plain;charset=utf-8'})},{name:'instructions.json',blob:new Blob([JSON.stringify(C.instructions(j),null,2)],{type:'application/json'})}]}
async function exportBatch(){const a=selected();const files=[];for(const entry of a){const j=await fullJob(entry);files.push(...[...C.rawFiles(j),...instructionFiles(j)].map(f=>({...f,name:'Article '+j.n+' - '+j.id+'/'+f.name})))}files.push({name:'LIRE-MOI.txt',blob:new Blob([promptFor(a)],{type:'text/plain'})});download(await makeZip(files),'Lucie-lot-originaux.zip')}
async function shareBatch(){const a=selected();const files=[];for(const entry of a){const j=await fullJob(entry);files.push(...C.rawFiles(j).map(f=>new File([f.blob],j.id+'-'+f.name,{type:f.blob.type})))}if(!navigator.canShare?.({files}))throw Error('Partage indisponible : utilise le ZIP ou Drive.');await navigator.share({files,text:promptFor(a),title:'Lucie — articles à traiter'})}
const cfg=()=>({client:q('oauthClient').value.trim(),parent:q('driveParent').value.trim()});
function configSave(){localStorage.setItem('lucieDriveConfig',JSON.stringify(cfg()))}
async function connect(){const {client}=cfg();if(!client.endsWith('.apps.googleusercontent.com'))throw Error('Renseigne ton ID client OAuth Web.');if(!window.google?.accounts?.oauth2)throw Error('Google Identity non chargé. Vérifie Internet et HTTPS.');configSave();await new Promise((resolve,reject)=>{const c=google.accounts.oauth2.initTokenClient({client_id:client,scope:'https://www.googleapis.com/auth/drive.file',callback:r=>{if(r.error)reject(Error('Connexion Google refusée.'));else{token=r.access_token;expires=Date.now()+Number(r.expires_in||3600)*1000;resolve()}},error_callback:()=>reject(Error('Connexion Google annulée ou fenêtre bloquée.'))});c.requestAccessToken({prompt:'consent'})});q('driveState').textContent='Connecté pour cette session';}
async function api(path,opts={}){if(!token||Date.now()>expires-60000)throw Error('Reconnecte Google dans Réglages, puis relance l’envoi.');let r;try{r=await fetch('https://www.googleapis.com/'+path,{...opts,headers:{Authorization:'Bearer '+token,...opts.headers},signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(120000):undefined})}catch(cause){const e=Error('Connexion interrompue : '+(cause?.name||'réseau')+'. La reprise conserve les fichiers déjà déposés.');e.transient=true;throw e}if(!r.ok){const e=Error(r.status===403?'Drive : accès refusé ou quota atteint. Vérifie le dossier dans Réglages.':r.status===401?'Session expirée : reconnecte Google.':'Drive : erreur '+r.status+'. Réessaie l’envoi.');e.status=r.status;throw e}return r.json()}
async function existing(id){try{return await api('drive/v3/files/'+encodeURIComponent(id)+'?fields=id,name,mimeType,size,parents,trashed,appProperties')}catch(e){if(e.status===404)return null;throw e}}
function verify(meta,j,name,parent,size){if(meta.trashed||meta.name!==name||!meta.parents?.includes(parent)||meta.appProperties?.lucie_request!==j.id||(size!==undefined&&Number(meta.size)!==size))throw Error('Le dépôt Drive a été modifié. Vérifie le dossier avant de reprendre ; aucun fichier écrasé.');}
async function createOnce(j,id,name,parent,blob){let current=await existing(id);if(current){if(!blob&&current.trashed)return false;verify(current,j,name,parent,blob?.size);return true}
const metadata={id,name,parents:[parent],appProperties:{lucie_request:j.id}};
try{if(!blob){metadata.mimeType='application/vnd.google-apps.folder';await api('drive/v3/files?fields=id',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(metadata)})}
else{
  const boundary='lucie_'+crypto.randomUUID();
  const encoder=new TextEncoder();
  const header=encoder.encode('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(metadata)+'\r\n--'+boundary+'\r\nContent-Type: '+(blob.type||'application/octet-stream')+'\r\n\r\n');
  const footer=encoder.encode('\r\n--'+boundary+'--\r\n');
  // IndexedDB can restore a disk-backed File. Read its bytes before handing the body to WebKit.
  const bytes=new Uint8Array(await C.readOriginalBytes(blob));
  const body=new Uint8Array(header.length+bytes.length+footer.length);
  body.set(header);
  body.set(bytes,header.length);
  body.set(footer,header.length+bytes.length);
  await api('upload/drive/v3/files?uploadType=multipart&fields=id',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
}}
catch(e){
  if(e.status!==409)throw e;
  current=await existing(id);
  if(!blob&&(!current||current.trashed))return false;
  if(!current)throw e;
  verify(current,j,name,parent,blob?.size);
}
return true;
}
async function reserveDeposit(j,parent,count){
  const {ids}=await api('drive/v3/files/generateIds?count='+(count+1)+'&space=drive&type=files');
  if(ids?.length!==count+1)throw Error('Impossible de préparer les identifiants Drive.');
  j.remote={parent,folderId:ids[0],fileIds:ids.slice(1),folderName:'Lucie - originaux - Article '+String(j.n).padStart(4,'0')+' - '+j.id};
  await save();
}
function driveQueryLiteral(value){
  return "'"+value.replaceAll("\\","\\\\").replaceAll("'","\\'")+"'";
}
async function ensureNoActiveDeposit(j){
  const {parent,folderName}=j.remote;
  const query="trashed = false and mimeType = 'application/vnd.google-apps.folder' and (appProperties has { key='lucie_request' and value="+driveQueryLiteral(j.id)+" } or ("+driveQueryLiteral(parent)+" in parents and name = "+driveQueryLiteral(folderName)+"))";
  const params=new URLSearchParams({q:query,fields:'nextPageToken,incompleteSearch,files(id)',includeItemsFromAllDrives:'true',supportsAllDrives:'true'});
  do{
    const page=await api('drive/v3/files?'+params);
    if(page.incompleteSearch||!Array.isArray(page.files))throw Error('Drive n’a pas pu vérifier les doublons. Réessaie l’envoi.');
    if(page.files.length)throw Error('Un dossier Drive actif existe pour cette demande. Vérifie-le avant de reprendre.');
    if(!page.nextPageToken)return;
    params.set('pageToken',page.nextPageToken);
  }while(true);
}
async function ensureDeposit(j,parent,count){
  if(!j.remote)await reserveDeposit(j,parent,count);
  if(j.remote.parent!==parent)throw Error('Cette demande a commencé dans un autre dossier. Rétablis sa destination pour la reprendre.');
  const createFolder=()=>createOnce(j,j.remote.folderId,j.remote.folderName,j.remote.parent);
  if(await createFolder())return;
  // A deleted folder can leave a reserved ID that Drive will no longer accept.
  await ensureNoActiveDeposit(j);
  await reserveDeposit(j,parent,count);
  if(!await createFolder())throw Error('Drive n’a pas accepté le nouvel identifiant du dossier. Réessaie l’envoi.');
}
async function retry(fn){for(let i=0;;i++){try{return await fn()}catch(e){if(i>=2||!(e.transient||e.status===429||e.status>=500))throw e;await new Promise(r=>setTimeout(r,700*Math.pow(2,i)))}}}
async function upload(){if(busy)throw Error('Attends la fin du traitement photo.');const a=selected().filter(j=>!j.link||j.remote);if(!a.length){toast('La sélection est déjà envoyée.');return}q('transferStatus').textContent='Préparation du transfert…';const parentInput=C.driveId(cfg().parent);configSave();const parent=await api('drive/v3/files/'+encodeURIComponent(parentInput)+'?fields=id,mimeType,capabilities(canAddChildren)');if(parent.mimeType!=='application/vnd.google-apps.folder'||parent.capabilities?.canAddChildren===false)throw Error('Destination Drive inaccessible en écriture. Essaie Mon Drive (champ vide).');let failures=0,done=0;
for(const j of a){let stage='Préparation du dossier';try{
if(j.link){
  const folder=await existing(j.remote.folderId);
  if(folder&&!folder.trashed){verify(folder,j,j.remote.folderName,j.remote.parent);if(j.error){j.error=null;await save()}continue}
  j.link=null;await save();
}
let source=await fullJob(j);
if(!j.stored){
  // Read legacy bytes before network operations and pin them in an independent binary record.
  const record=await prepareRecord(j,source.data);
  await storeRecord(j,record);
  source={...j,data:C.unpackData(record.packed)};
}
const files=[...C.rawFiles(source),...instructionFiles(source)];
await ensureDeposit(j,parent.id,files.length);
for(let i=0;i<files.length;i++){stage=files[i].name;q('transferStatus').textContent='Article '+(done+1)+'/'+a.length+' · n° '+j.n+' · fichier '+(i+1)+'/'+files.length;await retry(()=>createOnce(j,j.remote.fileIds[i],files[i].name,j.remote.folderId,files[i].blob))}
j.link='https://drive.google.com/drive/folders/'+j.remote.folderId;j.error=null;await save();
}catch(e){failures++;j.error=stage+' — '+e.message;await save()}finally{done++;}}
q('transferStatus').textContent=failures?failures+' demande(s) à reprendre. Les envois terminés restent conservés.':'Envoi terminé. Copie la demande pour Lucie dans ChatGPT.';toast(failures?'Certains envois restent à reprendre.':'Sélection envoyée sur Drive.',!!failures);}
q('selectAll').onclick=()=>selectJobs(true);q('selectNone').onclick=()=>selectJobs(false);q('removeSelected').onclick=()=>run(()=>removeLocal(false));q('removeSent').onclick=()=>run(()=>removeLocal(true));
q('queueAdd').onclick=()=>run(()=>enqueue(false));q('queueNext').onclick=()=>run(()=>enqueue(true));q('batchZip').onclick=()=>run(exportBatch);q('batchShare').onclick=()=>run(shareBatch);q('batchPrompt').onclick=()=>run(()=>copy(promptFor(selected())));q('driveUpload').onclick=()=>run(upload);
q('driveConnect').onclick=()=>connect().catch(e=>toast(e.message,true));
q('darkMode').onclick=()=>{document.documentElement.classList.toggle('dark');localStorage.setItem('lucieDark',document.documentElement.classList.contains('dark')?'1':'0')};
for(const id of ['oauthClient','driveParent'])q(id).addEventListener('change',()=>{try{configSave()}catch{toast('Réglages non sauvegardés.',true)}});
try{const c=JSON.parse(localStorage.getItem('lucieDriveConfig')||'{}');q('oauthClient').value=c.client||'';q('driveParent').value=c.parent||'';document.documentElement.classList.toggle('dark',localStorage.getItem('lucieDark')==='1')}catch{}
const ready=openQueue().then(async d=>{store=d;await loadQueue();render()});ready.catch(()=>{q('queueEmpty').textContent='Stockage indisponible : conserve la capture et exporte-la.'});
window.addEventListener('focus',()=>{if(!working&&store)withQueueLock(async()=>{if(!working&&await refreshState())render()}).catch(()=>{})});
let registration;
function updateMessage(){q('updateStatus').textContent=registration?.waiting?'Mise à jour prête. Ferme toutes les fenêtres Lucie puis rouvre l’application. Les données restent conservées.':'Version installée : v0.4.7. Aucune mise à jour en attente.';}
q('checkUpdate').onclick=async()=>{try{if(busy||working)throw Error('Attends la fin du traitement.');await persist();if(!registration)throw Error('Mise à jour indisponible hors HTTPS.');await registration.update();updateMessage()}catch(e){q('updateStatus').textContent=e.message}};
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(r=>{registration=r;updateMessage();r.addEventListener('updatefound',()=>{const w=r.installing;w?.addEventListener('statechange',()=>{if(w.state==='installed')updateMessage()})});r.update().catch(()=>{})}).catch(()=>{q('updateStatus').textContent='Mode hors ligne indisponible. Réessaie avec Internet.'});
})();
