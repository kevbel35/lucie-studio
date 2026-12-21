let connection;
export async function database() {
  if(connection)return connection;
  connection=await new Promise((resolve,reject)=>{
    const r=indexedDB.open('lucie-republication',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('annonces',{keyPath:'id'});
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });return connection;
}
async function transaction(mode,action) {
  const db=await database();return new Promise((resolve,reject)=>{
    const tx=db.transaction('annonces',mode), req=action(tx.objectStore('annonces'));
    let value;req.onsuccess=()=>{value=req.result;};tx.oncomplete=()=>resolve(value);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Sauvegarde interrompue.'));
  });
}
export const all=()=>transaction('readonly',s=>s.getAll());
export const save=r=>transaction('readwrite',s=>s.put(r));
export const remove=id=>transaction('readwrite',s=>s.delete(id));

export const get=id=>transaction('readonly',s=>s.get(id));
export function summary(r){const {photos,description,...rest}=r;return {...rest,photoCount:Array.isArray(photos)?photos.length:0,photoBytes:(photos||[]).reduce((sum,p)=>sum+String(p.data||'').length,0)};}
export async function summaries(){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('annonces','readonly'),out=[],request=tx.objectStore('annonces').openCursor();request.onsuccess=()=>{const cursor=request.result;if(cursor){out.push(summary(cursor.value));cursor.continue();}};request.onerror=()=>reject(request.error);tx.oncomplete=()=>resolve(out);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Lecture interrompue.'));});}
