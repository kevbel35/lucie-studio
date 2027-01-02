import test from 'node:test';
import assert from 'node:assert/strict';
import {askedRepost,checkDraft,compose,nextRepost,publicRepost,recoverReposts,repostRef,republish,REPOST} from '../repost.mjs';
const T=new Date(2027,0,2,12).getTime(),pic={name:'p.jpg',data:'data:image/jpeg;base64,AA=='};
const OLD={item:'500',title:'Jean Levi’s 511',path:['Hommes','Vêtements','Jeans'],price:'9,00 €',description:'Jean gris.',details:{category:'Jeans',brand:"Levi's",size:'W33 | FR 42',condition:'Satisfaisant',color:'Bleu',material:'Coton, Denim',package:'package_type_selector_1'},photoURLs:['a','b']};
const FICHE={title:'Jean Levi’s 511 gris',description:'Un jean gris.',price:'12.00',details:{size:'W33 L34',condition:'Bon état'},photos:[pic,pic,pic]};

// Faux Vinted : `log` garde l’ordre des gestes, `o` déforme une étape.
function shop(o={}){
 const log=[],drafts=(o.drafts||[{item:'400',title:'Autre'}]).slice();let saved=null,tabs=0,gone=false;const urls=new Map();
 return {log,web:{open:async url=>{urls.set(++tabs,new URL(url).pathname);return tabs;},close:async id=>{urls.delete(id);},call:async(id,lib,name,value)=>{
  const path=urls.get(id);
  switch(name){
   case 'listing':if(gone||o.reserved?.(log))throw Object.assign(Error('réservée'),{before:true});return {item:value,title:OLD.title,path:OLD.path,price:OLD.price};
   case 'capture':if(path==='/items/500/edit')return structuredClone(OLD);log.push('relu');return {title:saved.title,description:saved.description,price:saved.price,details:{},photoURLs:saved.photos.slice(o.lost||0).map(()=>'x')};
   case 'showDrafts':return true;case 'drafts':return {total:drafts.length,loaded:true,items:drafts};
   case 'ready':case 'uploaded':return true;
   case 'fill':log.push('rempli');saved=value;return {checks:[{label:'Titre',ok:!o.badTitle,message:'différent'},{label:'Photos',ok:true},{label:'Colis',ok:false}]};
   case 'saveDraft':log.push('brouillon');if(!o.unsaved){drafts.unshift({item:'600',title:saved.title});urls.set(id,'/member/77');}return true;
   case 'where':return urls.get(id);case 'askDelete':return true;case 'deleteReady':return true;
   case 'confirmDelete':log.push('supprimé '+value);if(!o.stuck){gone=true;urls.set(id,'/member/77');}return true;
  }
  throw Error(name);
 }},saved:()=>saved};
}
const go=(s,extra={})=>republish({item:'500',member:'77',fiche:FICHE,web:s.web,photo:async()=>pic,pause:async()=>{},...extra});

test('republier : brouillon enregistré et relu avant toute suppression',async()=>{
 const s=shop(),r=await go(s);assert.deepEqual(s.log,['rempli','brouillon','relu','supprimé 500']);assert.equal(r.draft,'600');assert.equal(r.deleted,true);assert.match(r.text,/À compléter : colis/);
 const d=s.saved();assert.equal(d.photos.length,3);assert.equal(d.price,'9.00');assert.equal(d.details.categoryPath,'Hommes > Vêtements > Jeans');assert.equal(d.details.size,'W33 | FR 42');assert.equal(d.details.condition,'Bon état');
});
test('republier : au moindre écart, l’ancienne annonce reste',async()=>{
 for(const [o,re] of [[{lost:1},/photos \(2 sur 3\)/],[{reserved:log=>log.includes('relu')},/réservée/]]){const s=shop(o),r=await go(s);assert.equal(r.deleted,false);assert.match(r.text,re);assert.ok(!s.log.some(x=>x.startsWith('supprimé')));}
 const stuck=shop({stuck:true}),r=await go(stuck);assert.equal(r.deleted,false);assert.match(r.text,/non confirmée/);
 for(const [o,re,log] of [[{badTitle:true},/non enregistré/,['rempli']],[{unsaved:true},/n’apparaît pas/,['rempli','brouillon']],[{reserved:()=>true},/réservée/,[]]]){const s=shop(o);await assert.rejects(go(s),re);assert.deepEqual(s.log,log);}
 const twice=shop({drafts:[{item:'450',title:'x'}]});await assert.rejects(go(twice,{previous:'450'}),/attend déjà/);assert.deepEqual(twice.log,[]);
});
test('republier : sans fiche l’ancienne annonce est copiée, sans ancienne annonce rien n’est supprimé',async()=>{
 const s=shop(),r=await go(s,{fiche:null,price:7.5});assert.equal(s.saved().photos.length,2);assert.equal(s.saved().price,'7.50');assert.match(r.text,/copiés/);
 const alone=shop();await go(alone,{item:null});assert.deepEqual(alone.log,['rempli','brouillon']);assert.equal(alone.saved().price,'12.00');
 assert.throws(()=>compose({}),/Ni fiche/);assert.match(compose({old:OLD,fiche:{...FICHE,details:{size:'W30'}}}).notes[0],/ta fiche dit W30/);
 assert.deepEqual(checkDraft({title:'A  b',description:'x\n\ny',price:'9.00',photos:[1]},{title:'a b',description:'x\ny',price:'9,00 €',photoURLs:['x']}),[]);
});
test('demandes : une par article, espacées, limitées, jamais reprises seules',()=>{
 const list={};assert.equal(askedRepost(list,{number:'69',price:8},T).ok,true);assert.match(askedRepost(list,{number:'69'},T).reason,/déjà demandée/);assert.equal(nextRepost(list,T).asked,8);
 Object.assign(list[69],{state:'pret',draft:'600',text:'ok',startedAt:T,endedAt:T,at:T});assert.deepEqual(publicRepost(list[69]),{state:'pret',at:T,reason:'600|8|ok'});assert.match(repostRef('69'),/^brouillon-0{10}69$/);
 askedRepost(list,{number:'70'},T);assert.equal(nextRepost(list,T+6e4),null);assert.equal(nextRepost(list,T+REPOST.gapMinutes*6e4).number,'70');
 list[70].state='encours';recoverReposts(list,T);assert.equal(list[70].state,'echec');assert.equal(askedRepost(list,{number:'69'},T).ok,true);assert.equal(list[69].previous,'600');
 for(let n=100;n<118;n++)list[n]={number:String(n),state:'pret',at:T,startedAt:T};assert.equal(askedRepost(list,{number:'300'},T).ok,true);assert.match(askedRepost(list,{number:'301'},T).reason,/Limite de 20/);
 recoverReposts(list,T+15*864e5);assert.deepEqual(Object.keys(list),['69','300']);
});
