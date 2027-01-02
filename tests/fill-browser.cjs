// From an article number to a filled Vinted form: Google, Drive, the sheet and Vinted are all mocked.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {root,serve,launch}=require('./helpers/browser.cjs');
let browser,server;
(async()=>{
  const hosted=await serve('/',path.join(root,'dist/publication'));server=hosted.server;browser=await launch();
  const context=await browser.newContext({viewport:{width:360,height:760}}),errors=[];
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===hosted.origin)return route.continue();
    if(url.host==='www.vinted.fr')return route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(__dirname,'helpers/vinted-form.html'),'utf8')});
    // A photo that reached Vinted comes back from its servers.
    if(url.host==='images1.vinted.net')return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64')});
    return route.abort();
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  let vinted=null;
  await page.exposeFunction('vintedOpen',async url=>{vinted=await context.newPage();vinted.on('pageerror',e=>errors.push(e.message));await vinted.goto(url);});
  await page.exposeFunction('vintedRun',async({files,source,args})=>{if(files){for(const f of files)await vinted.addScriptTag({path:path.join(root,'dist/publication',f)});return null;}return vinted.evaluate(([s,a])=>(0,eval)('('+s+')')(...a),[source,args||[]]);});
  await page.addInitScript(()=>{
    const store=JSON.parse(sessionStorage.getItem('store')||'{"googleClient":"test.apps.googleusercontent.com"}'),keep=()=>sessionStorage.setItem('store',JSON.stringify(store));
    window.store=store;window.writes=[];window.sold=new Set([71]);window.opened=[];window.drive=0;
    let tab=null;
    window.chrome={
      runtime:{getManifest:()=>({version:'9.9.9'})},
      storage:{local:{get:async keys=>Object.fromEntries([].concat(keys).map(k=>[k,store[k]])),set:async v=>{Object.assign(store,v);keep();},remove:async keys=>{for(const k of [].concat(keys))delete store[k];keep();}}},
      identity:{getRedirectURL:()=>'https://test.chromiumapp.org/',launchWebAuthFlow:async({url})=>{const u=new URL(url);return 'https://test.chromiumapp.org/#access_token=test&expires_in=3600&token_type=Bearer&state='+u.searchParams.get('state')+'&scope='+encodeURIComponent(u.searchParams.get('scope'));}},
      tabs:{query:async()=>tab?[tab]:[],get:async()=>tab,onActivated:{addListener(){}},onUpdated:{addListener(){}},onRemoved:{addListener(){}},create:async o=>{opened.push(o.url);await vintedOpen(o.url);return tab={id:5,url:o.url,active:true};}},
      scripting:{executeScript:async o=>[{result:await vintedRun({files:o.files,source:o.func?.toString(),args:o.args})}]}
    };
    const real=window.fetch,H=['Numéro','Marque','Article / lot','Coût d’achat (€)','Brouillon prêt','Prix annoncé (€)','Date de mise en ligne','En ligne sur Vinted','En ligne sur eBay','Vendu','Date de vente','Prix de vente (€)','Date d’encaissement','Retour / annulation','Montant remboursé (€)','Date de remboursement','Contrôle','Date publication Vinted'];
    const line=(n,brand,name)=>[n,brand,name,15,true,40,'',false,false,sold.has(n),sold.has(n)?46300:'',sold.has(n)?40:'','','','','','',''];
    const canvas=document.createElement('canvas');canvas.width=canvas.height=40;const photo=c=>{const g=canvas.getContext('2d');g.fillStyle=c;g.fillRect(0,0,40,40);return fetch(canvas.toDataURL('image/jpeg')).then(r=>r.blob());};
    const folders=[69,70,71,72].map(n=>({id:'dossier'+n,name:`Article 0${n} — test`,mimeType:'application/vnd.google-apps.folder'}));
    const manifest=n=>({schema_version:1,article_number:n,title:'Parka Schott bleue '+n,description:'Parka chaude.\n\n#RefPerso'+n,price_eur:40,brand:'Schott',size:'L',condition:'Très bon état',category:'Manteaux',category_path:['Hommes','Vêtements','Manteaux'],color:n===70?'Bleu pétrole':'Bleu',material:n===69?'':'Cuir',photos:['1.jpg','2.jpg'],preparation:{requires_review:false,warnings:[]}});
    window.fetch=async(url,o={})=>{
      url=String(url);if(!url.includes('googleapis.com'))return real(url,o);if(o.method&&o.method!=='GET')writes.push(url);
      const json=v=>new Response(JSON.stringify(v)),u=new URL(url);
      if(url.includes('sheets'))return json({valueRanges:u.searchParams.getAll('ranges').length===1?[{values:[['Vinted',14]]}]:[{values:[H,line(69,'Schott','parka bleue'),line(70,'Schott','parka pétrole'),line(71,'Lee','chemise'),line(72,'Levis','jean')]},{values:[['Numéro','Finalisée']]}]});
      drive++;const q=u.searchParams.get('q')||'';
      if(q.startsWith("name = 'annonce.json'"))return json({files:[{id:'a',parents:['dossier69']},{id:'b',parents:['dossier70']}]});
      const inside=/^'(dossier\d+)' in parents/.exec(q);
      if(inside)return json({files:[{id:'json'+inside[1].slice(7),name:'annonce.json',mimeType:'application/json',size:'900'},{id:'p1',name:'1.jpg',mimeType:'image/jpeg',size:'700'},{id:'p2',name:'2.jpg',mimeType:'image/jpeg',size:'700'}]});
      if(q)return json({files:folders});
      const id=u.pathname.split('/').pop();
      if(id.startsWith('json'))return json(manifest(Number(id.slice(4))));
      if(id==='p1'||id==='p2')return new Response(await photo(id==='p1'?'#2c5a8a':'#8a5a2c'),{headers:{'content-type':'image/jpeg'}});
      if(id.startsWith('dossier'))return json({id,mimeType:'application/vnd.google-apps.folder'});
      return json({user:{emailAddress:'test@example.com'}});
    };
  });
  const status=re=>page.waitForFunction(s=>new RegExp(s).test(document.getElementById('status').textContent),re.source),free=()=>page.waitForFunction(()=>!document.getElementById('fill').disabled);
  const find=async n=>{await page.locator('[data-go="articles"]').click();await page.locator('#search').fill(String(n));await page.locator('#findGo').click();};
  const shot=name=>process.env.SHOTS?page.screenshot({path:`${process.env.SHOTS}/${name}.png`}):null;
  await page.goto(hosted.origin+'/atelier.html');await page.waitForFunction(()=>document.getElementById('version').textContent==='9.9.9');
  await shot('fill-0-vide');
  // Without Google, the error carries the button that repairs it.
  await find(69);await status(/Connecte Google/);await free();await page.locator('#statusFix').click();await page.waitForFunction(()=>document.getElementById('googleChip').textContent==='Google connecté');await free();
  assert.equal(await page.evaluate(()=>JSON.stringify(Object.fromEntries(Object.entries(store.lucieFollow).map(([n,f])=>[n,f.state])))),'{"69":"pret","70":"pret","71":"vendu"}');
  await shot('fill-1-afaire');
  // One search box: number, brand or title, in Lucie and in the sheet.
  await page.locator('[data-go="articles"]').click();await page.locator('#search').fill('petrole');assert.deepEqual(await page.locator('#list .numtag').allTextContents(),['Article 70']);
  await page.locator('#search').fill('SCHOTT');assert.equal(await page.locator('#list .card').count(),2);await shot('fill-2-recherche');
  // A sold article is never fetched.
  await find(71);await status(/Article 71 : vendu/);await free();assert.equal(await page.locator('#fiche').isHidden(),true);
  // Number → record: photo, title, price and what is missing.
  await find(70);await page.waitForFunction(()=>document.getElementById('ficheTitle').textContent==='Parka Schott bleue 70');await free();
  assert.match(await page.locator('#fichePrice').textContent(),/^40\s€$/);assert.match(await page.locator('#checks').textContent(),/Pas encore vendu.*Catégorie, marque, taille, état, couleur et matière.*Il manque : colis/);
  await shot('fill-3-fiche');
  await page.locator('#fill').click();
  // Navigation stays free while Lucie works.
  await page.locator('[data-go="today"]').click();assert.equal(await page.locator('#todayPanel').isVisible(),true);assert.equal(await page.locator('#messageStop').isDisabled(),false);await page.locator('[data-go="articles"]').click();
  await page.locator('#transfer').waitFor({timeout:30000});await page.bringToFront();await free();
  // « Bleu pétrole » does not exist: material, after it, is filled all the same.
  assert.match(await page.locator('#transferTitle').textContent(),/2 choses à faire/);assert.match(await page.locator('#transferTodo').textContent(),/Choisir la couleur« Bleu pétrole » introuvable.*Choisir le format du colis/);
  // Ce qui est déjà rempli est replié ; le message ne couvre pas les boutons du bas.
  assert.equal(await page.locator('#transferDone').isVisible(),false);assert.match(await page.locator('#transferFilledTitle').textContent(),/^Déjà rempli \(9\)$/);assert.match(await page.locator('#transferItem').textContent(),/70.*Parka Schott bleue 70/);
  assert.ok(await page.evaluate(()=>document.getElementById('statusBar').getBoundingClientRect().bottom<=document.getElementById('mark').getBoundingClientRect().top));
  const form=await vinted.evaluate(()=>({title:title.value,price:price.value,photos:document.querySelectorAll('#previews img').length,values:['category','brand','size','condition','color','material'].map(id=>document.getElementById(id).value),open:document.querySelectorAll('[data-testid$="-content"]').length,cookieClicks,published}));
  assert.deepEqual(form,{title:'Parka Schott bleue 70',price:'40,00',photos:2,values:['Manteaux','Schott','L','Très bon état','','Cuir'],open:0,cookieClicks:0,published:0});
  await shot('fill-4-rempli');
  page.once('dialog',d=>d.accept());await page.locator('#mark').click();await status(/Marquée publiée/);await free();
  // Sold between two refreshes: the check just before filling stops everything.
  await find(72);await status(/Le dossier|annonce|récupérée/);await free();
  await page.locator('#ficheBack').click();await find(69);await page.waitForFunction(()=>document.getElementById('ficheTitle').textContent==='Parka Schott bleue 69');await free();
  await page.evaluate(()=>sold.add(69));await page.locator('#fill').click();await status(/Remplissage bloqué, article 69 : vendu/);await free();assert.equal(await page.evaluate(()=>opened.length),1);
  // Summaries: no photo is read again at opening, and a lost summary base repairs itself.
  await page.reload();await page.waitForFunction(()=>document.getElementById('count').textContent==='3');
  const read=await page.evaluate(async()=>{const db=await import('./db.mjs'),s=await db.summaries();return s.map(x=>[x.article,x.photoCount,x.thumb.startsWith('data:image/jpeg'),'photos' in x]);});
  assert.deepEqual(read.sort(),[['69',2,true,false],['70',2,true,false],['72',2,true,false]]);
  assert.deepEqual(await page.evaluate(()=>writes),[]);assert.deepEqual(errors,[]);
  console.log('PASS from article number to filled form: single search, sold check, missing choice skipped, nothing published (Google and Vinted mocked)');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.close();});
