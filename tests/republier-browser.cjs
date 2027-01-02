'use strict';
// « Republier » from the phone to the draft: packaged phone app and extension share one in-memory relay and one simulated sheet.
// Vinted is a small fake site that keeps its listings; Google and Firebase are mocked. Nothing leaves this machine.
const {test,after}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {root,serve,launch}=require('./helpers/browser.cjs'),{article,answer,dayOf,fakeSheet}=require('./helpers/suivi-fixture.cjs');
const DB='https://lucie-test-default-rtdb.europe-west1.firebasedatabase.app',KEY='k'.repeat(39),today=dayOf(new Date());
const html=name=>fs.readFileSync(path.join(__dirname,'helpers',name),'utf8'),PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
let browser;const servers=[];
after(async()=>{await browser?.close();for(const s of servers)s.close();});

test('one tap on the phone: draft saved and checked, old listing removed, nothing published',async()=>{
  const phoneHost=await serve('/lucie-studio/',path.join(root,'dist/pages')),pcHost=await serve('/',path.join(root,'dist/publication'));servers.push(phoneHost.server,pcHost.server);
  const sheet=fakeSheet([article(3,'ligne'),article(8,'ligne')]),tree={},errors=[],log=[];let losePhoto=false,next=600;
  const old=(title,photos)=>({title,description:'Jean gris, coupe droite.\n\nEnvoi rapide.',price:'12,00',photos,category:'Jeans slim',brand:"Levi's",size:'W33 | FR 42',condition:'Satisfaisant',color:'Bleu',material:'Coton, Denim',pack:'package_type_selector_1'});
  const shop=new Map([['501',old('Jean Levi’s ancien titre',3)],['502',old('Jean Levi’s à garder',2)]]);
  const fiche={schema_version:1,article_number:3,title:'Jean Levi’s 511 gris W33',description:'Jean gris, coupe droite. Bon état.\n\nEnvoi rapide et soigné !',price_eur:12,brand:"Levi's",size:'W33',condition:'Bon état',category:'Jeans',photos:['1.png','2.png'],preparation:{requires_review:false,warnings:[]}};
  const answerAll=async route=>{
    const request=route.request(),url=new URL(request.url()),method=request.method(),headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET, PUT, DELETE, POST','access-control-allow-headers':'*'};
    const json=(value,status=200)=>route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(value)}),page=body=>route.fulfill({contentType:'text/html',body});
    if([phoneHost.origin,pcHost.origin].includes(url.origin))return route.continue();
    if(method==='OPTIONS')return route.fulfill({status:204,headers});
    if(url.host==='images1.vinted.net')return route.fulfill({headers,contentType:'image/png',body:PNG});
    if(url.host==='www.vinted.fr'){
      if(url.pathname==='/fake/draft'){const saved=request.postDataJSON();if(losePhoto)saved.photos--;log.push('draft '+next);shop.set(String(next++),{...saved,draft:true});return json({});}
      if(url.pathname==='/fake/delete'){log.push('delete '+request.postData());shop.delete(request.postData());return json({});}
      if(url.pathname==='/items/new')return page(html('vinted-form.html'));
      const [,item,edit]=/^\/items\/(\d+)(\/edit)?$/.exec(url.pathname)||[],shown=shop.get(item);
      if(shown&&edit)return page(html('vinted-form.html').replace('/*DATA*/null',()=>JSON.stringify(shown)));
      if(shown)return page(html('vinted-mine.html').replace('__TITLE__',()=>shown.title).replace('__PRICE__',shown.price));
      if(url.pathname==='/member/77')return page(html('vinted-closet.html').replace('__ITEMS__',()=>JSON.stringify([...shop].map(([item,x])=>({item,title:x.title,brand:"Levi's",size:'W33',price:parseInt(x.price,10),draft:x.draft})))));
      return route.fulfill({status:404,contentType:'text/html',body:'Page introuvable'});
    }
    if(url.host==='identitytoolkit.googleapis.com')return json({idToken:'jeton',refreshToken:'suite',expiresIn:'3600',localId:'kevin'});
    if(url.host==='securetoken.googleapis.com')return json({id_token:'jeton',refresh_token:'suite',expires_in:'3600',user_id:'kevin'});
    if(url.host==='sheets.googleapis.com'){
      if(/fields=sheets/.test(url.search))return json(sheet.properties());
      if(method==='POST'){sheet.update(request.postDataJSON().requests);return json({});}
      const all=answer(sheet.lines.slice(1)).valueRanges,n=url.searchParams.getAll('ranges').length;
      if(url.pathname.includes('/essai/'))return json({valueRanges:all.slice(0,n)});
      return json({valueRanges:n===1?[{values:[['Vinted',14]]}]:[all[0],{values:[['Numéro','Finalisée']]}]});
    }
    if(url.host==='www.googleapis.com'){
      const q=url.searchParams.get('q')||'',id=url.pathname.split('/').pop();
      if(q.startsWith('name ='))return json({files:[{id:'json',parents:['dossier3']}]});
      if(q.includes("name = 'annonce.json'"))return json({files:[{id:'json',modifiedTime:'2026-12-31T12:00:00Z'}]});
      if(q.startsWith("'dossier3'"))return json({files:[{id:'json',name:'annonce.json',mimeType:'application/json',size:'900'},...[1,2].map(n=>({id:'p'+n,name:n+'.png',mimeType:'image/png',size:String(PNG.length)}))]});
      if(q)return json({files:[{id:'dossier3',name:'Article 003',mimeType:'application/vnd.google-apps.folder'}]});
      if(id==='json')return json(fiche);if(/^p\d$/.test(id))return route.fulfill({headers,contentType:'image/png',body:PNG});
      if(id==='dossier3')return json({id,mimeType:'application/vnd.google-apps.folder'});return json({user:{emailAddress:'test@example.com'}});
    }
    if(url.origin!==DB)return route.abort();
    const [,,a,b]=url.pathname.replace(/\.json$/,'').split('/');if(method==='GET')return json(tree[a]??null);
    const value=method==='DELETE'?null:request.postDataJSON();
    // The rules in place today: an order for a draft, and a result of three fields.
    if(a==='ordres'&&value)assert.deepEqual(Object.keys(value).filter(k=>!['action','number','price','createdAt'].includes(k)),[]);
    if(a==='resultats'&&value)assert.ok(value.state.length<=20&&(value.reason??'').length<=200&&Object.keys(value).every(k=>['state','reason','at'].includes(k)));
    if(b){tree[a]??={};if(value===null)delete tree[a][b];else tree[a][b]=value;}else tree[a]=value;return json(value);
  };
  browser=await launch();
  const pcContext=await browser.newContext({viewport:{width:380,height:800}}),phoneContext=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'});
  for(const c of [pcContext,phoneContext])await c.route('**/*',answerAll);
  const pc=await pcContext.newPage(),phone=await phoneContext.newPage(),tabs=new Map();for(const page of [pc,phone])page.on('pageerror',e=>errors.push(e.message));
  await pc.exposeFunction('tabOpen',async url=>{const page=await pcContext.newPage();page.on('pageerror',e=>errors.push(e.message));const id=100+tabs.size;tabs.set(id,page);await page.goto(url);return id;});
  await pc.exposeFunction('tabClose',async id=>{assert.equal(await tabs.get(id).evaluate(()=>window.published||0),0,'« Ajouter » is never touched');await tabs.get(id).close();});
  await pc.exposeFunction('tabRun',async(id,{files,source,args})=>{const page=tabs.get(id);if(files){for(const f of files)await page.addScriptTag({path:path.join(root,'dist/publication',f)});return null;}return page.evaluate(([s,a])=>(0,eval)('('+s+')')(...a),[source,args]);});
  await pc.addInitScript(()=>{
    const store=window.store={googleClient:'test.apps.googleusercontent.com',lucieVintedLinks:{501:'3',502:'8'}},later=window.setTimeout;window.setTimeout=(f,ms,...rest)=>later(f,ms/8,...rest);
    window.chrome={storage:{local:{get:async keys=>Object.fromEntries([].concat(keys).map(k=>[k,store[k]])),set:async v=>{Object.assign(store,structuredClone(v));},remove:async keys=>{for(const k of [].concat(keys))delete store[k];}}},
      identity:{getRedirectURL:()=>'https://test.chromiumapp.org/',launchWebAuthFlow:async({url})=>{const u=new URL(url);return 'https://test.chromiumapp.org/#access_token=test&expires_in=3600&token_type=Bearer&state='+u.searchParams.get('state')+'&scope='+encodeURIComponent(u.searchParams.get('scope'));}},
      tabs:{query:async()=>[],onActivated:{addListener(){}},onUpdated:{addListener(){}},onRemoved:{addListener(){}},create:async o=>({id:await tabOpen(o.url)}),remove:id=>tabClose(id)},
      scripting:{executeScript:async o=>[{result:await tabRun(o.target.tabId,{files:o.files,source:o.func?.toString(),args:o.args||[]})}]}};
  });
  await pc.goto(pcHost.origin+'/atelier.html');await pc.waitForFunction(()=>document.getElementById('messageRead').onclick);
  await pc.evaluate(()=>document.getElementById('googleConnect').click());await pc.waitForFunction(()=>/Connecté à Google/.test(document.getElementById('googleState').textContent));
  await pc.locator('[data-go="offers"]').click();await pc.locator('#offersLink').click();
  for(const [id,v] of [['relayURL',DB],['relayKey',KEY],['relayMail','test@example.com'],['relayPassword','bon']])await pc.locator('#'+id).fill(v);
  await pc.locator('#relayConnect').click();await pc.waitForFunction(()=>/offre\(s\) visibles/.test(document.getElementById('relayState').textContent));await pc.locator('[data-go="offers"]').click();

  await phone.addInitScript(()=>{
    if(!localStorage.getItem('started')){localStorage.setItem('started','1');localStorage.setItem('lucieDriveConfig',JSON.stringify({client:'123-test.apps.googleusercontent.com'}));localStorage.setItem('lucieSheet',JSON.stringify({id:'essai',name:'Suivi de test'}));localStorage.setItem('lucieDriveAccount','a@example.com');sessionStorage.setItem('lucieDriveSession',JSON.stringify({token:'test-only',expires:Date.now()+36e5,account:'a@example.com'}));}
    window.google={accounts:{oauth2:{initTokenClient:o=>({requestAccessToken:()=>o.callback({access_token:'test-only',expires_in:3600})})}}};
  });
  const shot=async(page,name)=>process.env.SHOTS&&page.screenshot({path:`${process.env.SHOTS}/${name}.png`}),open=async n=>{await phone.click('[data-view=queue]');await phone.getByRole('button',{name:new RegExp('^Article '+n+',')}).click();},panel=phone.locator('#articlePanel');
  await phone.goto(phoneHost.origin+'/lucie-studio/');await phone.evaluate(()=>window.draftReady);await phone.waitForFunction(()=>/lue? /.test(document.getElementById('homeSyncText').textContent));
  await open(3);assert.equal(await phone.getByRole('button',{name:'Republier sur Vinted'}).count(),0,'not offered before the phone is linked');
  await phone.locator('.studio-nav button',{hasText:'Offres'}).click();
  const code=await pc.evaluate(async([databaseURL,apiKey])=>(await import('./relay.mjs')).pairingCode({databaseURL,apiKey}),[DB,KEY]);
  await phone.locator('#offersCode').fill(code);await phone.locator('#offersMail').fill('test@example.com');await phone.locator('#offersPassword').fill('bon');await phone.locator('#offersForm button').click();await phone.waitForFunction(()=>/PC joignable/.test(document.getElementById('offersState').textContent));

  await open(3);await shot(phone,'repost-1-article');await phone.getByRole('button',{name:'Republier sur Vinted'}).click();assert.match(await phone.locator('#gesture').textContent(),/supprime l’ancienne annonce, avec ses vues/);
  await phone.fill('.price-field input','0,5');await phone.click('#gestureSave');assert.match(await phone.innerText('.gesture-note'),/entre 1 et 10 000/);await phone.fill('.price-field input','11');await shot(phone,'repost-2-demande');
  await phone.click('#gestureSave');await panel.getByText(/Demande envoyée|En attente|Le PC prépare/).waitFor();
  await panel.getByText('Brouillon prêt. Relis-le').waitFor({timeout:60000}).catch(async()=>{throw Error(JSON.stringify(tree.resultats)+await pc.locator('#status').textContent());});await shot(phone,'repost-3-pret');await shot(pc,'repost-4-pc');
  // Draft first, then the removal. Text and photos come from Drive, the fields from the old listing, the price from the phone.
  assert.deepEqual(log,['draft 600','delete 501']);const draft=shop.get('600');
  assert.deepEqual([draft.price,draft.photos,draft.category,draft.brand,draft.size,draft.condition,draft.color,draft.material,draft.pack],['11,00',2,'Jeans slim',"Levi's",'W33 | FR 42','Bon état','Bleu','Coton, Denim','package_type_selector_1']);assert.match(draft.title,/511 gris/);
  assert.equal(await panel.getByRole('link',{name:/Ouvrir le brouillon/}).getAttribute('href'),'https://www.vinted.fr/items/600/edit');
  await phone.click('[data-view=home]');assert.match(await phone.locator('#homeDrafts').textContent(),/Brouillon à publier : n° 3/);await shot(phone,'repost-5-accueil');
  // The owner publishes, then notes it with one tap: date of the day and new price in the sheet.
  shop.get('600').draft=false;await phone.click('#homeDrafts');await phone.getByRole('button',{name:/^C’est publié/}).click();
  for(let i=0;i<50&&sheet.cell(3,'Date publication Vinted')!==today;i++)await phone.waitForTimeout(100);assert.deepEqual([sheet.cell(3,'Date publication Vinted'),sheet.cell(3,'Prix annoncé (€)')],[today,11]);assert.equal(await phone.locator('#offersDrafts .offer').count(),0);

  // Vinted loses a photo: the old listing stays and the phone says why. No tracking folder either: the old listing is copied.
  losePhoto=true;await pc.evaluate(()=>{const real=Date.now;Date.now=()=>real()+11*6e4;});await open(8);await phone.getByRole('button',{name:'Republier sur Vinted'}).click();await phone.click('#gestureSave');
  await panel.getByText(/Ancienne annonce encore en ligne.*photos \(1 sur 2\)/).waitFor({timeout:60000}).catch(async()=>{throw Error(JSON.stringify(tree.resultats)+await pc.locator('#status').textContent());});await shot(phone,'repost-6-doute');
  assert.deepEqual(log,['draft 600','delete 501','draft 601']);assert.equal(shop.get('502').title,'Jean Levi’s à garder');assert.equal(shop.get('601').price,'12,00');
  // Seen online again, the first draft is known as published, and nothing more is asked about it.
  assert.deepEqual(await pc.evaluate(()=>[store.lucieReposts[3].state,store.lucieReposts[8].state,store.lucieVintedLinks[600],store.luciePublished?.[3]]),['publie','garde','3',undefined]);
  assert.deepEqual(errors,[]);
});
