'use strict';
(function (root) {
  const MODES = {new:'Nouvel article', replace_all:'Remplacer toutes les photos', append:'Ajouter des photos', replace_partial:'Remplacer certaines photos'};
  function driveId(value) {
    const raw = value.trim();
    if (!raw) return 'root';
    if (/^[A-Za-z0-9_-]+$/.test(raw)) return raw;
    let url;
    try { url = new URL(raw); } catch { throw Error('Colle une URL Google Drive ou un ID de dossier.'); }
    if (url.protocol !== 'https:' || url.hostname !== 'drive.google.com') throw Error('Utilise une URL de dossier drive.google.com.');
    const id = url.pathname.match(/\/folders\/([A-Za-z0-9_-]+)(?:\/|$)/)?.[1] || (url.pathname === '/open' ? url.searchParams.get('id') : null);
    if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) throw Error('Le lien doit désigner un dossier Drive.');
    return id;
  }
  function modeOf(job) { return job.data.fields.processingMode || 'new'; }
  function validate(mode, notes) {
    if (!MODES[mode]) throw Error('Choisis un mode de traitement.');
    if (mode === 'replace_partial' && !notes.trim()) throw Error('Précise les photos à remplacer et leur correspondance avec les nouvelles vues.');
  }
  // Defects chosen with one tap live on their own line of the notes, which Lucie already reads.
  const DEFECTS='Défauts à signaler : ';
  function splitNotes(notes) {
    const lines=String(notes||'').split('\n'), at=lines.findIndex(line=>line.startsWith(DEFECTS));
    if(at<0)return {defects:[],text:lines.join('\n').trim()};
    const defects=lines[at].slice(DEFECTS.length).replace(/\.\s*$/,'').split(',').map(s=>s.trim()).filter(Boolean);
    return {defects,text:lines.filter((_,i)=>i!==at).join('\n').trim()};
  }
  function joinNotes({defects,text}) {return [text,defects.length?DEFECTS+defects.join(', ')+'.':''].filter(Boolean).join('\n');}
  function extension(blob, name='') {
    const types={'image/png':'png','image/webp':'webp','image/jpeg':'jpg','image/heic':'heic','image/heif':'heif'};
    return types[blob.type] || (/\.(jpe?g|png|webp|heic|heif)$/i.exec(name)?.[1].toLowerCase()) || 'bin';
  }
  async function readOriginalBytes(blob) {
    if(byteCache.has(blob))return (await byteCache.get(blob)).bytes;
    // Older iPhone captures may still be backed by a temporary file.
    try {
      const bytes = await blob.arrayBuffer();
      if (bytes.byteLength === blob.size) return bytes;
    } catch {}
    if (typeof FileReader === 'function') {
      try {
        const bytes = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error);
          reader.onabort = () => reject(Error('Lecture annulée.'));
          reader.readAsArrayBuffer(blob);
        });
        if (bytes.byteLength === blob.size) return bytes;
      } catch {}
    }
    const url = URL.createObjectURL(blob);
    try {
      const response = await fetch(url);
      if (response.ok) {
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength === blob.size) return bytes;
      }
    } catch {
      // Report the same recovery advice for all local read failures.
    } finally {
      URL.revokeObjectURL(url);
    }
    throw Error('Impossible de lire la photo originale. Garde la demande dans la file et retrouve l’original dans Photos.');
  }
  const byteCache = new WeakMap();
  async function packBlob(blob) {
    if (!byteCache.has(blob)) {
      const pending = readOriginalBytes(blob).then(bytes => ({bytes,type:blob.type}));
      byteCache.set(blob,pending);
      pending.catch(()=>byteCache.delete(blob));
    }
    return byteCache.get(blob);
  }
  async function packData(data) {
    const photos=[];
    for (const photo of data.photos) {
      const {original,blob,...metadata}=photo;
      const source=original||blob;
      const packedOriginal=await packBlob(source);
      const packedBlob=source===blob?packedOriginal:await packBlob(blob);
      photos.push({...metadata,original:packedOriginal,blob:packedBlob});
    }
    return {...data,photos};
  }
  function unpackData(data) {
    if(!data)return data;
    return {...data,photos:(data.photos||[]).map(photo=>{
      const toBlob=value=>{
        if(value instanceof Blob)return value;
        if(!(value?.bytes instanceof ArrayBuffer))throw Error('Photo locale indisponible.');
        const blob=new Blob([value.bytes],{type:value.type});
        byteCache.set(blob,Promise.resolve(value));
        return blob;
      };
      const original=toBlob(photo.original||photo.blob);
      const blob=photo.blob===photo.original?original:toBlob(photo.blob);
      return {...photo,original,blob};
    })};
  }
  function rawFiles(job) {
    return job.data.photos.map((p,i) => {const blob=p.original||p.blob;return {name:`${job.n}-${String(i+1).padStart(2,'0')}-${/^[a-z]+$/.test(p.role)?p.role:'photo'}.${extension(blob,p.name)}`,blob};});
  }
  function instructions(job) {
    const mode=modeOf(job), notes=job.data.fields.processingNotes||'';
    validate(mode,notes);
    return {schema_version:1,studio_version:'0.4.0',request_id:job.id,article_number:job.n,mode,mode_label:MODES[mode],notes,created_at:job.createdAt,ready:true,photos:rawFiles(job).map((f,i)=>({position:i+1,name:f.name,original_name:job.data.photos[i].name||'',role:job.data.photos[i].role,...(job.data.photos[i].recovered?{recovered_from_preview:true}:{})})),preserve_originals:true,archive_previous_finals:true,publish_to_vinted:false,update_tracking:false};
  }
  function requestText(job) {
    const i=instructions(job);
    return `Article ${job.n} — ${i.mode_label}\nDemande : ${job.id}\n${i.notes ? 'Précisions : '+i.notes+'\n' : ''}Appliquer le prompt officiel Lucie. Les images sont des originaux à traiter. Conserver les originaux et archiver les anciennes vues finales avant remplacement. Pour un ajout ou remplacement, retrouver le dossier final existant sans doublon. En cas de cible ambiguë, demander une précision. Actualiser titre.txt, description.txt et annonce.json uniquement après contrôle. Ne pas modifier le suivi ni publier sur Vinted.\n${job.data.photos.some(p=>p.recovered)?'Certaines images ont été récupérées en JPEG depuis la vue disponible après une erreur de lecture ; elles sont signalées dans instructions.json.\n':''}Ordre des nouvelles photos :\n${i.photos.map(p=>p.position+'. '+p.name).join('\n')}\n`;
  }
  // An iPhone can close the storage of an app left in the background: every later access then fails until a restart.
  // It is opened again once, and the same work is done again, since a transaction is all or nothing.
  function keepOpen(open,now){
    let opening=null;
    const lost=error=>error?.name==='InvalidStateError'||error?.name==='UnknownError'&&/connection|database/i.test(error.message);
    const start=()=>opening||=open().finally(()=>{opening=null});
    return {start,async use(run){
      const used=now()||await start();
      try{return await run(used)}catch(error){if(!lost(error))throw error;return run(now()!==used?now():await start())}
    }};
  }
  const api={keepOpen,MODES,splitNotes,joinNotes,driveId,modeOf,validate,rawFiles,readOriginalBytes,packBlob,packData,unpackData,instructions,requestText};
  if(typeof module!=='undefined')module.exports=api;
  root.LucieCore=api;
})(globalThis);
