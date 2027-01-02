import test from 'node:test';
import assert from 'node:assert/strict';
import {vary,another,facts,marks} from '../variant.mjs';
const jean={title:'Jean Levi’s 510 Skinny bleu M',details:{size:'M'},description:'Jean Levi’s 510 Skinny bleu. Taille M. Très bon état. À savoir : un petit accroc sur une jambe, voir photo. 99 % coton, 1 % élasthanne. Largeur et longueur à plat en photo.\n\nEnvoi rapide et soigné ! 📦\n#Levis'};
const seeded=seed=>()=>(seed=(seed*16807)%2147483647)/2147483647;
test('variation : tournures changées, faits et mots-dièse identiques, même après vingt republications',()=>{
 let now=jean;
 for(let i=1;i<=20;i++){
  const v=vary(now,seeded(i*7919));assert.notEqual(v.description,now.description);assert.equal(facts(v.description),facts(jean.description));
  for(const fact of ['Levi’s 510 Skinny bleu','un petit accroc sur une jambe','99 % coton, 1 % élasthanne','#Levis'])assert.ok(v.description.includes(fact),fact);
  assert.match(v.description,/très bon état/i);assert.match(v.description,/taille (: )?M\./i);
  assert.ok(['Jean Levi’s 510 Skinny bleu M','Jean Levi’s 510 Skinny bleu taille M'].includes(v.title));
  assert.equal(v.parts.map(p=>p.text).join(''),v.description);now={...now,...v};
 }
});
test('variation : un texte sans tournure connue reste intact',()=>{
 const d='Objet rare\u00a0! Mesure : 41 cm. Trou visible au dos.';const v=vary({title:'Objet rare',description:d});
 assert.equal(v.description,d);assert.equal(v.title,'Objet rare');assert.equal(v.changes,0);
});
test('variation : sigles, pointures et tailles doubles ne sont pas abîmés',()=>{
 const v=vary({title:'Dr. Martens 1460 36',details:{size:'36'},description:'Dr. Martens 1460, effet croco. Pointure EU 36, UK 3,5. Parka Schott N.Y.C. pour femme.'});
 assert.equal(v.title,'Dr. Martens 1460 36');assert.match(v.description,/^Dr\. Martens 1460, effet croco\. Pointure : EU 36, UK 3,5\. Parka Schott N\.Y\.C\. pour femme\.$/);
 assert.equal(vary({title:'Chino US 32 / EU 42',details:{size:'42'},description:''}).title,'Chino US 32 / EU 42');
});
test('« Autre version » repart du texte de départ et évite les versions déjà vues',()=>{
 const seen=[];for(let i=0;i<8;i++){const v=another(jean,seen,seeded(i+11));assert.ok(!seen.includes(v.description));seen.push(v.description);}
});
test('contrôle des faits : un chiffre, un état ou un défaut en plus ou en moins se voit',()=>{
 const f=facts(jean.description);
 for(const [a,b] of [['Très bon','Bon'],['99 %','98 %'],['un petit accroc','un accroc'],['Taille M','Taille L'],['#Levis','']])assert.notEqual(facts(jean.description.replace(a,b)),f,a);
});
test('aperçu : seuls les mots changés sont marqués, et le texte affiché est le texte exact',()=>{
 assert.deepEqual(marks('Jean bleu. Bon état.','Je vends ce jean bleu. En bon état.').filter(p=>p.changed).map(p=>p.text.trim()),['Je vends ce jean','En bon']);
 const v=vary(jean,seeded(5));assert.equal(marks(jean.description,v.description).map(p=>p.text).join(''),v.description);
});
