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
  function extension(blob, name='') {
    const types={'image/png':'png','image/webp':'webp','image/jpeg':'jpg','image/heic':'heic','image/heif':'heif'};
    return types[blob.type] || (/\.(jpe?g|png|webp|heic|heif)$/i.exec(name)?.[1].toLowerCase()) || 'bin';
  }
  async function readOriginalBytes(blob) {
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
  function rawFiles(job) {
    return job.data.photos.map((p,i) => {const blob=p.original||p.blob;return {name:`${job.n}-${String(i+1).padStart(2,'0')}-${/^[a-z]+$/.test(p.role)?p.role:'photo'}.${extension(blob,p.name)}`,blob};});
  }
  function instructions(job) {
    const mode=modeOf(job), notes=job.data.fields.processingNotes||'';
    validate(mode,notes);
    return {schema_version:1,studio_version:'0.4.0',request_id:job.id,article_number:job.n,mode,mode_label:MODES[mode],notes,created_at:job.createdAt,ready:true,photos:rawFiles(job).map((f,i)=>({position:i+1,name:f.name,original_name:job.data.photos[i].name||'',role:job.data.photos[i].role})),preserve_originals:true,archive_previous_finals:true,publish_to_vinted:false,update_tracking:false};
  }
  function requestText(job) {
    const i=instructions(job);
    return `Article ${job.n} — ${i.mode_label}\nDemande : ${job.id}\n${i.notes ? 'Précisions : '+i.notes+'\n' : ''}Appliquer le prompt officiel Lucie. Les images sont des originaux à traiter. Conserver les originaux et archiver les anciennes vues finales avant remplacement. Pour un ajout ou remplacement, retrouver le dossier final existant sans doublon. En cas de cible ambiguë, demander une précision. Actualiser titre.txt, description.txt et annonce.json uniquement après contrôle. Ne pas modifier le suivi ni publier sur Vinted.\nOrdre des nouvelles photos :\n${i.photos.map(p=>p.position+'. '+p.name).join('\n')}\n`;
  }
  const api={MODES,driveId,modeOf,validate,rawFiles,readOriginalBytes,instructions,requestText};
  if(typeof module!=='undefined')module.exports=api;
  root.LucieCore=api;
})(globalThis);
