import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {vintedURL,imageURL,priceNumber,parseCSV,fromCSV,validateRecord,cleanText} from '../src/core.mjs';
test('limite les URL aux destinations prévues, sans identifiants',()=>{
  assert.ok(vintedURL('https://www.vinted.fr/items/123/edit',true));
  assert.ok(vintedURL('https://www.vinted.fr/items/new'));
  for(const u of ['https://www.vinted.fr.evil.test/items/new','javascript:alert(1)','https://evil@www.vinted.fr/items/new','https://www.vinted.fr/inbox'])assert.equal(vintedURL(u),false);
  assert.ok(imageURL('https://images1.vinted.net/tc/photo.webp?s=1'));
  for(const u of ['https://vinted.net/api','https://images1.vinted.net.evil.test/x','http://images1.vinted.net/x'])assert.equal(imageURL(u),false);
});
test('CSV Sheets avec titre du document, multiligne, virgules et guillemets',()=>{
  const text='Préparation republication\r\nClôturé,N°,Plateforme,Titre à relire,Description à relire,Prix (€)\r\nFALSE,204,Vinted,"Réveil, Marvel","Ligne 1\nTexte ""cité""",14\r\nTRUE,205,Vinted,Ancienne,Texte,10\r\nFALSE,206,eBay,Autre,Texte,12';
  const r=fromCSV(text);assert.equal(r.length,1);assert.equal(r[0].article,'204');assert.equal(r[0].description,'Ligne 1\nTexte "cité"');
  assert.deepEqual(parseCSV('a;b\n"x;y";"z"'),[['a','b'],['x;y','z']]);
  assert.throws(()=>parseCSV('a,b\n"incomplet'));
});
test('prix français validé, pas de prix inventé',()=>{
  assert.equal(priceNumber('25,00\u00a0€'),'25.00');assert.equal(priceNumber('3,04'),'3.04');
  for(const p of ['','gratuit','-2','0','15,555','12 euros'])assert.throws(()=>priceNumber(p));
});
test('nettoyage conserve les mots et défauts',()=>{assert.equal(cleanText(' Trou visible.  \r\n\r\n\r\nMesure : 41 cm. '),'Trou visible.\n\nMesure : 41 cm.');});
test('import ignore les propriétés actives et rejette SVG/HTML',()=>{
  const r={title:'Test',description:'<img onerror=alert(1)>',photos:[],source:'javascript:alert(1)',details:{brand:'Marque',__proto__:{evil:true}},status:'Publié automatiquement'};
  const safe=validateRecord(r);assert.equal(safe.source,'');assert.equal(safe.status,'À préparer');assert.equal(safe.details.brand,'Marque');
  for(const data of ['data:image/svg+xml;base64,AAAA','data:text/html;base64,AAAA'])assert.throws(()=>validateRecord({...r,photos:[{data}]}));
});
// Form fixture for the actual content adapter. Does not connect to Vinted or alter an account.
function fixture(path='/items/new',{occupied=false,existing=false}={}){
  class Input{constructor(value=''){this._value=value;this.events=[];this.tagName='INPUT';}set value(v){this._value=v;}get value(){return this._value;}dispatchEvent(e){this.events.push(e.type);}}
  class Textarea extends Input{constructor(v){super(v);this.tagName='TEXTAREA';}set value(v){this._value=v;}get value(){return this._value;}}
  const nodes={title:new Input(occupied?'Déjà rempli':''),description:new Textarea(''),price:new Input('')},file=new Input();
  let clicks=0;const photo={currentSrc:'https://images1.vinted.net/photo.webp',complete:true,naturalWidth:800};
  const document={getElementById:id=>nodes[id]||null,querySelectorAll:s=>s.includes('media-select-photo-')&&(existing||file.files?.length)?[photo]:[],querySelector:s=>s.includes('type="file"')?file:null};
  const context={getComputedStyle:()=>({visibility:'visible'}),setTimeout,document,location:{pathname:path,href:'https://www.vinted.fr'+path},HTMLInputElement:Input,HTMLTextAreaElement:Textarea,Event:class{constructor(type){this.type=type;}},File:class{constructor(bytes,name,options){this.name=name;this.bytes=bytes;this.type=options.type;}},DataTransfer:class{constructor(){const files=[];this.files=files;this.items={add:f=>files.push(f)};}},atob:s=>Buffer.from(s,'base64').toString('binary'),Uint8Array};
  vm.createContext(context);vm.runInContext(readFileSync(new URL('../src/dom.js',import.meta.url),'utf8'),context);
  return {adapter:context.LucieRepost,nodes,file,clicks:()=>clicks};
}
const fillData={title:'Titre correct',description:'Défaut conservé.',price:'25.00',photos:[{name:'photo.jpg',data:'data:image/jpeg;base64,AQID'}]};
test('préremplit seulement /items/new et ne soumet jamais le formulaire',async()=>{
  const f=fixture();const result=await f.adapter.fill(fillData);assert.equal(f.nodes.title.value,'Titre correct');assert.equal(f.nodes.price.value,'25,00');assert.equal(f.nodes.description.value,'Défaut conservé.');assert.equal(f.file.files.length,1);assert.equal(result.checks.find(c=>c.label==='Photos').ok,true);assert.equal(f.clicks(),0);
  await assert.rejects(()=>fixture('/items/123/edit').adapter.fill(fillData),/nouvelle annonce/);
});
test('aucun remplacement du texte préexistant sans accord explicite',async()=>{
  const f=fixture('/items/new',{occupied:true});await assert.rejects(()=>f.adapter.fill(fillData),/déjà du texte/);assert.equal(f.nodes.title.value,'Déjà rempli');
  await f.adapter.fill({...fillData,overwrite:true});assert.equal(f.nodes.title.value,fillData.title);
});
test('photos présentes conservées et données invalides refusées avant écriture',async()=>{
  const f=fixture('/items/new',{existing:true});const r=await f.adapter.fill(fillData);assert.equal(r.checks.find(c=>c.label==='Photos').ok,false);
  const bad=fixture();await assert.rejects(()=>bad.adapter.fill({...fillData,photos:[{data:'data:text/html;base64,AAAA'}]}));assert.equal(bad.nodes.title.value,'');
});
test('capture réservée au formulaire Modifier',()=>{assert.throws(()=>fixture().adapter.capture(),/Modifier/);const f=fixture('/items/123/edit',{occupied:true,existing:true});const r=f.adapter.capture();assert.equal(r.title,'Déjà rempli');assert.equal(r.photoURLs.length,1);});
test('contrôle final : un prix modifié après transfert est signalé',async()=>{
 const f=fixture();await f.adapter.fill(fillData);f.nodes.price.value='99,00 €';
 const result=f.adapter.assess(fillData);
 assert.equal(result.checks.find(c=>c.label==='Prix').ok,false);
 assert.equal(result.complete,false);
});
test('catégorie réduite au dernier niveau : aucune catégorie ou genre inventé',async()=>{
 const f=fixture();let clicks=0;
 f.nodes.category={getClientRects:()=>[{}],querySelector:()=>null,click:()=>clicks++};
 // Without category_path the category control must never be clicked.
 const result=await f.adapter.fill({...fillData,details:{category:'Manteaux'}});
 assert.equal(clicks,0);assert.equal(result.checks.find(c=>c.label==='Catégorie').ok,false);
});
