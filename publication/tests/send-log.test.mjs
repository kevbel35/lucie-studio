import test from 'node:test';
import assert from 'node:assert/strict';
import {createSendLog,sendKey} from '../send-log.mjs';
const T=new Date(2026,11,22,10).getTime(),MIN=6e4,H=60*MIN;
function memory(){const map=new Map();return {map,async transact(fn){return fn({get:k=>map.get(k),all:()=>[...map.values()],put:e=>map.set(e.key,e),remove:k=>map.delete(k)});}};}
const fav=(buyer,number='69')=>({kind:'favori',buyer,number,price:16,text:'Je peux vous le proposer à 16 €.'});
const reply=(message='m1')=>({kind:'reponse',conversation:'c1',message,buyer:'a',text:'Oui, disponible.'});
const setup=()=>{const store=memory();return {store,log:createSendLog(store)};};
const ready=async(log,data,by='kevin',now=T)=>{const {entry}=await log.prepare(data,now);assert.deepEqual(await log.approve(entry.key,{price:entry.price,text:entry.text,by},now),{ok:true});return entry.key;};

test('journal : deux touches sur Envoyer ne donnent qu’un envoi',async()=>{
 const {log}=setup(),key=await ready(log,fav('a'));
 const results=await Promise.all([log.claim(key,T),log.claim(key,T)]);assert.deepEqual(results.map(r=>r.ok),[true,false]);
 await log.finish(key,'sent','',T);assert.equal((await log.claim(key,T)).ok,false);assert.equal((await log.prepare(fav('a'),T)).ok,false);
});
test('journal : une interruption devient incertaine et ne repart jamais',async()=>{
 const {store,log}=setup(),key=await ready(log,fav('a'));await log.claim(key,T);
 const again=createSendLog(store);assert.equal(await again.recover(T),1);assert.equal((await again.list())[0].state,'uncertain');
 assert.equal((await again.claim(key,T)).ok,false);assert.equal((await again.approve(key,{price:16,text:fav('a').text,by:'kevin'},T)).ok,false);assert.equal((await again.prepare(fav('a'),T)).ok,false);
 assert.deepEqual(await again.settle(key,true,T),{ok:true});assert.equal((await again.list())[0].state,'sent');
});
test('journal : l’accord vaut pour un prix et un texte',async()=>{
 const {log}=setup(),{entry}=await log.prepare(fav('a'),T);
 assert.match((await log.approve(entry.key,{price:15,text:entry.text,by:'kevin'},T)).reason,/changé/);assert.match((await log.approve(entry.key,{price:16,text:'autre',by:'kevin'},T)).reason,/changé/);
 assert.match((await log.approve(entry.key,{price:16,text:entry.text,by:'auto'},T)).reason,/validation de Kevin/);assert.equal((await log.approve(entry.key,{price:16,text:entry.text},T)).ok,false);
 assert.equal((await log.claim(entry.key,T)).ok,false);
});
test('journal : accords et propositions expirent',async()=>{
 const {log}=setup(),key=await ready(log,fav('a'));assert.match((await log.claim(key,T+4*H+1)).reason,/expiré/);assert.equal((await log.claim(key,T)).ok,false);
 const [e]=await log.list();assert.deepEqual([e.state,e.approvedAt,e.approvedBy],['prepared',undefined,undefined]);
 await log.approve(key,{price:16,text:e.text,by:'kevin'},T+29*24*H);assert.equal(await log.renew(T+29*24*H+H),0);assert.equal(await log.renew(T+29*24*H+5*H),1);assert.equal((await log.list())[0].state,'prepared');
 const {entry}=await log.prepare(fav('b'),T);assert.match((await log.approve(entry.key,{price:16,text:entry.text,by:'kevin'},T+30*24*H+1)).reason,/expirée/);
});
test('journal : vingt personnes par jour pour les favoris, envoi incertain compris',async()=>{
 const {log}=setup();for(const [i,b] of ['a',...Array.from({length:19},(_,i)=>'p'+i)].entries()){const at=T+i*5*MIN,key=await ready(log,fav(b));assert.equal((await log.claim(key,at)).ok,true);await log.finish(key,i?'sent':'uncertain','',at);}
 const end=T+20*5*MIN,key=await ready(log,fav('e'));assert.match((await log.claim(key,end)).reason,/Limite du jour/);
 assert.equal((await log.claim(await ready(log,fav('a','70')),end)).ok,true);
 const next=createSendLog(memory()),k=await ready(next,fav('z'),'kevin',T+24*H);assert.equal((await next.claim(k,T+24*H)).ok,true);
});
test('journal : cinq minutes entre deux offres, envoi incertain compris, pas après un échec',async()=>{
 const {log}=setup(),[a,b,c,d]=[await ready(log,fav('a')),await ready(log,fav('b')),await ready(log,fav('c')),await ready(log,fav('d'))];assert.equal(await log.nextAt(),0);
 await log.claim(a,T);await log.finish(a,'failed','',T);assert.equal(await log.nextAt(),0);
 assert.equal((await log.claim(b,T)).ok,true);await log.finish(b,'uncertain','',T);assert.equal(await log.nextAt(),T+5*MIN);
 assert.match((await log.ready(c,T+5*MIN-1)).reason,/son tour/);assert.match((await log.claim(c,T+5*MIN-1)).reason,/son tour/);assert.equal((await log.claim(c,T+5*MIN)).ok,true);await log.finish(c,'sent','',T+6*MIN);assert.equal(await log.nextAt(),T+10*MIN);
 // Une réponse n’attend pas le tour des offres.
 assert.equal((await log.claim(await ready(log,reply()),T+6*MIN)).ok,true);assert.equal((await log.claim(d,T+10*MIN)).ok,false);
});
test('journal : heures, un envoi à la fois et délai d’annulation',async()=>{
 const {log}=setup(),night=new Date(2026,11,22,22).getTime();
 assert.match((await log.claim(await ready(log,fav('n'),'kevin',night),night)).reason,/heures/);
 const auto=await ready(log,reply(),'auto');assert.match((await log.claim(auto,T+MIN)).reason,/annulation/);assert.equal((await log.claim(auto,T+2*MIN)).ok,true);
 assert.match((await log.claim(await ready(log,reply('m2')),T)).reason,/en cours/);await log.finish(auto,'failed','',T);
 const other=await ready(log,reply('m3'),'auto');assert.deepEqual(await log.cancel(other,T),{ok:true});assert.equal((await log.claim(other,T+3*MIN)).ok,false);
});
test('journal : « Tout arrêter » survit à un redémarrage',async()=>{
 const {store,log}=setup(),key=await ready(log,fav('a'));await log.stop('vérification Vinted.',T);
 const again=createSendLog(store);assert.match((await again.claim(key,T)).reason,/arrêtée : vérification/);assert.equal((await again.list()).length,1);await again.resume();assert.equal((await again.claim(key,T)).ok,true);
});
test('journal : après 90 jours, le texte part mais pas la protection contre un doublon',async()=>{
 const {log}=setup(),key=await ready(log,fav('a'));await log.claim(key,T);await log.finish(key,'sent','',T);const later=T+91*24*H;
 assert.equal(await log.purge(later),1);assert.equal(await log.purge(later),0);const [e]=await log.list();assert.equal(e.text,undefined);assert.equal(e.buyer,undefined);assert.equal((await log.prepare(fav('a'),later)).ok,false);
});
test('journal : identifiants sans ambiguïté',()=>{
 assert.notEqual(sendKey({kind:'favori',buyer:'a|1',number:'2'}),sendKey({kind:'favori',buyer:'a',number:'1|2'}));
 assert.equal(sendKey({kind:'lot',buyer:'a',numbers:['2','1']}),sendKey({kind:'lot',buyer:'a',numbers:['1','2']}));
 assert.throws(()=>sendKey({kind:'favori',buyer:'',number:'1'}));assert.throws(()=>sendKey({kind:'lot',buyer:'a',numbers:['1','1']}));assert.throws(()=>sendKey({kind:'x'}));
});
