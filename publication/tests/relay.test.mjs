import test from 'node:test';
import assert from 'node:assert/strict';
import {createRelay,linkRef,publicArticles,publicOffer,publicReading,publishedRef,validID,DRAFT_LIFE,READ_LIFE,readOrder,relayConfig,ORDER_LIFE} from '../relay.mjs';
const T=1e12,ref='offre-0123456789abcdef',id='ordre-0123456789abcdef',config={apiKey:'k'.repeat(39),databaseURL:'https://lucie-test-default-rtdb.europe-west1.firebasedatabase.app'};
const offer={ref,key:'favori|Marie|69',buyer:'Marie',text:'Bonjour Marie',number:'69',price:16,profit:7,state:'prepared',createdAt:T};
const order=(extra,o=[offer],now=T)=>readOrder(id,{action:'envoyer',offer:ref,price:16,createdAt:T,...extra},o,now);

test('relais : l’iPhone reçoit le pseudo, jamais l’identifiant ni le message',()=>{
 const shown=publicOffer(offer,{name:'Schott — parka',price:18});assert.doesNotMatch(JSON.stringify(shown),/Marie|Bonjour|favori/);assert.equal(shown.price,16);
 const full=publicOffer({...offer,buyer:'4242',who:'camille',title:'Parka',favAt:T},{name:'x',price:18},true);assert.equal(full.who,'camille');assert.equal(full.favAt,T);assert.doesNotMatch(JSON.stringify(full),/4242|Bonjour|favori\|/);assert.equal('who' in publicOffer(offer,{},true),false);
 const read=publicReading({order:id,at:T,ready:1,others:[{title:'',who:undefined,why:'x'.repeat(300),buyer:'4242'}]});assert.equal(read.others[0].why.length,200);assert.doesNotMatch(JSON.stringify(read),/4242/);assert.deepEqual(publicReading({at:T,error:'Panne'}),{at:T,state:'echec',reason:'Panne'});
 assert.throws(()=>publicOffer({...offer,ref:'x'},{}));
});
test('relais : un ordre ne change ni prix, ni texte, ni destinataire',()=>{
 const r=order({text:'pirate',key:'autre',buyer:'x'});assert.deepEqual(r.order,{id,action:'envoyer',key:offer.key,price:16,text:offer.text});
 assert.match(order({price:1}).reason,/prix a changé/);assert.equal(order({price:undefined}).ok,false);assert.equal(order({offer:'inconnue-0123456789'}).ok,false);
 assert.match(order({},[{...offer,state:'sent'}]).reason,/déjà traitée/);for(const action of ['publier','supprimer','constructor',null])assert.equal(order({action}).ok,false);assert.equal(readOrder('court',{},[]).ok,false);assert.equal(readOrder(id,null,[]).ok,false);
});
test('relais : ordres en retard refusés, sauf l’arrêt',()=>{
 assert.equal(order({},undefined,T+ORDER_LIFE).ok,true);assert.match(order({},undefined,T+ORDER_LIFE+1).reason,/expiré/);assert.equal(order({createdAt:T+36e5}).ok,false);assert.equal(order({createdAt:'x'}).ok,false);
 assert.equal(order({action:'arreter'},[],T+9*ORDER_LIFE).ok,true);assert.equal(order({action:'brouillon',number:'69; x'}).ok,false);
});
test('relais : une republication vaut 12 heures, avec un prix facultatif',()=>{
 const draft=(extra={},now)=>order({action:'brouillon',number:'069',price:undefined,...extra},[],now);
 assert.deepEqual(draft({},T+DRAFT_LIFE).order,{id,action:'brouillon',number:'69'});assert.match(draft({},T+DRAFT_LIFE+1).reason,/trop ancienne/);assert.equal(draft({price:12.5}).order.price,12.5);
 for(const price of [0,-3,10001,'x'])assert.equal(draft({price}).ok,false,String(price));
});
test('relais : une demande de lecture ne vaut que 15 minutes',()=>{
 assert.deepEqual(order({action:'lire'},[],T+READ_LIFE).order,{id,action:'lire'});assert.match(order({action:'lire'},[],T+READ_LIFE+1).reason,/trop ancienne/);
});
test('relais : relier désigne une annonce et un article, rien d’autre',()=>{
 const ref=linkRef('123');assert.equal(ref,'annonce-000000000123');assert.deepEqual(order({action:'relier',offer:ref,number:'069'},[]).order,{id,action:'relier',item:'123',number:'69'});
 for(const extra of [{offer:'offre-0123456789abcdef',number:'69'},{offer:ref,number:'x'},{offer:ref}])assert.equal(order({action:'relier',...extra},[]).ok,false);
 const others=[{title:'T',who:'c',why:'w',item:'123',best:['1','2','3','4','5','6']}];assert.equal(publicReading({at:T,others}).others[0].best,'1,2,3,4,5');assert.equal('ref' in publicReading({at:T,others},false).others[0],false);
 assert.deepEqual(publicArticles([{number:'69',name:'Jean',price:null,cost:5}]),{69:{name:'Jean'}});
});
test('relais : adresse limitée à Firebase',()=>{
 assert.equal(relayConfig(config).origin,config.databaseURL);for(const databaseURL of ['http://a.firebaseio.com','https://firebaseio.com.example.com','https://a.example.com','https://u@a.firebaseio.com','x'])assert.throws(()=>relayConfig({...config,databaseURL}));
});
test('relais : session renouvelée une fois, mot de passe jamais gardé, panne sans déconnexion',async()=>{
 let saved=null,now=T,mode='ok',refreshes=0;const urls=[];
 const fetcher=async(u,o)=>{urls.push(u);if(u.includes('signInWithPassword'))return Response.json({idToken:'i1',refreshToken:'r1',expiresIn:'3600',localId:'u'});
  if(u.includes('securetoken')){refreshes++;if(mode==='panne')return new Response('',{status:503});if(mode==='refus')return new Response('',{status:400});return Response.json({id_token:'i2',refresh_token:'r2',expires_in:'3600',user_id:'u'});}
  return Response.json({m:o.method});};
 const relay=createRelay(config,{get:async()=>saved,set:async v=>{saved=v;}},fetcher,()=>now);
 await assert.rejects(relay.read('ordres'),/non connecté/);await relay.signIn('a@example.com','secret');assert.equal(saved,'r1');
 await relay.read('ordres');assert.match(urls.at(-1),/\/lucie\/ordres\.json\?auth=i1$/);now+=36e5;await Promise.all([relay.read('ordres'),relay.read('etat')]);assert.equal(refreshes,1);assert.equal(saved,'r2');
 now+=36e5;mode='panne';await assert.rejects(relay.read('ordres'),/momentanément/);assert.equal(saved,'r2');mode='refus';await assert.rejects(relay.read('ordres'),/reconnecte/);assert.equal(saved,null);
 for(const p of ['../x','ordres/../../proprietaire','proprietaire','ordres/a/b'])await assert.rejects(relay.read(p),/refusé/);
});
test('relais : l’écoute suit le protocole de Firebase, se répare seule et s’arrête net',async()=>{
 let saved='r',refreshes=0;const sources=[],heard=[],states=[],waits=[],tick=()=>new Promise(r=>setTimeout(r));
 class Source{constructor(url){this.url=url;this.on={};sources.push(this);}addEventListener(n,f){this.on[n]=f;}close(){this.closed=true;}}
 const fetcher=async u=>{assert.match(u,/securetoken/);refreshes++;return Response.json({id_token:'i'+refreshes,refresh_token:'r',expires_in:'3600',user_id:'u'});};
 const relay=createRelay(config,{get:async()=>saved,set:async v=>{saved=v;}},fetcher,()=>T),later=(run,ms)=>{waits.push({run,ms});return waits.length;};
 for(const path of ['proprietaire','ordres/x','../'])assert.throws(()=>relay.listen(path,{change(){}},Source),/refusé/);
 const stop=relay.listen('ordres',{change:(p,v)=>heard.push([p,v]),state:v=>states.push(v)},Source,later,()=>{});await tick();
 assert.match(sources[0].url,/\/lucie\/ordres\.json\?auth=i1$/);sources[0].on.put({data:'{"path":"/","data":null}'});sources[0].on.patch({data:'{"path":"/a","data":{"b":1}}'});sources[0].on.put({data:'abîmé'});
 assert.deepEqual(heard,[['/',null],['/a',{b:1}]]);assert.deepEqual(states,[true,true]);
 sources[0].on.error({});assert.equal(sources[0].closed,true);assert.equal(waits[0].ms,5000);sources[0].on.put({data:'{"path":"/","data":1}'});assert.equal(heard.length,2,'une écoute fermée ne parle plus');
 waits[0].run();await tick();sources[1].on.error({});assert.equal(waits[1].ms,10000);waits[1].run();await tick();
 sources[2].on.put({data:'{"path":"/","data":2}'});sources[2].on.auth_revoked({});assert.equal(waits[2].ms,0);waits[2].run();await tick();assert.equal(refreshes,2);assert.match(sources[3].url,/auth=i2$/);
 sources[3].on.cancel({});assert.equal(waits[3].ms,60000);stop();waits[3].run();await tick();assert.equal(sources.length,4);
});
test('relais : une publication ne dit que le numéro et l’heure',()=>{
 assert.equal(publishedRef('154'),'publication-000000000154');assert.equal(validID(publishedRef('154')),true);
});
