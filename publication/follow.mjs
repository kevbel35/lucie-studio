// Où en est chaque article après l’iPhone : prêt, en ligne ou vendu. Lecture seule de Drive et du suivi.
import {folderID} from './drive-online.mjs';
import {normalizeNumber,request} from './stock.mjs';
const FILES='https://www.googleapis.com/drive/v3/files';
async function list(session,q,fields,fetcher){
 const out=[],seen=new Set();let page;
 do{
  const u=new URL(FILES);u.searchParams.set('q',q);u.searchParams.set('fields',`nextPageToken,incompleteSearch,files(${fields})`);u.searchParams.set('pageSize','1000');if(page)u.searchParams.set('pageToken',page);
  const data=await request(session,u.href,fetcher);if(data.incompleteSearch||!Array.isArray(data.files))throw Error('Liste Drive incomplète.');
  out.push(...data.files);page=data.nextPageToken;if(out.length>10000||page&&seen.has(page))throw Error('Liste Drive trop longue.');if(page)seen.add(page);
 }while(page);
 return out;
}
// Un article est prêt quand ChatGPT a déposé annonce.json dans son dossier « Article N ».
export async function readReady(root,session,fetcher=fetch){
 const id=folderID(root),[folders,files]=await Promise.all([
  list(session,`'${id}' in parents and trashed = false and mimeType = 'application/vnd.google-apps.folder'`,'id,name',fetcher),
  list(session,"name = 'annonce.json' and trashed = false",'id,parents',fetcher)]);
 const done=new Set(files.flatMap(f=>f.parents||[])),numbers=new Set();
 for(const f of folders){const n=normalizeNumber(/^Article\s+(\d+)(?=\s|[—–-]|$)/i.exec(f.name||'')?.[1]);if(n&&done.has(f.id))numbers.add(n);}
 return numbers;
}
// L’iPhone reçoit seulement un numéro, un de ces trois mots et la date du changement.
export function followStates({rows=[],ready=new Set(),previous={},now=Date.now()}){
 const next={};
 const put=(n,state)=>{next[n]=previous?.[n]?.state===state?previous[n]:{state,at:now};};
 for(const n of ready)put(n,'pret');
 for(const row of rows){if(row.sold)put(row.number,'vendu');else if(row.vinted)put(row.number,'ligne');}
 return next;
}
// Le stockage de Chrome peut changer l’ordre des clés : seule la valeur compte.
const flat=follow=>Object.entries(follow||{}).map(([n,f])=>n+f?.state+f?.at).sort().join();
export const sameFollow=(a,b)=>flat(a)===flat(b);
