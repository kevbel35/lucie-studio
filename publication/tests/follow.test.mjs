import test from 'node:test';
import assert from 'node:assert/strict';
import {readReady,followStates,sameFollow} from '../follow.mjs';
const session={token:'t',expiresAt:Date.now()+1e6},root='https://drive.google.com/drive/folders/racine';
test('prêt : dossier « Article N » qui contient annonce.json, en lecture seule',async()=>{
 const seen=[];
 const fetcher=async(url,o)=>{const u=new URL(url),q=u.searchParams.get('q'),page=u.searchParams.get('pageToken');seen.push(o.method||'GET');
  return new Response(JSON.stringify(q.startsWith('name')?{files:[{id:'x',parents:['a']},{id:'y',parents:['ailleurs']}]}:page?{files:[{id:'a',name:'Article 0069 — parka'}]}:{files:[{id:'b',name:'Article 70'},{id:'c',name:'Brouillons'}],nextPageToken:'2'}));};
 assert.deepEqual([...await readReady(root,session,fetcher)],['69']);assert.ok(seen.every(m=>m==='GET'));
});
test('prêt : une liste Drive incomplète ne fait rien conclure',async()=>{
 await assert.rejects(readReady(root,session,async()=>new Response('{"files":[],"incompleteSearch":true}')),/incomplète/);
});
test('états : vendu avant en ligne avant prêt ; la date ne change qu’avec l’état',()=>{
 const rows=[{number:'1',sold:true,vinted:true},{number:'2',vinted:true},{number:'3'},{number:'4'}],ready=new Set(['1','2','3']);
 const first=followStates({rows,ready,now:10});
 assert.deepEqual(first,{1:{state:'vendu',at:10},2:{state:'ligne',at:10},3:{state:'pret',at:10}});
 const next=followStates({rows:[...rows.slice(0,2),{number:'3',vinted:true}],ready,previous:first,now:20});
 assert.deepEqual([next[1].at,next[2].at,next[3]],[10,10,{state:'ligne',at:20}]);
 assert.equal(sameFollow(first,{3:{at:10,state:'pret'},2:{at:10,state:'ligne'},1:{at:10,state:'vendu'}}),true);assert.equal(sameFollow(first,next),false);
});
test('seuls un numéro, un état et une date partent vers l’iPhone',()=>{
 const out=followStates({rows:[{number:'5',name:'Parka',price:40,cost:12,sold:true}],now:1});assert.deepEqual(out,{5:{state:'vendu',at:1}});
});
