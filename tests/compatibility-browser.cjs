const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {root, serve, launch} = require('./helpers/browser.cjs');
let browser, server;
(async () => {
  const hosted = await serve('/lucie-studio/', path.join(root, 'dist/pages')); server=hosted.server;
  browser=await launch(); const context=await browser.newContext(), page=await context.newPage();
  await context.route('**/*', route => new URL(route.request().url()).origin===hosted.origin?route.continue():route.abort());
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(hosted.origin+'/lucie-studio/');await page.evaluate(()=>window.draftReady);
  await page.evaluate(async () => {
    const bytes=await(await fetch('./icon-192.png')).arrayBuffer();
    set('article',225);set('title','Article de test');set('description','Texte de test, aucune publication.');set('price','24.50');
    await addFiles([new File([bytes],'fixture.png',{type:'image/png'})]);
    document.getElementById('reviewPhotos').checked=true;document.getElementById('reviewText').checked=true;
    clearTimeout(saveTimer);await persist();
    localStorage.setItem('lucieDriveConfig',JSON.stringify({client:'unchanged.apps.googleusercontent.com',parent:'existing-destination'}));
  });
  const exported=await page.evaluate(async()=>Promise.all(fileList().map(async f=>({name:f.name,type:f.blob.type,bytes:Array.from(new Uint8Array(await f.blob.arrayBuffer()))}))));
  const {importArticleFolder}=await import('../publication/drive-import.mjs');
  const files=exported.map(f=>new File([new Uint8Array(f.bytes)],f.name,{type:f.type}));
  const record=await importArticleFolder(files,async f=>'data:'+f.type+';base64,'+Buffer.from(await f.arrayBuffer()).toString('base64'));
  assert.equal(record.article,'225');assert.equal(record.price,'24.50');assert.equal(record.photos.length,1);
  assert.deepEqual(Buffer.from(record.photos[0].data.split(',')[1],'base64'),fs.readFileSync(path.join(root,'studio/icon-192.png')));
  const manifest=JSON.parse(await files.find(f=>f.name==='annonce.json').text());
  assert.equal(manifest.article_number,225);assert.equal(manifest.size,null);assert.equal(manifest.material,null);
  // An active worker can still be activating. It does not claim this first page;
  // wait for activation to finish before the navigation that it must control.
  // Wait inside the page: waitForFunction does not wait for an async predicate,
  // because the promise it returns is already truthy.
  await page.evaluate(async()=>{
    const {active}=await navigator.serviceWorker.ready;
    if(active.state!=='activated')await new Promise(resolve=>active.addEventListener('statechange',()=>{if(active.state==='activated')resolve();}));
  });
  // Reopen normally: an automated reload with request interception can bypass
  // the worker in older Chromium versions. The Studio suite tests reloads too.
  await page.goto('about:blank');
  await page.goto(hosted.origin+'/lucie-studio/');await page.evaluate(()=>window.draftReady);
  const identity=await page.evaluate(async()=>({scope:(await navigator.serviceWorker.getRegistration()).scope,controller:!!navigator.serviceWorker.controller,photos:photos.length,number:number(),client:document.getElementById('oauthClient').value,parent:document.getElementById('driveParent').value}));
  assert.equal(identity.scope,hosted.origin+'/lucie-studio/');assert.equal(identity.controller,true);
  assert.equal(identity.photos,1);assert.equal(identity.number,225);assert.equal(identity.client,'unchanged.apps.googleusercontent.com');assert.equal(identity.parent,'existing-destination');
  await page.goto('about:blank');await context.setOffline(true);
  await page.goto(hosted.origin+'/lucie-studio/');await page.evaluate(()=>window.draftReady);
  assert.equal(await page.evaluate(()=>!!navigator.serviceWorker.controller),true);
  assert.equal(await page.evaluate(()=>photos.length),1);assert.deepEqual(errors,[]);
  console.log('PASS built Pages at /lucie-studio/: SW scope, controlled online/offline reopening, draft/OAuth settings, real Studio export → real Publication importer with exact photo bytes');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.close();});
