import {folderID} from './drive-online.mjs';
export function articleNumber(value){
  const s=String(value).trim();
  if(!/^\d{1,8}$/.test(s)||Number(s)<1)throw new Error('Indique un numéro d’article positif, par exemple 69.');
  return String(Number(s));
}
export function matchArticles(entries,number){
  const wanted=articleNumber(number);
  return entries.filter(e=>{
    const m=/^Article\s+0*(\d+)(?=\s|[—–-]|$)/i.exec(e.name||'');
    return e.mimeType==='application/vnd.google-apps.folder'&&m&&String(Number(m[1]))===wanted;
  });
}
export async function searchArticle(root,number,session,fetcher=fetch){
  const id=folderID(root);articleNumber(number);
  if(!session?.token||session.expiresAt<=Date.now())throw new Error('Connecte Google Drive avant de rechercher.');
  const entries=[],seen=new Set();let page;
  do{
    const u=new URL('https://www.googleapis.com/drive/v3/files');
    u.searchParams.set('q',`'${id}' in parents and trashed = false and mimeType = 'application/vnd.google-apps.folder'`);
    u.searchParams.set('fields','nextPageToken,incompleteSearch,files(id,name,mimeType)');u.searchParams.set('pageSize','1000');
    if(page)u.searchParams.set('pageToken',page);
    const res=await fetcher(u.href,{headers:{Authorization:'Bearer '+session.token},credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000)});
    if(!res.ok)throw new Error(res.status===401?'Session Google expirée. Reconnecte Drive.':'Recherche Drive refusée ('+res.status+').');
    const data=await res.json();
    if(data.incompleteSearch||!Array.isArray(data.files))throw new Error('Recherche Drive incomplète. Utilise le lien du dossier.');
    entries.push(...data.files);page=data.nextPageToken;
    if(entries.length>10000||page&&seen.has(page))throw new Error('Recherche trop longue ou pagination incohérente.');
    if(page)seen.add(page);
  }while(page);
  return matchArticles(entries,number);
}
