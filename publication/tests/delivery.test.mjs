import test from 'node:test';
import assert from 'node:assert/strict';
import {checkArticle,checkConversation,deliver,offerURL,vintedPage} from '../delivery.mjs';
import {prepareFavourites,syncRelay} from '../messaging.mjs';
import {createSendLog} from '../send-log.mjs';
const NOW=new Date(2026,11,22,14).getTime(),H=36e5,TIME='22/12/2026 14:00:00';
const row={number:'69',name:'Schott — parka',price:40,cost:15,vinted:true,ebay:false,sold:false,reason:'',check:''};
const memoryLog=()=>{const map=new Map();return createSendLog({transact:async fn=>fn({get:k=>map.get(k),all:()=>[...map.values()],put:e=>map.set(e.key,e),remove:k=>map.delete(k)})});};
const prepare=(log,now=NOW)=>prepareFavourites({favourites:[{buyer:'42',item:'501',title:'Parka',at:now-2*H}],links:{501:'69'},prices:{501:40},rows:[row],sheetAt:now,log,now});
async function approved(){const log=memoryLog();await prepare(log);const [e]=await log.list();assert.equal((await log.approve(e.key,{price:36,text:e.text,by:'kevin'},NOW)).ok,true);return {log,entry:(await log.list())[0]};}
const blank=(extra={})=>({id:'c1',buyerHref:'/member/42',itemHref:'/items/501',price:'40,00 €',events:[],...extra});
const mine={type:'offer',from:'kevin',price:'36,00 €',listed:'40,00 €',status:'',open:false,time:TIME};
function fakePage({raw=blank(),after=[mine],refuse={},lost=false,shown=true}={}){
 const calls=[];return {calls,read:async()=>structuredClone(raw),offer:async(action,value)=>{calls.push(action);if(refuse[action])throw Object.assign(Error(refuse[action]),{before:true});if(action==='submit'){assert.deepEqual(value,{price:36,path:'/inbox/c1'});raw={...raw,events:after};if(lost)throw Error('onglet fermé');}if(action==='say'&&shown)raw={...raw,events:[...raw.events,{type:'message',from:'kevin',text:value.text,time:TIME}]};return true;}};
}
const go=async(options,{log,entry}={})=>{if(!log)({log,entry}=await approved());const page=fakePage(options);let result,error;try{result=await deliver({entry,message:options?.message,log,page,pause:async()=>{},now:()=>NOW});}catch(e){error=e.message;}const [e]=await log.list();return {result,error,page,log,state:e.state,note:e.note};};

test('envoi : un clic, puis confirmation dans la conversation',async()=>{
 const r=await go();assert.equal(r.state,'sent');assert.equal(r.page.calls.filter(x=>x==='submit').length,1);
 const again=await go({},{log:r.log,entry:(await r.log.list())[0]});assert.ok(again.error);assert.equal(again.page.calls.includes('submit'),false);
});
test('envoi : mauvaise personne, annonce, prix ou discussion en cours : aucun clic',async()=>{
 for(const [raw,re] of [[blank({buyerHref:'/member/43'}),/autre personne/],[blank({itemHref:'/items/9'}),/autre annonce/],[blank({price:'38,00 €'}),/prix affiché/],[blank({events:[{type:'message',from:'buyer',text:'Bonjour',time:TIME}]}),/discussion existe/],[blank({events:[mine]}),/discussion existe/]]){
  const r=await go({raw});assert.match(r.error,re);assert.deepEqual(r.page.calls,[]);assert.equal(r.state,'approved');
 }
});
test('envoi : échec avant le clic, doute après',async()=>{
 const closed=await go({refuse:{open:'pas possible'}});assert.equal(closed.state,'approved');assert.match(closed.error,/pas possible/);
 assert.equal((await go({refuse:{submit:'prix différent'}})).state,'failed');
 assert.equal((await go({lost:true})).state,'uncertain');assert.equal((await go({after:[]})).state,'uncertain');
 assert.equal((await go({after:[{...mine,price:'35,00 €'}]})).state,'uncertain');
});
test('envoi : « Tout arrêter » pendant la préparation bloque le clic',async()=>{
 const {log,entry}=await approved();await log.stop('test',NOW);const r=await go({},{log,entry});assert.match(r.error,/arrêtée/);assert.equal(r.page.calls.includes('submit'),false);assert.equal(r.state,'approved');
 assert.match((await log.ready(entry.key,NOW)).reason,/arrêtée/);
});
test('envoi : le suivi est relu avant d’ouvrir Vinted',async()=>{
 const {entry}=await approved(),check=(extra,sheetAt=NOW)=>checkArticle(entry,extra&&{...row,...extra},{sheetAt,now:NOW});
 assert.equal(check({}),'');assert.match(check({sold:true}),/vendu/);assert.match(check(null),/absent/);assert.equal(check({price:45}),'');assert.match(check({cost:35}),/minimum/);assert.match(check({},NOW-2*H),/ancien/);
 assert.equal(offerURL(entry),'https://www.vinted.fr/inbox/want_it?receiver_id=42&item_id=501');assert.equal(checkConversation(entry,blank()),'');
});
test('envoi : un accord expiré peut être préparé à nouveau, un envoi jamais',async()=>{
 const {log}=await approved(),later=NOW+3*H;const tree={};await syncRelay({relay:{read:async()=>null,write:async(p,v)=>{tree[p]=v;},remove:async()=>{}},log,now:later});assert.equal(Object.values(tree.offres)[0].state,'expired');
 assert.equal((await prepare(log,later)).prepared,1);assert.equal((await log.list()).length,1);assert.equal((await log.list())[0].state,'prepared');
 const sent=await go();assert.equal((await prepare(sent.log,later)).prepared,0);
 const doubt=await go({after:[]});assert.equal((await prepare(doubt.log,later)).prepared,0);
});
test('envoi : seule une erreur de la page elle-même prouve que rien n’est parti',async()=>{
 const api=result=>({scripting:{executeScript:async o=>o.files?[{}]:[{result}]}});
 await assert.rejects(vintedPage(api({ok:false,error:'x'}),1).offer('submit',{}),e=>e.before===true);await assert.rejects(vintedPage(api(undefined),1).offer('submit',{}),e=>!e.before);
});
test('message : après l’offre seulement, une fois, et sans effet sur l’état de l’offre',async()=>{
 const message='Bonjour 😊 Merci pour votre favori !',ok=await go({message});assert.equal(ok.state,'sent');assert.equal(ok.note,'');assert.deepEqual(ok.page.calls.slice(-3),['submit','write','say']);
 for(const [options,re] of [[{refuse:{write:'case introuvable'}},/non envoyé : case/],[{refuse:{say:'pas resté'}},/non envoyé : pas/],[{shown:false},/à vérifier/]]){const r=await go({message,...options});assert.equal(r.state,'sent');assert.match(r.note,re);assert.ok(r.page.calls.filter(x=>x==='say').length<=1);}
 assert.equal((await go({message,after:[]})).page.calls.includes('write'),false);assert.equal((await go()).page.calls.includes('write'),false);
});
