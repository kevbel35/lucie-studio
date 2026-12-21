// UI/storage smoke test of the packaged extension with Chrome APIs mocked.
// Real installation is tested separately by extension-install.cjs.
const path=require('node:path'),assert=require('node:assert/strict');
const {root,serve,launch}=require('./helpers/browser.cjs');
let browser,server;
(async()=>{
  const hosted=await serve('/',path.join(root,'dist/publication'));server=hosted.server;
  browser=await launch();const page=await browser.newPage();const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>new URL(route.request().url()).origin===hosted.origin?route.continue():route.abort());
  await page.addInitScript(()=>{
    const store={googleClient:'existing.apps.googleusercontent.com',onlineFolder:'https://drive.google.com/drive/folders/existing',driveRoot:'https://drive.google.com/drive/folders/root'};
    window.chrome={
      storage:{local:{get:async keys=>Object.fromEntries((typeof keys==='string'?[keys]:keys).map(k=>[k,store[k]])),set:async values=>Object.assign(store,values),remove:async key=>delete store[key]}},
      identity:{getRedirectURL:()=> 'https://unchanged-extension.chromiumapp.org/'},
      tabs:{query:async()=>[],onActivated:{addListener(){}},onUpdated:{addListener(){}},onRemoved:{addListener(){}},create:()=>{throw Error('No external tab allowed');}},
      scripting:{executeScript:()=>{throw Error('No real Vinted interaction allowed');}}
    };
  });
  await page.goto(hosted.origin+'/atelier.html');
  await page.waitForFunction(()=>document.getElementById('googleClient').value==='existing.apps.googleusercontent.com');
  assert.equal(await page.locator('#googleRedirect').inputValue(),'https://unchanged-extension.chromiumapp.org/');
  await page.evaluate(async()=>{
    const db=await import('./db.mjs');
    await db.save({id:'preserved-record',article:'225',title:'Fixture conservée',description:'Texte exact.',price:'24.50',photos:[],details:{},status:'À préparer',updated:'2026-12-11T00:00:00Z'});
  });
  await page.reload();await page.waitForFunction(()=>document.getElementById('count').textContent==='1');
  await page.locator('#recordPicker').selectOption('preserved-record');
  await page.waitForFunction(()=>document.getElementById('title').value==='Fixture conservée');
  assert.equal(await page.locator('#description').inputValue(),'Texte exact.');
  assert.equal(await page.locator('#onlineFolder').inputValue(),'https://drive.google.com/drive/folders/existing');
  await page.evaluate(()=>{
    const header=['Numéro','Vendu','Prix de vente (€)','Date de vente','Date d’encaissement','Retour / annulation','Montant remboursé (€)','Date de remboursement'];
    window.writes=0;const respond=o=>new Response(JSON.stringify(o));
    chrome.identity.launchWebAuthFlow=async({url})=>{const u=new URL(url);return 'https://unchanged-extension.chromiumapp.org/#access_token=test&expires_in=3600&token_type=Bearer&state='+u.searchParams.get('state')+'&scope='+encodeURIComponent(u.searchParams.get('scope'))};
    window.fetch=async(url,o={})=>{if(o.method&&o.method!=='GET')writes++;return String(url).includes('sheets.googleapis.com')?respond({valueRanges:[{values:[header,[1,false],[2,true,20,46357],[3,true,20,46357,'','Retour en cours']]},{values:[['Numéro','Finalisée']]}]}):respond({files:[1,2,3].map(n=>({id:'f'+n,name:'Article 000'+n,mimeType:'application/vnd.google-apps.folder'}))})};
  });
  await page.evaluate(()=>document.getElementById('googleConnect').click());
  await page.waitForFunction(()=>!document.getElementById('stockSync').disabled);
  await page.evaluate(()=>document.getElementById('stockSync').click());
  await page.waitForFunction(()=>document.getElementById('stockSummary').textContent.startsWith('1 disponibles'));
  assert.equal(await page.locator('#stockBlockedTitle').textContent(),'Articles bloqués : 1 vendus, 1 à regarder');
  assert.deepEqual(await page.locator('#stockBlockedList li').allTextContents(),['#3 · retour non terminé : Retour en cours']);
  assert.equal(await page.evaluate(()=>writes),0);
  assert.deepEqual(errors,[]);
  console.log('PASS packaged Publication UI/modules, stored article after reload and OAuth redirect/configuration (Chrome APIs mocked)');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.close();});
