import test from 'node:test';
import assert from 'node:assert/strict';
import {amount,when,unreadCount,favourites,readConversation} from '../inbox.mjs';
import {answerOffer} from '../negotiation.mjs';
import {sendKey} from '../send-log.mjs';
const T='21/12/2026 10:00:00',U='21/12/2026 11:00:00';
const offer=(from,price,status='',time=T)=>({type:'offer',from,price:price+' €',listed:'15,00 €',status,open:from==='buyer'&&!status,time}),message=(from,text='Bonjour',time=U)=>({type:'message',from,text,time});
const read=(events,extra={})=>readConversation({id:'c1',buyerHref:'/member/42-test',itemHref:'/items/99',price:'15,00 €',events,...extra});

test('montants, dates et compteur : seul le format connu est accepté',()=>{
 assert.equal(amount('1\u202f234,50\u00a0€'),1234.5);assert.equal(amount('9,00 €'),9);for(const x of ['','9.00 €','9,00','£9,00','-9,00 €','9,00 € 8,00 €',null])assert.equal(amount(x),null,String(x));
 assert.equal(when('22/12/2026 07:16:03'),new Date(2026,11,22,7,16,3).getTime());for(const x of ['','31/02/2026 10:00:00','il y a 3 jours'])assert.equal(when(x),null,x);
 assert.equal(unreadCount({label:'12 nouveaux messages'}),12);assert.equal(unreadCount({label:'Messages'}),0);assert.equal(unreadCount({label:'Autre'}),null);
});
test('favoris : un par acheteur et annonce, les illisibles sont comptés',()=>{
 const fav=(query,time=T,href='/inbox/want_it?')=>({href:href+query,text:'camille a ajouté ton article Jean à ses favoris à ses favoris.',time});
 const r=favourites([fav('receiver_id=1&item_id=5'),fav('receiver_id=1&item_id=5',U),fav('receiver_id=2&item_id=5'),{href:'/member/3',text:'x a mis en ligne',time:T},fav('receiver_id=1'),fav('receiver_id=3&item_id=5','hier'),fav('','','/member/9?'),fav('receiver_id=4&item_id=5',T,'https://exemple.test/inbox/want_it?')]);
 assert.deepEqual(r.items.map(x=>[x.buyer,x.item,x.at]),[['1','5',when(U)],['2','5',when(T)]]);assert.equal(r.items[0].title,'Jean à ses favoris');assert.equal(r.items[0].who,'camille');assert.equal(r.unreadable,4);
});
test('conversation : à qui de répondre',()=>{
 assert.equal(read([]).state,'waiting');assert.equal(read([offer('buyer','9,00')]).state,'offer');
 assert.equal(read([offer('buyer','9,00','Refusée')]).state,'waiting');assert.equal(read([offer('buyer','9,00','Annulée')]).state,'waiting');assert.equal(read([message('kevin')]).state,'waiting');
 const m=read([message('kevin'),message('buyer','Dispo ?')]);assert.equal(m.state,'message');assert.equal(m.text,'Dispo ?');assert.equal(m.message,U+'#2');
 assert.equal(read([offer('buyer','9,00','- Offre acceptée')]).state,'closed');assert.equal(read([offer('buyer','9,00'),{type:'status',text:'Vendu',time:U}]).state,'closed');
});
test('conversation : le doute revient à Kevin',()=>{
 for(const events of [[offer('buyer','9,00','Expirée')],[offer('buyer','9,00','En attente')],[{...offer('buyer','9,00'),open:false}],[{...offer('buyer','9,00','Refusée'),open:true}],[offer('buyer','neuf')],[message('')],[message('buyer','x','hier')],[offer('buyer','9,00'),message('buyer')],[offer('buyer','9,00'),offer('buyer','10,00','',U)]])assert.equal(read(events).state,'manual',JSON.stringify(events));
 assert.equal(read([],{itemHref:'/bundle/3'}).state,'manual');assert.equal(read([],{buyerHref:''}).state,'manual');assert.equal(read([],{price:''}).state,'manual');
});
test('offre lue : prix barré, prix déjà proposés et clé d’envoi stables',()=>{
 const r=read([offer('buyer','9,00','Refusée'),offer('kevin','12,00'),offer('buyer','10,00','',U)],{price:'12,00 €'});
 assert.equal(r.price,15);assert.deepEqual(r.proposed,[12]);assert.equal(r.offer,10);
 assert.deepEqual(answerOffer({...r,cost:3}),{action:'counter',price:11.8});
 const longer=read([message('buyer','Avant','20/12/2026 09:00:00'),offer('buyer','10,00','',U)]);assert.equal(sendKey({kind:'reponse',...longer}),sendKey({kind:'reponse',...r}));
});
