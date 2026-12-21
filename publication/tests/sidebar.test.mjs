import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const code=readFileSync(new URL('../src/background.js',import.meta.url),'utf8');
test('Firefox : le clic ouvre directement la barre latérale, sans créer d’onglet',()=>{
  let handler,opened=0;
  const browser={action:{onClicked:{addListener:fn=>handler=fn}},sidebarAction:{open:()=>{opened++;return Promise.resolve();}},tabs:{create:()=>assert.fail('Onglet inattendu')}};
  vm.runInNewContext(code,{browser,console,Promise});
  assert.equal(opened,0);handler({windowId:12});assert.equal(opened,1);
});
test('Chrome : le clic ouvre le panneau dans la bonne fenêtre, sans créer d’onglet',()=>{
  let handler,options;
  const chrome={action:{onClicked:{addListener:fn=>handler=fn}},sidePanel:{open:o=>{options=o;return Promise.resolve();}},tabs:{create:()=>assert.fail('Onglet inattendu')}};
  vm.runInNewContext(code,{chrome,console,Promise});handler({windowId:29});assert.equal(options.windowId,29);
});
test('pas d’ouverture automatique à l’installation et aucun appel distant dans le lanceur',()=>{
  assert.doesNotMatch(code,/tabs\.create|onInstalled|fetch\(/);
});
