import test from 'node:test';
import assert from 'node:assert/strict';
import {createRelay,linkRef,publicArticles,publicOffer,publicReading,READ_LIFE,readOrder,relayConfig,ORDER_LIFE} from '../relay.mjs';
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
 assert.equal(order({action:'arreter'},[],T+9*ORDER_LIFE).ok,true);assert.deepEqual(order({action:'brouillon',number:'069'}).order,{id,action:'brouillon',number:'69'});assert.equal(order({action:'brouillon',number:'69; x'}).ok,false);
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
