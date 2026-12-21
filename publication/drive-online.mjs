import {legacyManifest} from './legacy.mjs';
import {importArticleFolder} from './drive-import.mjs';
import {MAX_PHOTO_BYTES,MAX_TOTAL_PHOTO_BYTES} from './core.mjs';
export const DRIVE_SCOPE='https://www.googleapis.com/auth/drive.readonly';
const ROOT='https://www.googleapis.com/drive/v3/files';
export function folderID(value){
  try{
    const u=new URL(value);
    if(u.protocol!=='https:'||u.hostname!=='drive.google.com'||u.username||u.password)throw Error();
    const m=/^\/(?:drive\/(?:u\/\d+\/)?)?folders\/([A-Za-z0-9_-]+)\/?$/.exec(u.pathname);
    if(!m)throw Error();return m[1];
  }catch{throw new Error('Colle le lien du dossier d’article sur drive.google.com.');}
}
export function oauthRedirect(api,firefox){
  const generated=api.identity.getRedirectURL();
  return firefox?'http://127.0.0.1/mozoauth2/'+new URL(generated).hostname.split('.')[0]:generated;
}
export function authRequest(clientID,redirect,state){
  if(!/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientID))throw new Error('Ajoute ton identifiant client OAuth Google dans la configuration.');
  const u=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  for(const [k,v]of Object.entries({client_id:clientID,redirect_uri:redirect,response_type:'token',scope:DRIVE_SCOPE,state,prompt:'select_account'}))u.searchParams.set(k,v);
  return u.href;
}
export function parseAuthResponse(value,redirect,state,now=Date.now()){
  const u=new URL(value),r=new URL(redirect);
  if(u.origin!==r.origin||u.pathname!==r.pathname||u.search!==r.search)throw new Error('Retour Google inattendu.');
  const p=new URLSearchParams(u.hash.slice(1));
  if(p.get('state')!==state)throw new Error('Connexion Google non reconnue. Réessaie depuis Lucie.');
  if(p.has('error'))throw new Error(p.get('error')==='access_denied'?'Autorisation Google refusée.':'Connexion Google refusée. Vérifie la configuration OAuth.');
  const token=p.get('access_token'),seconds=Number(p.get('expires_in'));
  if(!token||p.get('token_type')?.toLowerCase()!=='bearer'||!p.get('scope')?.split(' ').includes(DRIVE_SCOPE)||!Number.isFinite(seconds)||seconds<=30)throw new Error('Autorisation de lecture Drive absente ou expirée.');
  return {token,expiresAt:now+seconds*1000-30000};
}
export async function connectDrive(api,clientID,firefox=false){
  const redirect=oauthRedirect(api,firefox);
  const state=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
  const options={url:authRequest(clientID,redirect,state),interactive:true};
  // The redirect remains in the Google authorization URL. Firefox versions
  // without the optional API property reject it before opening Google.
  return parseAuthResponse(await api.identity.launchWebAuthFlow(options),redirect,state);
}
export async function revokeDrive(session,fetcher=fetch){
  if(!session)return;
  const response=await fetcher('https://oauth2.googleapis.com/revoke',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:session.token}),credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw new Error('Session locale fermée ; révocation Google non confirmée. Tu peux retirer l’accès dans ton compte Google.');
}
async function boundedBlob(response,max){
  const length=Number(response.headers.get('content-length'));
  if(length>max)throw new Error('Fichier Drive trop volumineux.');
  const reader=response.body?.getReader();
  if(!reader){const b=await response.blob();if(b.size>max)throw new Error('Fichier Drive trop volumineux.');return b;}
  const chunks=[];let total=0;
  while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>max){await reader.cancel();throw new Error('Fichier Drive trop volumineux.');}chunks.push(value);}
  return new Blob(chunks,{type:response.headers.get('content-type')||''});
}
export async function importOnlineFolder(url,session,toDataURL,progress=()=>{},fetcher=fetch,legacy=null){
  const id=folderID(url);
  if(!session?.token||session.expiresAt<=Date.now())throw new Error('Connecte Google Drive (ou reconnecte-le si la session a expiré).');
  async function get(endpoint,max=1024*1024){
    const u=new URL(endpoint);
    if(u.origin!=='https://www.googleapis.com'||!u.pathname.startsWith('/drive/v3/files'))throw new Error('Destination Drive invalide.');
    const res=await fetcher(u.href,{headers:{Authorization:'Bearer '+session.token},credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000)});
    if(!res.ok){if(res.status===401)throw new Error('Session Google expirée. Reconnecte Google Drive.');if(res.status===403)throw new Error('Accès Drive refusé : vérifie l’API activée, l’autorisation et les quotas Google.');if(res.status===404)throw new Error('Dossier ou fichier introuvable pour ce compte Google.');throw new Error('Lecture Drive interrompue ('+res.status+'). Réessaie plus tard.');}
    return boundedBlob(res,max);
  }
  async function json(u){return JSON.parse(await (await get(u)).text());}
  const metadata=await json(ROOT+'/'+encodeURIComponent(id)+'?fields=id,mimeType&supportsAllDrives=true');
  if(metadata.mimeType!=='application/vnd.google-apps.folder')throw new Error('Ce lien ne désigne pas un dossier Drive.');
  progress('Lecture du dossier Drive…');
  const entries=[],pages=new Set();let page;
  do{
    const u=new URL(ROOT);u.searchParams.set('q',"'"+id+"' in parents and trashed = false");u.searchParams.set('fields','nextPageToken,incompleteSearch,files(id,name,mimeType,size)');u.searchParams.set('pageSize','100');u.searchParams.set('supportsAllDrives','true');u.searchParams.set('includeItemsFromAllDrives','true');if(page)u.searchParams.set('pageToken',page);
    const data=await json(u.href);if(data.incompleteSearch)throw new Error('Liste Drive incomplète. Choisis un dossier d’article plus simple.');entries.push(...data.files||[]);page=data.nextPageToken;if(entries.length>1000||pages.size>=20||page&&pages.has(page))throw new Error('Choisis le dossier d’un seul article (liste trop longue ou pagination incohérente).');if(page)pages.add(page);
  }while(page);
  const manifests=entries.filter(e=>e.name==='annonce.json');
  let text;
  if(manifests.length===1){const m=manifests[0];if(m.mimeType.startsWith('application/vnd.google-apps.'))throw new Error('annonce.json doit être un fichier JSON, pas un document Google.');text=await (await get(ROOT+'/'+encodeURIComponent(m.id)+'?alt=media&supportsAllDrives=true')).text();}
  else if(manifests.length===0&&legacy){
    const txt={};for(const [key,name] of [['title','titre.txt'],['description','description.txt']]){const matches=entries.filter(e=>e.name===name);if(matches.length>1)throw Error('Plusieurs fichiers '+name+' : choix manuel nécessaire.');if(matches.length===1){const m=matches[0];if(m.mimeType.startsWith('application/vnd.google-apps.'))throw Error(name+' doit être un fichier texte.');txt[key]=await (await get(ROOT+'/'+encodeURIComponent(m.id)+'?alt=media&supportsAllDrives=true')).text();}}
    text=JSON.stringify(legacyManifest(legacy.entry,entries,legacy.archive,txt));
  }else throw new Error('Le dossier doit contenir exactement un fichier annonce.json.');
  const manifest=JSON.parse(text.replace(/^\uFEFF/,''));
  // Lazy File-like wrappers allow the existing importer to validate all references first.
  let total=0,downloaded=0;
  const files=[{name:'annonce.json',size:new TextEncoder().encode(text).length,text:async()=>text}];
  for(const name of new Set(Array.isArray(manifest.photos)?manifest.photos:[])){
    const matching=entries.filter(e=>e.name===name);
    if(matching.length>1)throw new Error('Plusieurs photos portent le même nom : '+name);
    if(matching.length===1){const e=matching[0];const size=Number(e.size);
      files.push({name:e.name,size:Number.isFinite(size)?size:Infinity,type:e.mimeType,entry:e});}
  }
  const result=await importArticleFolder(files,async file=>{
    progress(`Récupération photo ${++downloaded}/${manifest.photos.length}…`);
    const blob=await get(ROOT+'/'+encodeURIComponent(file.entry.id)+'?alt=media&supportsAllDrives=true',MAX_PHOTO_BYTES);
    total+=blob.size;if(total>MAX_TOTAL_PHOTO_BYTES)throw new Error('Les photos dépassent 24 Mo.');
    const bytes=new Uint8Array(await blob.slice(0,12).arrayBuffer());
    const valid=(file.type==='image/jpeg'&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)||(file.type==='image/png'&&bytes.slice(0,8).join(',')==='137,80,78,71,13,10,26,10')||(file.type==='image/webp'&&String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP');
    if(!valid)throw new Error('Le contenu de la photo ne correspond pas à son format : '+file.name);
    return toDataURL(new Blob([blob],{type:file.type}));
  });
  result.drive='https://drive.google.com/drive/folders/'+id;
  return result;
}
