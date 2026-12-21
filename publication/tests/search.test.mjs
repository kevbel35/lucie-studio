import test from 'node:test';
import assert from 'node:assert/strict';
import {articleNumber,matchArticles,searchArticle} from '../drive-search.mjs';
import {validateRecord} from '../core.mjs';
const folder=(id,name)=>({id,name,mimeType:'application/vnd.google-apps.folder'});
test('numéro exact : 69 ne correspond ni à 169 ni à 690 ; doublons conservés',()=>{
 assert.equal(articleNumber('0069'),'69');
 const r=matchArticles([folder('a','Article 0069 — Veste'),folder('b','Article 169 — Test'),folder('c','Article 690'),folder('d','Article 69 - Copie')],69);
 assert.deepEqual(r.map(e=>e.id),['a','d']);
 for(const n of ['0','-1','69 ou 70',''])assert.throws(()=>articleNumber(n));
});
test('recherche paginée en lecture dans le parent choisi seulement',async()=>{
 const calls=[];
 const result=await searchArticle('https://drive.google.com/drive/folders/root',69,{token:'test',expiresAt:Date.now()+10000},async(url,options)=>{
 const u=new URL(url);calls.push(u);assert.equal(options.credentials,'omit');assert.match(u.searchParams.get('q'),/^'root' in parents/);
 return {ok:true,json:async()=>u.searchParams.has('pageToken')?{files:[folder('target','Article 0069 — Veste')]}:{files:[],nextPageToken:'next'}};
 });
 assert.equal(result[0].id,'target');assert.equal(calls.length,2);
});
test('session expirée ou parent invalide : pas de réseau',async()=>{
 let count=0;const fetcher=()=>count++;
 await assert.rejects(()=>searchArticle('https://evil.test',69,null,fetcher));
 await assert.rejects(()=>searchArticle('https://drive.google.com/drive/folders/root',69,{expiresAt:0},fetcher));assert.equal(count,0);
});
test('le chemin explicite de catégorie est conservé dans les sauvegardes',()=>{
 assert.equal(validateRecord({title:'T',description:'D',photos:[],details:{categoryPath:'Femmes > Vêtements > Manteaux'}}).details.categoryPath,'Femmes > Vêtements > Manteaux');
});
