import test from 'node:test';
import assert from 'node:assert/strict';
import {folderID,oauthRedirect,authRequest,parseAuthResponse,DRIVE_SCOPE,importOnlineFolder,revokeDrive} from '../drive-online.mjs';
const folder='https://drive.google.com/drive/folders/test-folder';
const session={token:'TEST_TOKEN',expiresAt:Date.now()+3600000};
test('liens de dossier stricts : pas de fuite du jeton vers une URL fournie',()=>{
  assert.equal(folderID(folder),'test-folder');assert.equal(folderID('https://drive.google.com/drive/u/0/folders/test-folder?usp=sharing'),'test-folder');
  for(const s of ['http://drive.google.com/drive/folders/a','https://drive.google.com.evil.test/drive/folders/a','https://me:password@drive.google.com/drive/folders/a','https://drive.google.com/file/d/a'])assert.throws(()=>folderID(s));
});
test('OAuth public sans secret : portée readonly et retour propre au navigateur',()=>{
  const api={identity:{getRedirectURL:()=> 'https://extension-id.chromiumapp.org/'}};
  assert.equal(oauthRedirect(api,false),'https://extension-id.chromiumapp.org/');assert.equal(oauthRedirect(api,true),'http://127.0.0.1/mozoauth2/extension-id');
  const u=new URL(authRequest('test.apps.googleusercontent.com',oauthRedirect(api,false),'state'));
  assert.equal(u.searchParams.get('scope'),DRIVE_SCOPE);assert.equal(u.searchParams.get('response_type'),'token');assert.equal(u.searchParams.has('client_secret'),false);
});
test('OAuth refuse substitution de state, retour, portée et jeton expiré',()=>{
  const redirect='https://extension-id.chromiumapp.org/';
  const params=new URLSearchParams({access_token:'abc',state:'expected',token_type:'Bearer',expires_in:'3600',scope:DRIVE_SCOPE});
  assert.equal(parseAuthResponse(redirect+'#'+params,redirect,'expected',1000).token,'abc');
  assert.throws(()=>parseAuthResponse(redirect+'#'+params,redirect,'wrong'));
  assert.throws(()=>parseAuthResponse('https://evil.test/#'+params,redirect,'expected'));
  for(const [k,v]of [['scope','openid'],['expires_in','0'],['token_type','wrong']]){const p=new URLSearchParams(params);p.set(k,v);assert.throws(()=>parseAuthResponse(redirect+'#'+p,redirect,'expected'));}
});
const spec={schema_version:1,article_number:69,title:'Test',description:'Texte\n\n#Test',price_eur:18,photos:['b.jpg','a.jpg']};
function fixture({manifest=spec,entries,paginated=false,badImage=false,status=200}={}){
  const calls=[];
  const files=entries||[{id:'manifest',name:'annonce.json',mimeType:'application/json',size:'200'},{id:'a',name:'a.jpg',mimeType:'image/jpeg',size:'3'},{id:'b',name:'b.jpg',mimeType:'image/jpeg',size:'3'},{id:'ignore',name:'unapproved.jpg',mimeType:'image/jpeg',size:'3'}];
  const fetcher=async(url,options)=>{
    const u=new URL(url);calls.push({u,options});
    if(status!==200)return new Response('',{status});
    if(u.searchParams.get('alt')==='media'){
      if(u.pathname.endsWith('/manifest'))return Response.json(manifest);
      return new Response(badImage?'HTML':new Uint8Array([255,216,255]),{headers:{'content-type':'image/jpeg'}});
    }
    if(u.pathname.endsWith('/test-folder'))return Response.json({mimeType:'application/vnd.google-apps.folder'});
    return Response.json(paginated&&!u.searchParams.get('pageToken')?{files:files.slice(0,1),nextPageToken:'next'}:{files:paginated?files.slice(1):files});
  };return {calls,fetcher};
}
test('récupération paginée : ordre du manifeste, photos listées uniquement et aucune écriture Drive',async()=>{
  const f=fixture({paginated:true});
  const r=await importOnlineFolder(folder,session,async()=> 'data:image/jpeg;base64,/9j/',()=>{},f.fetcher);
  assert.equal(r.article,'69');assert.equal(r.description,spec.description);assert.equal(r.price,'18.00');assert.equal(r.photos.length,2);
  const images=f.calls.filter(c=>c.u.searchParams.get('alt')==='media'&&!c.u.pathname.endsWith('/manifest'));
  assert.deepEqual(images.map(c=>c.u.pathname.split('/').at(-1)),['b','a']);
  for(const c of f.calls){assert.equal(c.u.hostname,'www.googleapis.com');assert.equal(c.options.headers.Authorization,'Bearer TEST_TOKEN');assert.equal(c.options.credentials,'omit');assert.equal(c.options.redirect,'error');assert.equal(c.options.method,undefined);}
});
test('dossier invalide ou jeton expiré : aucune requête',async()=>{
  let count=0;const f=async()=>count++;
  await assert.rejects(importOnlineFolder('https://evil.test/',session,null,null,f));
  await assert.rejects(importOnlineFolder(folder,{...session,expiresAt:0},null,null,f));assert.equal(count,0);
});
test('photo manquante ou doublon : aucune image téléchargée',async()=>{
  for(const options of [{manifest:{...spec,photos:['missing.jpg']}},{entries:[{id:'manifest',name:'annonce.json',mimeType:'application/json'},...['a','b'].map(id=>({id,name:'b.jpg',size:'3',mimeType:'image/jpeg'}))]}]){
    const f=fixture(options);await assert.rejects(importOnlineFolder(folder,session,null,()=>{},f.fetcher));
    assert.equal(f.calls.filter(c=>c.u.searchParams.get('alt')==='media'&&!c.u.pathname.endsWith('/manifest')).length,0);
  }
});
test('erreurs Google et faux JPEG traités sans accepter une fiche',async()=>{
  for(const status of [401,403,404,429]){const f=fixture({status});await assert.rejects(importOnlineFolder(folder,session,null,()=>{},f.fetcher));}
  const f=fixture({badImage:true});await assert.rejects(importOnlineFolder(folder,session,null,()=>{},f.fetcher),/format/);
});
test('déconnexion : révocation uniquement vers Google sans jeton dans URL',async()=>{
  let called=false;
  await revokeDrive(session,async(url,o)=>{called=true;assert.equal(url,'https://oauth2.googleapis.com/revoke');assert.equal(o.method,'POST');assert.equal(o.body.get('token'),session.token);return new Response('');});
  assert.equal(called,true);
});
