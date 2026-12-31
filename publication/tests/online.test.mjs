import test from 'node:test';
import assert from 'node:assert/strict';
import {matchOnline,readListings} from '../online.mjs';
const row=(number,brand,item,size,price,extra={})=>({number,brand,item,size,price,vinted:true,sold:false,reason:'',...extra});
const ad=(item,title,brand,size,price)=>({item,title,brand,size,price});
const why=(r,item)=>r.doubts.find(d=>d.item===item)?.why;
test('annonces : titre, marque, taille et prix lus dans le libellé, liste complète ou non',()=>{
 const one={item:'1',label:'Veste bleue, col velours – L, marque: Aigle, état: Bon état, taille: L / 40 / 12, 1 045,00 €',price:'1 045,00 €',status:''},r=readListings({total:1,items:[one]});
 assert.deepEqual(r,{listings:[{item:'1',title:'Veste bleue, col velours – L',brand:'Aigle',size:'L / 40 / 12',price:1045}],complete:true});
 assert.equal(readListings({total:2,items:[one]}).complete,false);assert.equal(readListings({total:1,items:[{...one,status:'Brouillon'}]}).listings.length,0);
 assert.deepEqual(readListings({total:1,items:[{item:'2',label:'Réveil, marque: Marvel, état: Neuf, 14,00 €',price:'',status:''}]}).listings[0],{item:'2',title:'Réveil',brand:'Marvel',size:'',price:14});
});
test('liaison : seule quand un article ressort nettement, même si le titre a changé',()=>{
 const rows=[row('1','Aigle','veste bleu logo rouge','L',28),row('2','Levis','721 high rise skinny','26',18),row('3','Levis','710 super skinny','25',15),row('4','Aigle','cuir randonnée','36',30)];
 const r=matchOnline({rows,listings:[ad('11','Veste coupe-vent Aigle bleu marine, logo brodé','Aigle','L',24),ad('12','Jean Levi’s Premium 721 noir W26 L30','Levi\'s','XS',18),ad('13','Chaussures Aigle en cuir de randonnée – 36','Aigle','36',30)]});
 assert.deepEqual(r.linked.map(l=>[l.item,l.number]),[['11','1'],['12','2'],['13','4']]);assert.deepEqual(r.doubts,[]);assert.deepEqual(r.missing,['3']);
 assert.deepEqual(matchOnline({rows,listings:[],complete:false}).missing,[]);
});
test('liaison : le moindre doute est signalé, jamais tranché',()=>{
 const rows=[row('1','Papo','figurine lion','',4),row('2','Papo','figurine cochon','',4),row('3','Gap','manteau laine','38',29),row('4','Cosserat','pantalon velours','43',17),row('5','Nike','veste capuche','S',15,{vinted:false}),row('6','Lee','chemise','M',10,{sold:true})];
 const r=matchOnline({rows,listings:[ad('11','Figurine Papo','Papo','',4),ad('12','Manteau Gap laine 38','Gap','38',12),ad('13','Pantalon Cosserat velours taille 46','Cosserat','XXL',17),ad('14','Veste Nike à capuche S','Nike','S',15),ad('15','Lampe','','',5),ad('16','Chemise Lee M','Lee','M',10)]});
 assert.deepEqual(r.linked,[]);assert.match(why(r,'11'),/ressemblent|clairement/);assert.match(why(r,'12'),/prix/);assert.match(why(r,'13'),/taille/);assert.match(why(r,'14'),/pas coché en ligne/);assert.match(why(r,'15'),/Aucun/);assert.match(why(r,'16'),/Aucun/);
 assert.deepEqual(r.doubts[0].best,['1','2']);assert.deepEqual(r.missing,[],'un article proposé dans un doute n’est pas dit absent');
 const twin=matchOnline({rows:[rows[2]],listings:[ad('21','Manteau Gap laine 38','Gap','38',29),ad('22','Manteau Gap laine 38','Gap','38',29)]});assert.deepEqual(twin.linked,[]);assert.match(why(twin,'21'),/Deux annonces/);
});
test('republication : même titre reconnu, ancienne annonce oubliée ; lien annulé jamais refait',()=>{
 const rows=[row('1','Sans marque','lampe','',9),row('2','Lee','jean','30',10)],known=[{title:'Lampe Déco – verte',number:'1'}],listings=[ad('30','lampe déco verte','','',9)];
 assert.deepEqual(matchOnline({rows,listings,known,links:{10:'1'}}).linked.map(l=>l.number),['1']);
 const r=matchOnline({rows,listings,known,refused:{30:'1'}});assert.deepEqual(r.linked,[]);assert.match(why(r,'30'),/annulé/);
 // Deux articles ont porté ce titre : doute.
 assert.deepEqual(matchOnline({rows:[rows[0],row('3','Sans marque','lampe','',9)],listings,known:[...known,{title:'Lampe déco verte',number:'3'}]}).linked,[]);
});
test('écarts : vendu ou non coché dans le suivi, mais encore en ligne',()=>{
 const rows=[row('1','Lee','jean','30',10,{sold:true}),row('2','Lee','chemise','M',10,{vinted:false}),row('3','Lee','pull','M',10)],listings=[ad('1','a','','',1),ad('2','b','','',1),ad('3','c','','',1)];
 const r=matchOnline({rows,listings,links:{1:'1',2:'2',3:'3'}});assert.deepEqual(r.doubts.map(d=>d.number),['1','2']);assert.match(r.doubts[0].why,/vendu/);assert.match(r.doubts[1].why,/pas coché/);assert.deepEqual(r.missing,[]);
});
test('republication : ancienne annonce encore en ligne, jamais reliée au voisin qui lui ressemble',()=>{
 const rows=[row('1','Levis','511 bleu slim','32',20),row('2','Levis','jean slim','32',20)],old=ad('10','Jean Levi’s 511 bleu slim','Levis','32',20),fresh=ad('20','Levi’s 511 slim bleu W32','Levis','32',20);
 const r=matchOnline({rows,listings:[old,fresh],links:{10:'1'}});assert.deepEqual(r.linked,[]);assert.match(why(r,'20'),/Ressemble au 1, déjà relié/);assert.equal(r.doubts[0].best[0],'1');
 // Le même titre qu’une ancienne annonce connue suffit au doute, même sans marque lisible.
 const known=[{title:'Belle trouvaille',number:'1'}],same=matchOnline({rows,listings:[old,ad('21','Belle trouvaille','Levis','32',20)],links:{10:'1'},known});assert.deepEqual(same.linked,[]);assert.match(why(same,'21'),/Ressemble au 1/);
 // La vraie deuxième annonce reste reliée seule.
 assert.deepEqual(matchOnline({rows,listings:[old,ad('22','Jean Levis slim W32','Levis','32',20)],links:{10:'1'}}).linked.map(l=>l.number),['2']);
 const twice=matchOnline({rows,listings:[old,fresh],links:{10:'1',20:'1'}});assert.deepEqual(twice.doubts.map(d=>[d.item,d.number]),[['20','1']]);assert.match(twice.doubts[0].why,/Deux annonces en ligne sont reliées au 1/);
});
