import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {clearField,installFieldActions} from '../ui.mjs';
test('corbeille : vide le champ, déclenche input/change et remet le focus',()=>{
 const events=[];let focused=false;
 const field={value:'204',type:'text',dispatchEvent:e=>events.push([e.type,e.bubbles]),focus:()=>focused=true};
 assert.equal(clearField(field),true);assert.equal(field.value,'');assert.deepEqual(events,[['input',true],['change',true]]);assert.equal(focused,true);
});
test('corbeille : aucune action sur un champ protégé, fichier ou case',()=>{
 for(const extra of [{readOnly:true},{disabled:true},{type:'file'},{type:'checkbox'}]){
  const field={value:'conserver',...extra,dispatchEvent:()=>assert.fail(),focus:()=>assert.fail()};
  assert.equal(clearField(field),false);assert.equal(field.value,'conserver');
 }
});
test('ajout des boutons : bouton non submit, nom accessible et absence de doublons',()=>{
 const field={tagName:'INPUT',value:'69',placeholder:'N°',getAttribute:()=>null,closest:()=>null,before:()=>{},dispatchEvent:()=>{},focus:()=>{}};
 const created=[];
 const doc={querySelectorAll:()=>[field],createElement:tag=>{const e={tag,attrs:{},children:[],append(x){this.children.push(x)},setAttribute(k,v){this.attrs[k]=v}};created.push(e);return e;}};
 installFieldActions(doc);
 const button=created[1];assert.equal(button.type,'button');assert.match(button.attrs['aria-label'],/Vider/);
 let stopped=0;button.onclick({preventDefault:()=>stopped++,stopPropagation:()=>stopped++});assert.equal(field.value,'');assert.equal(stopped,2);
 field.closest=()=>({});installFieldActions(doc);assert.equal(created.length,2);
});
test('tous les identifiants utilisés par atelier restent présents et uniques',()=>{
 const html=readFileSync(new URL('../atelier.html',import.meta.url),'utf8'),code=readFileSync(new URL('../atelier.mjs',import.meta.url),'utf8');
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
 for(const m of code.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),m[1]);
 assert.match(html,/src="ui.mjs"/);assert.match(html,/id="copyRedirect"/);
});
