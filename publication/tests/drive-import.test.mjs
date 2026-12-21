import test from 'node:test';
import assert from 'node:assert/strict';
import {importArticleFolder} from '../drive-import.mjs';
const image=(name,path='Article 212/')=>({name,webkitRelativePath:path+name,size:3,type:'image/jpeg'});
const manifest=(changes={})=>({name:'annonce.json',webkitRelativePath:'Article 212/annonce.json',size:200,text:async()=>JSON.stringify({schema_version:1,article_number:212,title:'Short Raja',description:'Bon état\n\nEnvoi rapide ! 📦\n#Boxe',price_eur:null,photos:['b.jpg','a.jpg'],...changes})});
const encode=async f=>'data:image/jpeg;base64,'+(f.name==='b.jpg'?'YWJj':'ZGVm');
test('préserve paragraphes, ordre explicite, prix absent et exclut images non listées',async()=>{
  const r=await importArticleFolder([image('a.jpg'),image('parasite.jpg'),manifest(),image('b.jpg')],encode);
  assert.equal(r.article,'212');assert.equal(r.price,'');assert.equal(r.description,'Bon état\n\nEnvoi rapide ! 📦\n#Boxe');
  assert.deepEqual(r.photos.map(x=>x.data),['data:image/jpeg;base64,YWJj','data:image/jpeg;base64,ZGVm']);
});
test('prix valide et métadonnées conservés',async()=>{
  const r=await importArticleFolder([manifest({price_eur:24.5,brand:'Raja',size:'L'}),image('a.jpg'),image('b.jpg')],encode);
  assert.equal(r.price,'24.50');assert.equal(r.details.brand,'Raja');assert.equal(r.details.size,'L');
});
test('ne lit aucune image si une photo manque ou référence un autre dossier',async()=>{
  let calls=0;await assert.rejects(importArticleFolder([manifest(),image('b.jpg')],()=>calls++),/manquante/);assert.equal(calls,0);
  await assert.rejects(importArticleFolder([manifest({photos:['../a.jpg']})],encode),/invalide/);
});
test('refuse lot ambigu, photos non validées, doublons, version et prix invalides',async()=>{
  await assert.rejects(importArticleFolder([manifest(),manifest()],encode),/un seul/);
  for(const changes of [{photos:[]},{photos:['a.jpg','a.jpg']},{schema_version:2},{price_eur:'12'},{price_eur:0},{price_eur:12.345}])await assert.rejects(importArticleFolder([manifest(changes),image('a.jpg'),image('b.jpg')],encode));
});
test('refuse photo provenant d’un autre article et limites de taille',async()=>{
  await assert.rejects(importArticleFolder([manifest(),image('b.jpg'),image('a.jpg','Autre/')],encode),/manquante/);
  await assert.rejects(importArticleFolder([manifest(),image('b.jpg'),{...image('a.jpg'),size:13*1024*1024}],encode),/prise en charge/);
});
