let connection;
export async function database() {
  if(connection)return connection;
  connection=await new Promise((resolve,reject)=>{
    const r=indexedDB.open('lucie-republication',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('annonces',{keyPath:'id'});
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });return connection;
}
const run=(db,store,mode,action)=>new Promise((resolve,reject)=>{
  const tx=db.transaction(store,mode),req=action(tx.objectStore(store));
  let value;if(req)req.onsuccess=()=>{value=req.result;};tx.oncomplete=()=>resolve(value);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Sauvegarde interrompue.'));
});
const transaction=async(mode,action)=>run(await database(),'annonces',mode,action);
export const all=()=>transaction('readonly',s=>s.getAll());
export const get=id=>transaction('readonly',s=>s.get(id));

// Résumés sans photos, dans une base à part : la base des fiches garde sa version et sa forme,
// donc une ancienne extension peut toujours la lire. Tout ce qui est ici peut être recalculé.
let notes;
const summaryBase=()=>notes??=new Promise((resolve,reject)=>{
  const r=indexedDB.open('lucie-resumes',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('resumes',{keyPath:'id'});
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
}).catch(e=>{notes=null;throw e;});
export function summary(r){const {photos,description,...rest}=r;return {...rest,photoCount:Array.isArray(photos)?photos.length:0,photoBytes:(photos||[]).reduce((sum,p)=>sum+String(p.data||'').length,0)};}
async function thumbnail(photo){
  if(!photo?.data||typeof OffscreenCanvas==='undefined')return '';
  try{
    const image=await createImageBitmap(await(await fetch(photo.data)).blob(),{resizeWidth:184,resizeQuality:'medium'});
    const canvas=new OffscreenCanvas(image.width,image.height);canvas.getContext('2d').drawImage(image,0,0);image.close();
    const blob=await canvas.convertToBlob({type:'image/jpeg',quality:.72});
    return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});
  }catch{return '';}
}
async function note(r){const s={...summary(r),thumb:await thumbnail(r.photos?.[0])};try{await run(await summaryBase(),'resumes','readwrite',store=>store.put(s));}catch{}return s;}
export async function save(r){await transaction('readwrite',s=>s.put(r));await note(r);}
export async function remove(id){await transaction('readwrite',s=>s.delete(id));try{await run(await summaryBase(),'resumes','readwrite',s=>s.delete(id));}catch{}}

// Une fiche n’est relue en entier que si son résumé manque.
export async function summaries(){
  const ids=await transaction('readonly',s=>s.getAllKeys());let known=new Map();
  try{known=new Map((await run(await summaryBase(),'resumes','readonly',s=>s.getAll())).map(s=>[s.id,s]));}catch{}
  const out=[];
  for(const id of ids){if(known.has(id)){out.push(known.get(id));continue;}const r=await get(id);if(r)out.push(summary(r));}
  return out;
}
// Rattrape sans gêner l’écran les résumés manquants ou anciens (première ouverture, retour à une ancienne version).
export async function refreshSummaries(pause=()=>new Promise(r=>setTimeout(r,60))){
  const base=await summaryBase();let changed=0;
  for(const id of await transaction('readonly',s=>s.getAllKeys())){
    await pause();const old=await run(base,'resumes','readonly',s=>s.get(id)),r=await get(id);if(!r)continue;
    const fresh=summary(r);if(old&&typeof old.thumb==='string'&&old.updated===fresh.updated&&old.status===fresh.status&&old.photoCount===fresh.photoCount)continue;
    await note(r);changed++;
  }
  const kept=new Set(await transaction('readonly',s=>s.getAllKeys()));
  for(const id of await run(base,'resumes','readonly',s=>s.getAllKeys()))if(!kept.has(id))await run(base,'resumes','readwrite',s=>s.delete(id));
  return changed;
}
