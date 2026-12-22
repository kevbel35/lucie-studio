import test from 'node:test';
import assert from 'node:assert/strict';
import {PRICE_DEFAULTS as D,floorPrice,answerOffer,favouriteOffer,bundleOffer,articleGate} from '../negotiation.mjs';
const jacket={price:40,cost:15};
const answer=(offer,extra={})=>answerOffer({...jacket,offer,...extra});

test('minimum : tranche, coût d’achat et choix de Kevin',()=>{
 assert.equal(floorPrice(jacket).floor,32);assert.equal(floorPrice({price:40,cost:31}).floor,34);assert.equal(floorPrice({...jacket,manualFloor:36}).floor,36);
 assert.equal(floorPrice({price:10,cost:1}).floor,8);assert.equal(floorPrice({price:10.01,cost:1}).floor,6.01);assert.equal(floorPrice({price:500,cost:1}).floor,475);
 assert.equal(floorPrice({price:2,cost:0},{...D,margin:0}).floor,1);
});
test('minimum : une donnée absente ou douteuse ne donne jamais de prix',()=>{
 for(const item of [{price:null,cost:4},{price:0,cost:4},{price:'40',cost:4},{price:NaN,cost:4},{price:40,cost:null},{price:40},{price:40,cost:-1},{price:40,cost:4,manualFloor:'x'},{price:10,cost:9},{price:40,cost:4,manualFloor:41}]){
  assert.equal(floorPrice(item).ok,false);assert.equal(answerOffer({...item,offer:39}).action,'manual');assert.equal(favouriteOffer(item).action,'manual');
 }
});
test('offre : acceptée au minimum, refusée un centime dessous',()=>{
 assert.deepEqual(answer(32),{action:'accept',price:32});assert.deepEqual(answer(31.99),{action:'counter',price:36});assert.deepEqual(answer(40),{action:'accept',price:40});
 for(const bad of [null,undefined,0,-5,NaN,'30'])assert.equal(answer(bad).action,'manual');assert.equal(answer(41).action,'manual');
});
test('offre : 36, puis 34, puis 32, puis refus',()=>{
 const proposed=[],seen=[];for(let i=0;i<4;i++){const r=answer(20,{proposed});seen.push([r.action,r.price]);proposed.push(r.price);}
 assert.deepEqual(seen,[['counter',36],['counter',34],['final',32],['refuse',32]]);
});
test('offre : un prix déjà proposé ou accepté est tenu',()=>{
 assert.deepEqual(answer(37,{proposed:[36]}),{action:'remind',price:36});assert.deepEqual(answer(36,{proposed:[36]}),{action:'accept',price:36});
 assert.deepEqual(answer(20,{proposed:[36]}),{action:'counter',price:34});assert.deepEqual(answer(33,{proposed:[34]}),{action:'accept',price:33});
 assert.deepEqual(answer(30,{accepted:33}),{action:'remind',price:33});assert.deepEqual(answer(35,{accepted:33}),{action:'remind',price:33});assert.deepEqual(answer(33,{accepted:33}),{action:'accept',price:33});
 assert.equal(answer(30,{proposed:[30],cost:35}).action,'manual');assert.equal(answer(30,{proposed:['x']}).action,'manual');
});
test('offre : jamais sous le minimum ni plus cher qu’avant, sur toute la grille',()=>{
 for(let price=1;price<=120;price+=.5)for(let cost=0;cost<price;cost+=2.5){
  const minimum=floorPrice({price,cost});if(!minimum.ok)continue;
  const fav=favouriteOffer({price,cost});if(fav.action==='propose')assert.ok(fav.price>=minimum.floor&&fav.price<price);
  const proposed=[];let steps=0;
  for(;;){const r=answerOffer({price,cost,offer:.01,proposed});if(minimum.floor<=.01||r.action==='refuse'||r.action==='accept')break;
   assert.ok(['counter','final'].includes(r.action),`${price} ${cost} ${r.action}`);assert.ok(r.price>=minimum.floor&&r.price<(proposed.at(-1)??price),`${price} ${cost} ${r.price}`);proposed.push(r.price);assert.ok(++steps<=3);}
 }
});
test('favori : remise bornée et bénéfice',()=>{
 assert.deepEqual(favouriteOffer(jacket),{action:'propose',price:36,profit:21});assert.deepEqual(favouriteOffer({price:40,cost:35}),{action:'propose',price:38,profit:3});
 assert.equal(favouriteOffer({price:40,cost:37}).action,'manual');for(const favouritePercent of [0,4,21,NaN])assert.equal(favouriteOffer(jacket,{...D,favouritePercent}).action,'manual');
});
test('lot : somme des minimums, un article douteux bloque tout',()=>{
 assert.deepEqual(bundleOffer([jacket,{price:20,cost:5}]),{action:'propose',price:54,total:60,profit:34});
 assert.equal(bundleOffer([{price:40,cost:36},{price:20,cost:16}]).price,58);
 assert.equal(bundleOffer([jacket]).action,'manual');assert.match(bundleOffer([jacket,{number:'7',price:20,cost:null}]).reason,/#7.*Coût/);
});
test('contrôle du suivi : vendu, en retour, ancien, eBay',()=>{
 const now=1e12,at={sheetAt:now-59*6e4,now},row={reason:'',sold:false,vinted:true,ebay:false,check:''},gate=(extra,when=at)=>articleGate({...row,...extra},when).state;
 assert.equal(gate({}),'ok');assert.equal(gate({sold:true}),'blocked');assert.equal(gate({reason:'retour non terminé'}),'blocked');assert.equal(articleGate(undefined,at).state,'blocked');
 assert.equal(gate({},{sheetAt:now-61*6e4,now}),'blocked');assert.equal(gate({},{sheetAt:now+1,now}),'blocked');assert.equal(gate({},{now}),'blocked');
 assert.equal(gate({ebay:true}),'manual');assert.equal(gate({vinted:false}),'manual');assert.equal(gate({check:'À vérifier : prix'}),'manual');
});
