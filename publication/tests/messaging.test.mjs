import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {itemsToPrice,prepareFavourites,recheckOffer,retireOffers,suggestNumbers,syncRelay,offerText} from '../messaging.mjs';
import {createSendLog,LOG_DEFAULTS} from '../send-log.mjs';
import {SEND_HOURS,sendingNow} from '../offer-messages.mjs';
import {pairingCode,readPairing} from '../relay-client.mjs';
const NOW=new Date(2026,11,22,14).getTime(),H=36e5;
const memoryLog=()=>{const map=new Map();return createSendLog({transact:async fn=>fn({get:k=>map.get(k),all:()=>[...map.values()],put:e=>map.set(e.key,e),remove:k=>map.delete(k)})});};
const row=(number,extra={})=>({number,name:'Schott — parka bleue',price:40,cost:15,vinted:true,ebay:false,sold:false,reason:'',check:'',...extra});
const fav=(buyer,item,hours=2)=>({buyer,who:'pseudo_'+buyer.slice(-2),item,title:'Parka Schott bleue',at:NOW-hours*H});
const prepare=(log,favourites,extra={})=>prepareFavourites({favourites,links:{1:'69',2:'70'},prices:{1:40,2:40},rows:[row('69'),row('70')],sheetAt:NOW,log,now:NOW,...extra});
function fakeRelay(tree){
 return {tree,read:async path=>structuredClone(tree[path]??null),write:async(path,value)=>{const [a,b]=path.split('/');if(b)(tree[a]??={})[b]=value;else tree[a]=value;},remove:async path=>{const [a,b]=path.split('/');delete tree[a]?.[b];}};
}
const ID=n=>'ordre-0123456789-'+n;

test('favoris : une offre par acheteur et article, au prix des règles',async()=>{
 const log=memoryLog(),r=await prepare(log,[fav('a','1'),fav('b','1'),fav('c','9'),fav('d','2',.2),fav('e','2',99)]);
 assert.equal(r.prepared,2);assert.deepEqual(r.unlinked,[{item:'9',title:'Parka Schott bleue',who:'pseudo_c'}]);assert.equal(r.waiting,1);assert.deepEqual(r.skipped,[]);assert.equal(r.old,1);assert.deepEqual(r.others[0].best,['69','70']);assert.deepEqual(r.others.map(o=>o.who),['pseudo_c','pseudo_d']);
 const [e]=await log.list();assert.equal(e.price,36);assert.equal(e.profit,21);assert.match(e.text,/36/);assert.doesNotMatch(e.text,/Parka/);assert.match(e.ref,/^[0-9a-f]{32}$/);
 assert.equal((await prepare(log,[fav('a','1')])).prepared,0);assert.equal((await log.list()).length,2);
});
test('favoris : vendu, suivi ancien, eBay ou deuxième article du même acheteur restent à Kevin',async()=>{
 for(const [extra,re] of [[{rows:[row('69',{sold:true})]},/vendu/],[{rows:[]},/absent/],[{sheetAt:NOW-2*H},/trop ancien/],[{sheetAt:NaN},/trop ancien/],[{rows:[row('69',{ebay:true})]},/eBay/],[{rows:[row('69',{cost:null})]},/Coût/]]){
  const log=memoryLog(),r=await prepare(log,[fav('a','1')],extra);assert.equal(r.prepared,0);assert.match(r.skipped[0].reason,re);assert.equal((await log.list()).length,0);
 }
 const r=await prepare(memoryLog(),[fav('a','1'),fav('a','2')]);assert.equal(r.prepared,1);assert.match(r.skipped[0].reason,/Même acheteur/);
});
test('prix : l’offre part du prix Vinted, jamais de celui du tableau',async()=>{
 const rows=[row('69',{price:15,cost:5})],log=memoryLog();await prepare(log,[fav('a','1')],{rows,prices:{1:9}});
 const [e]=await log.list();assert.deepEqual([e.shown,e.sheetPrice,e.price,e.profit],[9,15,8.1,3.1]);
 for(const [prices,re] of [[{},/Prix non lu/],[{1:6},/minimum/]]){const empty=memoryLog(),r=await prepare(empty,[fav('a','1')],{rows,prices});assert.match(r.skipped[0].reason,re);assert.equal((await empty.list()).length,0);}
 assert.equal((await prepare(memoryLog(),[fav('a','1')],{rows:[row('69',{price:null})]})).prepared,1);
});
test('prix : une offre déjà prête est recalculée, et tout ancien accord tombe',async()=>{
 const rows=[row('69',{price:15,cost:5})],log=memoryLog(),go=(prices,extra)=>prepare(log,[fav('a','1')],{rows,prices,...extra}),one=async()=>(await log.list())[0];
 // Offre d’une version plus ancienne, calculée sur le tableau.
 await log.prepare({kind:'favori',buyer:'a',number:'69',item:'1',shown:15,price:13.5,profit:8.5,text:'x',ref:'r'},NOW);
 assert.equal((await go({1:9})).revised,1);let e=await one();assert.deepEqual([e.shown,e.price,e.state,e.ref],[9,8.1,'prepared','r']);
 assert.equal((await log.approve(e.key,{price:13.5,text:'x',by:'kevin'},NOW)).ok,false);
 assert.equal((await log.approve(e.key,{price:8.1,text:e.text,by:'kevin'},NOW)).ok,true);
 await go({1:9});await go({});assert.equal((await one()).state,'approved');
 await go({1:10});e=await one();assert.deepEqual([e.price,e.state,e.approvedAt],[9,'prepared',undefined]);assert.equal((await log.claim(e.key,NOW)).ok,false);
 assert.match((await go({1:6})).skipped[0].reason,/minimum/);assert.equal((await one()).state,'expired');
 assert.equal((await go({1:9})).prepared,1);e=await one();await log.approve(e.key,{price:e.price,text:e.text,by:'kevin'},NOW);await log.claim(e.key,NOW);
 assert.equal((await go({1:10})).revised,0);assert.equal((await one()).state,'sending');
});
test('prix : ancienne offre au prix du tableau, Vinted illisible : retirée',async()=>{
 const log=memoryLog();await log.prepare({kind:'favori',buyer:'a',number:'69',item:'1',shown:15,price:13.5,text:'x',ref:'r'},NOW);
 assert.match((await prepare(log,[fav('a','1')],{prices:{}})).skipped[0].reason,/Prix non lu/);assert.equal((await log.list())[0].state,'expired');
});
test('prix : seules les annonces reliées, récentes et pas encore traitées sont ouvertes',async()=>{
 const log=memoryLog(),links={1:'69',2:'70',3:'71'},ask=list=>itemsToPrice({favourites:list,links,log,now:NOW});
 assert.deepEqual(await ask([fav('a','1'),fav('b','1'),fav('c','9'),fav('d','2',.2),fav('e','3',99)]),['1']);
 await prepare(log,[fav('a','1')]);assert.deepEqual(await ask([fav('a','1')]),['1']);await log.cancel((await log.list())[0].key,NOW);assert.deepEqual(await ask([fav('a','1')]),[]);
});
test('attente : une offre reste trente jours, retirée si l’article est vendu ou l’annonce republiée',async()=>{
 const log=memoryLog(),later=NOW+20*24*H,rows=[row('69'),row('70')],links={1:'69',2:'70'};await prepare(log,[fav('a','1'),fav('b','2')]);const go=(extra={})=>retireOffers({rows,sheetAt:later,links,log,now:later,...extra}),states=async()=>(await log.list()).map(e=>e.state);
 assert.equal(await go(),0);assert.equal(await go({rows:[row('69',{sold:true})],sheetAt:NOW}),0,'suivi trop ancien : rien n’est retiré');assert.deepEqual(await states(),['prepared','prepared']);
 assert.equal(await go({links:{...links,30:'69'}}),1);assert.equal(await go({rows:[row('70',{sold:true})]}),1);const list=await log.list();assert.deepEqual(list.map(e=>e.state),['expired','expired']);assert.match(list[0].note,/republiée/);assert.match(list[1].note,/vendu/);
 const relay=fakeRelay({});await syncRelay({relay,log,now:later});assert.deepEqual(Object.values(relay.tree.offres).map(o=>[o.state,/republiée|vendu/.test(o.note)]),[['expired',true],['expired',true]]);
 // L’offre sur la nouvelle annonce n’est pas retirée.
 const next=memoryLog();await prepare(next,[fav('a','30')],{links:{1:'69',30:'69'},prices:{30:40}});assert.equal(await retireOffers({rows,sheetAt:NOW,links:{1:'69',30:'69'},log:next,now:NOW}),0);
});
test('attente : avant l’envoi, prix changé ou annonce disparue',async()=>{
 const day=Math.floor(Date.UTC(2026,11,22)/864e5)+25569,start=async()=>{const log=memoryLog();await prepare(log,[fav('a','1')]);const [e]=await log.list();await log.approve(e.key,{price:36,text:e.text,by:'kevin'},NOW);const go=async(shown,extra={})=>[await recheckOffer({entry:(await log.list())[0],row:row('69',extra),shown,log,now:NOW}),(await log.list())[0]];return go;};
 assert.deepEqual((await (await start())(40)).map(x=>x.state??x),['','approved']);
 let [why,e]=await (await start())(30);assert.match(why,/recalculée/);assert.deepEqual([e.state,e.shown,e.price,e.approvedAt],['prepared',30,27,undefined]);assert.equal(e.note,why);
 [why,e]=await (await start())(16);assert.match(why,/minimum/);assert.equal(e.state,'expired');
 [why,e]=await (await start())(null,{online:day});assert.match(why,/introuvable/);assert.equal(e.state,'approved');
 [why,e]=await (await start())(null,{online:day+1});assert.match(why,/republiée/);assert.equal(e.state,'expired');
});
test('correspondance : les plus ressemblants d’abord, jamais un article vendu',()=>{
 const s=suggestNumbers('Parka Schott bleue taille L',[row('1',{name:'Levis — jean'}),row('2'),row('3',{sold:true}),row('4',{reason:'vendu'})]);assert.deepEqual(s.map(x=>x.number),['2','1']);
});
test('liaison : l’accord de l’iPhone passe une seule fois, sans identifiant ni message',async()=>{
 const log=memoryLog();await prepare(log,[fav('acheteur-42','1'),fav('acheteur-43','2')]);const relay=fakeRelay({});await syncRelay({relay,log,now:NOW});
 assert.doesNotMatch(JSON.stringify(relay.tree),/acheteur|Bonjour/);const [[ref,offer],[other]]=Object.entries(relay.tree.offres);assert.equal(offer.price,36);assert.equal(relay.tree.etat.state,'actif');
 relay.tree.ordres={[ID(1)]:{action:'envoyer',offer:ref,price:36,createdAt:NOW},[ID(2)]:{action:'envoyer',offer:other,price:1,createdAt:NOW},[ID(3)]:{action:'brouillon',number:'69',createdAt:NOW}};
 const replay=structuredClone(relay.tree.ordres[ID(1)]);await syncRelay({relay,log,now:NOW+1000});
 assert.deepEqual(relay.tree.ordres,{});assert.equal(relay.tree.resultats[ID(1)].state,'ok');assert.match(relay.tree.resultats[ID(2)].reason,/prix a changé/);assert.match(relay.tree.resultats[ID(3)].reason,/indisponible/);assert.equal(relay.tree.offres[ref].state,'approved');
 // PC coupé avant d’avoir répondu : le même ordre relu reste accepté.
 relay.tree.ordres={[ID(1)]:replay};delete relay.tree.resultats[ID(1)];await syncRelay({relay,log,now:NOW+2000});assert.equal(relay.tree.resultats[ID(1)].state,'ok');
 await syncRelay({relay,log,now:NOW+25*H});assert.deepEqual(relay.tree.resultats,{});assert.equal(Object.keys(relay.tree.offres).length,2);await syncRelay({relay,log,now:NOW+31*24*H});assert.deepEqual(relay.tree.offres,{});
});
test('liaison : « Tout arrêter » passe avant les accords, un ordre ancien est refusé',async()=>{
 const log=memoryLog();await prepare(log,[fav('a','1')]);const relay=fakeRelay({});await syncRelay({relay,log,now:NOW});const [ref]=Object.keys(relay.tree.offres);
 relay.tree.ordres={[ID(1)]:{action:'envoyer',offer:ref,price:36,createdAt:NOW-3*H}};await syncRelay({relay,log,now:NOW});assert.match(relay.tree.resultats[ID(1)].reason,/expiré/);
 relay.tree.ordres={[ID(2)]:{action:'envoyer',offer:ref,price:36,createdAt:NOW},[ID(3)]:{action:'arreter',createdAt:NOW+1}};await syncRelay({relay,log,now:NOW});
 assert.match(relay.tree.resultats[ID(2)].reason,/arrêtée/);assert.equal(relay.tree.etat.state,'arrete');assert.equal((await log.list())[0].state,'prepared');
});
test('liaison : « Envoyer » valide et demande l’envoi, une offre déjà partie est refusée',async()=>{
 const log=memoryLog();await prepare(log,[fav('a','1')]);const relay=fakeRelay({});await syncRelay({relay,log,now:NOW});const [ref]=Object.keys(relay.tree.offres),asked=[],askSend=key=>asked.push(key);
 const go=async(n,extra={},now=NOW)=>{relay.tree.ordres={[ID(n)]:{action:'partir',offer:ref,price:36,createdAt:NOW,...extra}};await syncRelay({relay,log,now,askSend});return relay.tree.resultats[ID(n)];};
 assert.match((await go(1,{price:1})).reason,/prix a changé/);assert.match((await go(2,{},NOW+16*6e4)).reason,/trop ancienne/);assert.deepEqual(asked,[]);assert.equal((await log.list())[0].state,'prepared');
 assert.equal((await go(3,{message:'simple'})).state,'ok');const [e]=await log.list();assert.equal(e.state,'approved');assert.equal(e.message.type,'simple');assert.deepEqual(asked,[e.key]);
 assert.equal((await go(4)).state,'ok');assert.equal(asked.length,2);assert.equal((await log.claim(e.key,NOW)).ok,true);assert.match((await go(5)).reason,/déjà traitée/);assert.equal(asked.length,2);
 await log.stop('x',NOW);assert.equal((await go(6)).state,'refuse');
});
test('liaison : une offre validée qui attend son tour s’annule depuis l’iPhone',async()=>{
 const log=memoryLog();await prepare(log,[fav('a','1')]);const relay=fakeRelay({});await syncRelay({relay,log,now:NOW});const [ref]=Object.keys(relay.tree.offres);
 relay.tree.ordres={[ID(1)]:{action:'partir',offer:ref,price:36,createdAt:NOW}};await syncRelay({relay,log,now:NOW});assert.equal((await log.list())[0].state,'approved');
 relay.tree.ordres={[ID(2)]:{action:'ignorer',offer:ref,createdAt:NOW}};await syncRelay({relay,log,now:NOW});assert.equal(relay.tree.resultats[ID(2)].state,'ok');const [e]=await log.list();assert.equal(e.state,'cancelled');assert.equal((await log.claim(e.key,NOW)).ok,false);
});
test('liaison : l’iPhone choisit un type et un jour, sinon le réglage du PC s’applique',async()=>{
 const run=async(extra,message)=>{const log=memoryLog();await prepare(log,[fav('a','1')]);const relay=fakeRelay({});await syncRelay({relay,log,now:NOW});const [ref]=Object.keys(relay.tree.offres);
  relay.tree.ordres={[ID(1)]:{action:'envoyer',offer:ref,price:36,createdAt:NOW,...extra}};await syncRelay({relay,log,message,now:NOW});assert.doesNotMatch(JSON.stringify(relay.tree),/Merci/);return {answer:relay.tree.resultats[ID(1)],entry:(await log.list())[0]};};
 assert.deepEqual((await run({message:'rapide',day:'2026-12-23'})).entry.message,{type:'rapide',day:'2026-12-23'});
 assert.deepEqual((await run({message:'rapide'})).entry.message,{type:'rapide',day:null});
 assert.deepEqual((await run({},{type:'simple',day:null})).entry.message,{type:'simple',day:null});assert.equal((await run({})).entry.message.type,'aucun');
 for(const [extra,re] of [[{message:'pirate'},/non reconnu/],[{message:'rapide',day:'demain'},/non reconnu/]]){const r=await run(extra);assert.match(r.answer.reason,re);assert.equal(r.entry.state,'prepared');}
});
test('liaison : la lecture demandée est transmise une fois, un refus est expliqué',async()=>{
 const log=memoryLog(),relay=fakeRelay({ordres:{[ID(1)]:{action:'lire',createdAt:NOW}}}),asked=[];await syncRelay({relay,log,now:NOW,askRead:async id=>{asked.push(id);return {ok:true};}});
 await syncRelay({relay,log,now:NOW,askRead:async id=>{asked.push(id);return {ok:true};}});assert.deepEqual(asked,[ID(1)]);
 relay.tree.ordres={[ID(3)]:{action:'relier',offer:'annonce-000000000009',number:'70',createdAt:NOW}};const linked=[];await syncRelay({relay,log,now:NOW,askLink:async o=>{linked.push([o.item,o.number]);return {ok:true};}});assert.deepEqual(linked,[['9','70']]);assert.equal(relay.tree.resultats[ID(1)].state,'ok');
 relay.tree.ordres={[ID(2)]:{action:'lire',createdAt:NOW}};await syncRelay({relay,log,now:NOW});assert.match(relay.tree.resultats[ID(2)].reason,/indisponible/);
});
test('liaison : d’anciennes règles Firebase ne bloquent pas les offres',async()=>{
 const log=memoryLog();await prepare(log,[fav('a','1')]);const relay=fakeRelay({}),write=relay.write;let error='Accès au relais refusé.';
 relay.write=async(path,value)=>{if(path==='offres'&&/"who"/.test(JSON.stringify(value)))throw Error(error);return write(path,value);};
 const r=await syncRelay({relay,log,now:NOW});assert.equal(r.details,false);assert.equal(Object.values(relay.tree.offres)[0].price,36);assert.ok(relay.tree.etat);
 error='Relais momentanément injoignable.';await assert.rejects(syncRelay({relay,log,now:NOW}),/injoignable/);
});
test('hors des heures : le refus du journal est celui que le panneau explique',async()=>{
 const log=memoryLog(),late=new Date(2026,11,22,22,29).getTime();await prepare(log,[fav('a','1')]);const [e]=await log.list();await log.approve(e.key,{price:e.price,text:e.text,by:'kevin'},late);
 const {reason}=await log.ready(e.key,late);assert.ok(readFileSync(new URL('../messaging-panel.mjs',import.meta.url),'utf8').includes(`reason==='${reason}'`),reason);
});
test('heures affichées : les mêmes que celles du journal des envois',()=>{
 assert.deepEqual(SEND_HOURS,{start:LOG_DEFAULTS.startHour,end:LOG_DEFAULTS.endHour,approval:LOG_DEFAULTS.approvalHours,gap:LOG_DEFAULTS.gapMinutes});
 assert.deepEqual([7,8,21,22].map(h=>sendingNow(new Date(2026,11,22,h,30).getTime())),[false,true,true,false]);
});
test('code de liaison : sans mot de passe, refusé s’il est modifié',()=>{
 const config={databaseURL:'https://lucie-test.europe-west1.firebasedatabase.app',apiKey:'k'.repeat(39)};assert.deepEqual(readPairing(' '+pairingCode(config)+'\n'),config);
 for(const text of ['','LUCIE1.@@','LUCIE1.'+btoa('["https://exemple.test","'+'k'.repeat(39)+'"]'),'LUCIE1.'+btoa('null')])assert.throws(()=>readPairing(text));
 assert.match(offerText(12.5),/12,50/);
});
test('publication du PC : gardée quatorze jours pour l’iPhone, une réponse ordinaire un jour',async()=>{
 const relay=fakeRelay({resultats:{'publication-000000000154':{state:'publie',at:NOW-13*864e5},'publication-000000000155':{state:'publie',at:NOW-15*864e5},'ordre-0123456789abcdef':{state:'ok',at:NOW-2*864e5}}});
 await syncRelay({relay,log:memoryLog(),now:NOW});assert.deepEqual(Object.keys(relay.tree.resultats),['publication-000000000154']);
});
