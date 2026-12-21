import {folderID} from './drive-online.mjs';
export const SHEET_ID='1KZrlg6nCGEzTm616shZ-q1CU4Zqb6Vyv1-h0toiKMDM';
const STOCK_RANGES=["'Ventes'!A8:W2000","'Archive finalisation'!A1:C2000"];
export function normalizeNumber(value){const s=String(value??'').trim();return /^\d{1,8}$/.test(s)&&Number(s)>0?String(Number(s)):'';}
const falseValue=v=>v===false||String(v).trim().toUpperCase()==='FALSE'||String(v).trim().toUpperCase()==='FAUX';
const blank=v=>v==null||String(v).trim()==='';
function columns(values,required,tab){const header=values?.[0]||[],ix=required.map(k=>header.indexOf(k)),missing=required.filter((k,i)=>ix[i]<0);if(missing.length)throw Error(`Colonnes de suivi non reconnues dans l’onglet ${tab} (${missing.join(', ')}) : import bloqué.`);return ix;}
// « Finalisée » est tenue dans l’onglet Archive finalisation. Une seule ligne vraie ou incertaine suffit à bloquer le numéro.
function archivedRows(values){
 const [number,done]=columns(values,['Numéro','Finalisée'],'Archive finalisation'),rows=new Map();
 for(const r of values.slice(1)){const n=normalizeNumber(r[number]);if(n)rows.set(n,rows.get(n)!==false&&falseValue(r[done]));}
 return rows;
}
// Un numéro absent de l’archive est jugé sur l’onglet Ventes seul : les nouveaux articles n’y figurent pas forcément.
export function eligibleRows(values,archive){
 const ix=columns(values,['Numéro','Prix de vente (€)','Vendu','Date de vente'],'Ventes'),archived=archivedRows(archive);
 const rows=new Map();for(const r of values.slice(1)){const n=normalizeNumber(r[ix[0]]);if(!n)continue;const ok=falseValue(r[ix[2]])&&blank(r[ix[1]])&&blank(r[ix[3]])&&archived.get(n)!==false;rows.set(n,rows.has(n)?false:ok);}
 return rows;
}
export function sheetMetadata(values){
 const header=values?.[0]||[], keys={brand:"Marque",item:"Article / lot",size:"Taille",condition:"État",category:"Catégorie",price:"Prix annoncé (€)"};const n=header.indexOf("Numéro"),map=new Map();for(const r of values.slice(1)){const id=normalizeNumber(r[n]);if(!id)continue;const meta={};for(const [k,h] of Object.entries(keys)){const i=header.indexOf(h);if(i>=0)meta[k]=r[i];}map.set(id,meta);}return map;
}
export function filterStock(entries,rows,metadata=new Map()){const byNumber=new Map();for(const e of entries){const n=normalizeNumber(/^Article\s+(\d+)(?=\s|[—–-]|$)/i.exec(e.name||'')?.[1]);if(!n)continue;const list=byNumber.get(n)||[];list.push(e);byNumber.set(n,list);}const available=[];for(const [number,items] of byNumber){if(items.length!==1||rows.get(number)!==true)continue;const e=items[0];available.push({number,id:e.id,name:e.name,meta:metadata.get(number)||{},url:'https://drive.google.com/drive/folders/'+e.id});}available.sort((a,b)=>Number(a.number)-Number(b.number));return {available,excluded:entries.length-available.length};}
async function request(session,url,fetcher=fetch){
 if(!session?.token||session.expiresAt<=Date.now())throw Error("Session Google absente ou expirée. Reconnecte Drive.");const res=await fetcher(url,{headers:{Authorization:"Bearer "+session.token},credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(30000)});if(!res.ok)throw Error(res.status===401?"Session Google expirée.":res.status===403?"Accès refusé : vérifie que Google Sheets API et Drive API sont activées.":res.status===429?"Quota Google atteint.":"Lecture Google impossible ("+res.status+").");return res.json();
}
export async function readStockRows(session,fetcher=fetch){const data=await request(session,"https://sheets.googleapis.com/v4/spreadsheets/"+SHEET_ID+"/values:batchGet?"+new URLSearchParams([...STOCK_RANGES.map(r=>["ranges",r]),["valueRenderOption","UNFORMATTED_VALUE"]]),fetcher);if(data.valueRanges?.length!==STOCK_RANGES.length)throw Error("Lecture du suivi incomplète : import bloqué.");const [sales,archive]=data.valueRanges.map(r=>r.values);return {rows:eligibleRows(sales,archive),metadata:sheetMetadata(sales)};}
export async function listAvailableStock(root,session,fetcher=fetch){
 if(!session?.token||session.expiresAt<=Date.now())throw Error('Session Google absente ou expirée. Reconnecte Drive.');
 const id=folderID(root);const get=url=>request(session,url,fetcher);const {rows,metadata}=await readStockRows(session,fetcher);
 const entries=[],seen=new Set();let page;do{const u=new URL('https://www.googleapis.com/drive/v3/files');u.searchParams.set('q',`'${id}' in parents and trashed = false and mimeType = 'application/vnd.google-apps.folder'`);u.searchParams.set('fields','nextPageToken,incompleteSearch,files(id,name,mimeType)');u.searchParams.set('pageSize','1000');if(page)u.searchParams.set('pageToken',page);const r=await get(u.href);if(r.incompleteSearch||!Array.isArray(r.files))throw Error('Liste Drive incomplète.');entries.push(...r.files);page=r.nextPageToken;if(entries.length>10000||page&&seen.has(page))throw Error('Pagination incohérente.');if(page)seen.add(page);}while(page);return filterStock(entries,rows,metadata);
}
