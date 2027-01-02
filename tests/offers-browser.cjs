// Offers from end to end: packaged extension and packaged phone app share one in-memory relay.
// Chrome APIs, Google, Vinted and Firebase are mocked; nothing leaves this machine.
// A buyer's number or a message. The random ids of the offers and the clock may hold the same digits, as part of a longer number.
const BUYERS=/(?<![0-9a-f])(4242|4343|4545)(?![0-9a-f])|Bonjour/;
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {root,serve,launch}=require('./helpers/browser.cjs');
const DB='https://lucie-test-default-rtdb.europe-west1.firebasedatabase.app',KEY='k'.repeat(39);
let browser;const servers=[];
(async()=>{
  const phoneHost=await serve('/lucie-studio/',path.join(root,'dist/pages')),pcHost=await serve('/',path.join(root,'dist/publication'));servers.push(phoneHost.server,pcHost.server);
  const tree={},requests=[],errors=[];let offline=false,refuseFollow=true,oldRules=true,rules11=true,hold=false;const prices={502:'30,00'};
  // Titres différents du suivi : Lucie doute, le propriétaire choisit. Assez d’annonces pour obliger à dérouler la page.
  let closet=[{item:'501',title:'Belle pièce d’hiver',brand:'Autre',size:'L',price:40},{item:'502',title:'Denim brut',brand:'Autre',size:'L',price:30},...Array.from({length:23},(_,i)=>({item:String(700+i),title:'Bibelot '+'abcdefghijklmnopqrstuvw'[i],brand:'Autre',size:'Taille unique',price:3}))];
  const relay=async route=>{
    const request=route.request(),url=new URL(request.url()),method=request.method(),headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET, PUT, DELETE, POST','access-control-allow-headers':'*'};
    const reply=(status,value)=>route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(value)});
    if([phoneHost.origin,pcHost.origin].includes(url.origin))return route.continue();
    if(method==='OPTIONS')return route.fulfill({status:204,headers});
    if(offline)return route.abort();
    const listing=url.host==='www.vinted.fr'&&url.pathname.match(/^\/items\/(\d+)$/);
    if(listing)return route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(__dirname,'helpers/vinted-listing.html'),'utf8').replace('__PRICE__',prices[listing[1]]||'40,00')});
    if(url.host==='www.vinted.fr'&&/^\/member\/77$/.test(url.pathname))return route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(__dirname,'helpers/vinted-closet.html'),'utf8').replace('__ITEMS__',JSON.stringify(closet))});
    if(url.host==='www.vinted.fr')return route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(__dirname,'helpers/vinted-conversation.html'),'utf8')});
    if(url.host==='identitytoolkit.googleapis.com'){const d=request.postDataJSON();return d.password==='bon'?reply(200,{idToken:'jeton',refreshToken:'suite',expiresIn:'3600',localId:'kevin'}):reply(400,{});}
    if(url.host==='securetoken.googleapis.com')return reply(200,{id_token:'jeton',refresh_token:'suite',expires_in:'3600',user_id:'kevin'});
    if(url.origin!==DB)return route.abort();
    if(url.searchParams.get('auth')!=='jeton')return reply(401,{});
    const [,top,a,b]=url.pathname.replace(/\.json$/,'').split('/');assert.equal(top,'lucie');requests.push(method+' '+a);
    // Only the PC reads the orders. Held back, the phone stays in its waiting state long enough to be checked.
    if(method==='GET')return reply(200,a==='ordres'&&hold?null:tree[a]??null);
    const value=method==='DELETE'?null:request.postDataJSON();
    if(a==='suivi'&&refuseFollow)return reply(401,{});
    if(rules11&&(value?.action==='relier'||a==='lecture'&&/"ref"/.test(JSON.stringify(value))))return reply(401,{});
    if(oldRules&&(a==='lecture'||value?.action==='lire'||a==='offres'&&/"(who|title|favAt)"/.test(JSON.stringify(value))))return reply(401,{});
    if(b){tree[a]??={};if(value===null)delete tree[a][b];else tree[a][b]=value;}else tree[a]=value;
    return reply(200,value);
  };
  browser=await launch();
  // Offers only leave between 8:00 and 22:00: give the PC a time zone where it is around noon.
  const shift=new Date().getUTCHours()-12,pcContext=await browser.newContext({timezoneId:shift?`Etc/GMT${shift>0?'+':''}${shift}`:'UTC'}),phoneContext=await browser.newContext({timezoneId:shift?`Etc/GMT${shift>0?'+':''}${shift}`:'UTC',viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
  for(const context of [pcContext,phoneContext])await context.route('**/*',relay);
  const pc=await pcContext.newPage(),phone=await phoneContext.newPage();for(const page of [pc,phone])page.on('pageerror',e=>errors.push(e.message));

  // A real page stands in for the Vinted conversation; the extension's own scripts run in it.
  let vinted=null;const vintedErrors=[];
  await pc.exposeFunction('vintedOpen',async url=>{vinted=await pcContext.newPage();vinted.on('pageerror',e=>vintedErrors.push(e.message));await vinted.goto(url);});
  await pc.exposeFunction('vintedRun',async({files,source,args})=>{if(files){for(const f of files)await vinted.addScriptTag({path:path.join(root,'dist/publication',f)});return null;}return vinted.evaluate(([s,a])=>(0,eval)('('+s+')')(...a),[source,args||[]]);});
  let listingPage=null;
  await pc.exposeFunction('listingOpen',async url=>{listingPage=await pcContext.newPage();await listingPage.goto(url);});
  await pc.exposeFunction('listingClose',async()=>{await listingPage.close();listingPage=null;});
  await pc.exposeFunction('listingRun',async({files,source,args})=>{if(files){for(const f of files)await listingPage.addScriptTag({path:path.join(root,'dist/publication',f)});return null;}return listingPage.evaluate(([s,a])=>(0,eval)('('+s+')')(...a),[source,args||[]]);});
  await pc.addInitScript(()=>{
    const store=JSON.parse(sessionStorage.getItem('store')||'{}'),keep=()=>sessionStorage.setItem('store',JSON.stringify(store));
    // The panel talks to the relay every 20 s: every 2 s here, the test waits for it many times.
    const later=window.setTimeout;window.setTimeout=(f,ms,...rest)=>later(f,ms===2e4?2e3:ms,...rest);
    store.lucieVintedLinks??=Object.fromEntries(Array.from({length:23},(_,i)=>[String(700+i),'999']));window.store=store;window.favs=[];window.opened=[];window.listings=[];window.closings=0;
    const stamp=ms=>{const d=new Date(ms),p=n=>String(n).padStart(2,'0');return `${p(d.getDate())}/${p(d.getMonth()+1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;};
    const fav=(buyer,item,title)=>({href:`/inbox/want_it?receiver_id=${buyer}&item_id=${item}`,text:`${buyer==='4242'?'camille':'lou_'+buyer.slice(2)} a ajouté ton article ${title} à ses favoris.`,time:stamp(Date.now()-2*36e5)});
    window.chrome={
      storage:{local:{get:async keys=>Object.fromEntries((typeof keys==='string'?[keys]:keys).map(k=>[k,store[k]])),set:async values=>{Object.assign(store,values);keep();},remove:async keys=>{for(const k of [].concat(keys))delete store[k];keep();}}},
      identity:{getRedirectURL:()=>'https://test.chromiumapp.org/',launchWebAuthFlow:async({url})=>{const u=new URL(url);return 'https://test.chromiumapp.org/#access_token=test&expires_in=3600&token_type=Bearer&state='+u.searchParams.get('state')+'&scope='+encodeURIComponent(u.searchParams.get('scope'));}},
      tabs:{query:async()=>[],onActivated:{addListener(){}},onUpdated:{addListener(){}},onRemoved:{addListener(){}},create:async o=>{if(/\/items\//.test(o.url)){listings.push(o.url.split('/').at(-1));await listingOpen(o.url);return {id:11};}if(/\/member\/\d+$/.test(o.url)){window.closets=(window.closets||0)+1;await listingOpen(o.url);return {id:11};}opened.push(o.url);if(o.url.includes('want_it')){await vintedOpen(o.url);return {id:10};}return {id:9};},remove:async id=>{if(id===11)return listingClose();closings++;}},
      scripting:{executeScript:async o=>o.target.tabId===11?[{result:await listingRun({files:o.files,source:o.func?.toString(),args:o.args})}]:o.target.tabId===10?[{result:await vintedRun({files:o.files,source:o.func?.toString(),args:o.args})}]:o.files?[{}]:[{result:{ok:true,data:[fav('4242','501','Parka Schott bleue'),fav('4343','502','Jean Levis brut'),...favs.map(f=>fav(...f))]}}]}
    };
    const real=window.fetch,H=['Numéro','Marque','Article / lot','Coût d’achat (€)','Brouillon prêt','Prix annoncé (€)','Date de mise en ligne','En ligne sur Vinted','En ligne sur eBay','Vendu','Date de vente','Prix de vente (€)','Date d’encaissement','Retour / annulation','Montant remboursé (€)','Date de remboursement','Contrôle','Date publication Vinted'];
    const line=(n,brand,name)=>[n,brand,name,15,true,40,46300,true,false,false,'','','','','','','',46300];
    window.fetch=async(url,o)=>{
      if(!String(url).includes('googleapis.com')||/identitytoolkit|securetoken/.test(url))return real(url,o);
      const q=new URL(url).searchParams.get('q');if(q)return new Response(JSON.stringify({files:q.startsWith('name =')?[{id:'a',parents:['d72']}]:[{id:'d72',name:'Article 72'},{id:'d73',name:'Article 73'}]}));
      return new Response(JSON.stringify(String(url).includes('sheets')?{valueRanges:new URL(url).searchParams.getAll('ranges').length===1?[{values:[['Vinted',14]]}]:[{values:[H,line(69,'Schott','parka bleue'),line(70,'Levis','jean brut'),line(71,'Lee','chemise'),line(74,'Zara','pull rouge')]},{values:[['Numéro','Finalisée']]}]}:{user:{emailAddress:'test@example.com'}}));
    };
  });
  const status=re=>pc.waitForFunction(s=>new RegExp(s).test(document.getElementById('status').textContent),re.source),free=()=>pc.waitForFunction(()=>!document.getElementById('messageRead').disabled);
  await pc.goto(pcHost.origin+'/atelier.html');await pc.waitForFunction(()=>document.getElementById('messageRead').onclick);await pc.locator('[data-go="offers"]').click();
  await pc.locator('#messageRead').click();await status(/Session Google absente/);assert.deepEqual(await pc.evaluate(()=>opened),[]);
  await pc.evaluate(()=>{document.getElementById('googleClient').value='test.apps.googleusercontent.com';document.getElementById('googleConnect').click();});await pc.waitForFunction(()=>/Connecté à Google/.test(document.getElementById('googleState').textContent));await free();
  await pc.locator('#messageRead').click();await status(/2 favori\(s\) lu/);await free();
  assert.deepEqual(await pc.evaluate(()=>[opened,closings]),[['https://www.vinted.fr/member/notifications'],1]);assert.equal(await pc.locator('#messageLinks li').count(),2);assert.equal(await pc.locator('#messageList li').count(),0);
  for(const [title,number] of [['Parka Schott bleue','69'],['Jean Levis brut','70']]){
    const row=pc.locator('#messageLinks li',{hasText:title});assert.match(await row.locator('option').nth(1).textContent(),new RegExp('^N° '+number));
    await row.locator('select').selectOption(number);await row.locator('button').click();await status(new RegExp('reliée à l’article n° '+number));await free();
  }
  assert.equal(await pc.locator('#messageList li').count(),2);assert.match(await pc.locator('#messageList').textContent(),/36\s€40\s€Il te reste 21\s€/);
  // Le prix vient de l’annonce Vinted, lue une fois ; le tableau dit 40 € pour les deux articles.
  assert.deepEqual(await pc.evaluate(()=>listings),['501','501','502']);assert.match(await pc.locator('#messageList li',{hasText:'Levis'}).textContent(),/27\s€30\s€Il te reste 12\s€.*Prix Vinted : 30\s€\. Ton tableau indique 40\s€/);
  prices['502']='35,00';await pc.locator('#messageRead').click();await status(/1 offre\(s\) recalculée/);await free();assert.match(await pc.locator('#messageList li',{hasText:'Levis'}).textContent(),/32\s€35\s€/);
  assert.equal(await pc.evaluate(()=>closings),2);await pc.evaluate(()=>{opened.splice(1);closings=1;});
  // Liaison du PC : mauvais mot de passe, puis le bon ; il n’est jamais gardé.
  await pc.locator('#offersLink').click();
  const join=async password=>{await pc.locator('#relayURL').fill(DB+'/');await pc.locator('#relayKey').fill(KEY);await pc.locator('#relayMail').fill('test@example.com');await pc.locator('#relayPassword').fill(password);await pc.locator('#relayConnect').click();};
  await join('faux');await status(/mot de passe refusé/);await free();await join('bon');await pc.waitForFunction(()=>/2 offre\(s\) visibles/.test(document.getElementById('relayState').textContent));
  // Rules not republished yet: the follow-up is refused, said in plain words, and the offers go on.
  await pc.waitForFunction(()=>/republie les règles Firebase/.test(document.getElementById('followState').textContent));assert.match(await pc.locator('#relayState').textContent(),/iPhone relié/);refuseFollow=false;
  assert.equal(Object.keys(tree.offres).length,2);assert.doesNotMatch(JSON.stringify(tree),/camille/);assert.match(await pc.locator('#relayState').textContent(),/sans le pseudo, republie/);
  assert.match(await pc.locator('#messageList').textContent(),/camille · favori du /);
  assert.doesNotMatch(await pc.evaluate(()=>JSON.stringify(store)),/"bon"|faux/);assert.doesNotMatch(JSON.stringify(tree),BUYERS);
  if(process.env.SHOTS){await pc.locator('[data-go="offers"]').click();await pc.setViewportSize({width:360,height:760});await pc.screenshot({path:process.env.SHOTS+'/offers-pc.png'});assert.ok(await pc.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow');await pc.locator('#offersLink').click();}

  await pc.locator('#relayDisconnect').click();await pc.waitForFunction(()=>document.getElementById('relayForm').hidden===false);await free();oldRules=false;await join('bon');
  await pc.waitForFunction(()=>/à jour sur l’iPhone/.test(document.getElementById('followState').textContent));
  assert.deepEqual(Object.fromEntries(Object.entries(tree.suivi).map(([n,f])=>[n,Object.keys(f).sort().join()+':'+f.state])),{69:'at,state:ligne',70:'at,state:ligne',71:'at,state:ligne',74:'at,state:ligne',72:'at,state:pret'});
  await pc.locator('[data-go="offers"]').click();
  await phone.goto(phoneHost.origin+'/lucie-studio/');await phone.evaluate(()=>window.draftReady);
  assert.equal(requests.filter(r=>r==='GET offres').length,0);await phone.locator('.studio-nav button',{hasText:'Offres'}).click();
  assert.equal(await phone.locator('#queuePanel').isHidden(),true);
  if(process.env.SHOTS)await phone.screenshot({path:process.env.SHOTS+'/offers-phone-link.png'});
  const code=await pc.evaluate(async([databaseURL,apiKey])=>(await import('./relay.mjs')).pairingCode({databaseURL,apiKey}),[DB,KEY]);
  const pair=async(text,password)=>{await phone.locator('#offersCode').fill(text);await phone.locator('#offersMail').fill('test@example.com');await phone.locator('#offersPassword').fill(password);await phone.locator('#offersForm button').click();};
  const menu=async id=>{await phone.locator('#offersMore').click();await phone.locator('#'+id).click();};
  const says=re=>phone.waitForFunction(s=>new RegExp(s).test(document.getElementById('offersState').textContent),re.source);
  await pair('LUCIE1.abc','bon');await says(/Code de liaison incorrect/);await pair(code,'bon');await says(/PC joignable/);
  assert.equal(await phone.locator('.offer').count(),2);assert.doesNotMatch(await phone.evaluate(()=>JSON.stringify(localStorage)),/"bon"/);
  // Lecture demandée depuis l’iPhone : le PC ouvre Vinted, répond, et l’iPhone voit qui a mis l’article en favori.
  const readSays=re=>phone.waitForFunction(s=>new RegExp(s).test(document.getElementById('offersReadState').textContent),re.source,{timeout:40000}),ask=()=>phone.locator('#offersRead').click();
  await pc.evaluate(()=>{favs.push(['4545','504','Pull Zara rouge']);});hold=true;await ask();await readSays(/Lecture demandée/);assert.equal(await phone.locator('#offersRead').isDisabled(),true);hold=false;
  await readSays(/moins de 2 minutes/);await pc.evaluate(()=>{const real=Date.now;Date.now=()=>real()+121e3;});
  await ask();await readSays(/2 à valider, 1 à relier/);assert.equal(tree.lecture.state,'ok');assert.equal(await phone.locator('#offersRead').isDisabled(),false);
  await phone.locator('.offer',{hasText:'camille · favori du'}).getByText('Annonce : Parka Schott bleue').waitFor();
  await phone.locator('#offersOthers summary').click();assert.match(await phone.locator('#offersOthers').textContent(),/1 favori sans offrePull Zara rougelou_45 · À relier/);
  // Règles republiées : l’annonce se relie depuis l’iPhone, le PC garde le lien et prépare l’offre.
  rules11=false;assert.equal(await phone.locator('#offersLinks').isHidden(),true);await pc.evaluate(()=>{const real=Date.now;Date.now=()=>real()+121e3;});await ask();
  const link=phone.locator('#offersLinks .offer',{hasText:'Pull Zara rouge'});await link.waitFor({timeout:40000});assert.deepEqual(await link.locator('option').allTextContents(),['Choisis l’article…','74 · Zara — pull rouge','69 · Schott — parka bleue','70 · Levis — jean brut','71 · Lee — chemise']);
  if(process.env.SHOTS)await phone.screenshot({path:process.env.SHOTS+'/offers-phone-links.png',fullPage:true});
  assert.equal(await link.getByRole('button').isDisabled(),true);await link.locator('select').selectOption('74');await phone.evaluate(()=>document.getElementById('offersRefresh').click());await phone.waitForTimeout(500);assert.equal(await link.locator('select').inputValue(),'74','a refresh keeps the choice');
  await link.getByRole('button').click();await phone.locator('.offer',{hasText:'lou_45 · favori du'}).waitFor({timeout:40000});await phone.locator('#offersLinks').waitFor({state:'hidden'});
  assert.equal(await pc.evaluate(()=>store.lucieVintedLinks['504']),'74');assert.equal(await pc.locator('#messageLinks li').count(),0);
  assert.doesNotMatch(JSON.stringify(tree),BUYERS);assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await pc.evaluate(()=>{favs.pop();opened.splice(1);closings=1;});
  if(process.env.SHOTS)await phone.screenshot({path:process.env.SHOTS+'/offers-phone-read.png',fullPage:true});
  const accept=d=>d.accept();
  // Type de message et jour de dépôt : jamais le texte dans le relais.
  await phone.locator('#offersMessage summary').click();await phone.locator('#offersType').selectOption('rapide');await phone.locator('#offersPreview').getByText('Je dépose des colis').waitFor();
  const offer=n=>phone.locator('.offer',{hasText:'Article '+n});
  await phone.locator('#offersDay').selectOption({index:2});await phone.locator('#offersPreview').getByText('colis demain').waitFor();
  if(process.env.SHOTS)await phone.screenshot({path:process.env.SHOTS+'/offers-phone.png'});
  hold=true;phone.once('dialog',d=>d.dismiss());await offer(69).getByRole('button',{name:/^Envoyer/}).click();assert.deepEqual(tree.ordres??{},{});phone.once('dialog',d=>{assert.match(d.message(),/36\s€ à camille sur Vinted/);d.accept();});await offer(69).getByRole('button',{name:/^Envoyer/}).click();assert.equal(await phone.evaluate(()=>JSON.parse(localStorage.getItem('lucieSuivi'))[72].state),'pret');await offer(69).getByText('En attente du PC').waitFor();
  await offer(70).getByRole('button',{name:/^Ignorer/}).click();await offer(70).getByText('En attente du PC').waitFor();
  assert.deepEqual(Object.values(tree.ordres).map(o=>o.action).sort(),['ignorer','partir']);assert.equal(Object.values(tree.ordres).find(o=>o.action==='partir').message,'rapide');
  // La demande survit à une fermeture de l’appli avant la réponse du PC.
  await phone.reload();await phone.evaluate(()=>window.draftReady);await phone.locator('.studio-nav button',{hasText:'Offres'}).click();await offer(69).getByText('En attente du PC').waitFor();hold=false;
  // Un seul geste sur l’iPhone : le PC valide et envoie, sans clic ici et sans l’envoi automatique.
  assert.equal(await pc.locator('#messageAuto').isChecked(),false);
  await status(/Offre envoyée sur Vinted : article n° 69/);await pc.bringToFront();
  assert.deepEqual(await vinted.evaluate(()=>sentOffers),[36]);assert.deepEqual(vintedErrors,[]);const texts=await vinted.evaluate(()=>sentTexts);assert.equal(texts.length,1);assert.match(texts[0],/^Bon(jour|soir) 😊 Merci pour votre favori ! Je dépose des colis demain, /);assert.doesNotMatch(texts[0],/Parka|camille/);assert.doesNotMatch(JSON.stringify(tree),/Merci/);assert.match(await pc.evaluate(()=>opened[1]),/want_it\?receiver_id=4242&item_id=501$/);
  await pc.locator('#messageList li').filter({hasText:'Envoyée'}).waitFor();await menu('offersRefresh');await offer(69).getByText('Envoyée sur Vinted.').waitFor();await offer(70).getByText('Ignorée.').waitFor();assert.deepEqual(tree.ordres,{});
  // Validée sur le PC, elle n’est pas envoyée ; l’iPhone peut la faire partir. Une panne avant le clic est expliquée.
  await free();await pc.getByRole('button',{name:'Valider : article 74'}).click();await status(/Rien n’est parti/);await offer(74).getByText('Validée. Pas encore envoyée').waitFor({timeout:40000});assert.equal(await pc.evaluate(()=>opened.length),2);
  // L’offre a attendu un jour : l’annonce est relue avant l’envoi. Prix changé, elle repasse par le propriétaire ; illisible, rien ne part.
  const age=()=>pc.evaluate(()=>new Promise((ok,no)=>{const r=indexedDB.open('lucie-messagerie');r.onsuccess=()=>{const t=r.result.transaction('envois','readwrite').objectStore('envois'),q=t.getAll();q.onsuccess=()=>{for(const e of q.result)if(e.number==='74')t.put({...e,createdAt:e.createdAt-864e5});};t.transaction.oncomplete=()=>{r.result.close();ok();};t.transaction.onerror=no;};}));
  const before=await pc.evaluate(()=>opened.length),leave=async()=>{await free();phone.once('dialog',accept);await offer(74).getByRole('button',{name:/^Envoyer/}).click();};
  // Une offre vient de partir : la suivante attend 5 minutes, avec son heure, et s’annule depuis l’iPhone.
  const later=()=>pc.evaluate(()=>{const real=Date.now;Date.now=()=>real()+5*6e4;});
  await age();prices['504']='50,00';await leave();await offer(74).getByText(/^Programmée vers \d+ h \d\d\.$/).waitFor({timeout:40000});await offer(74).getByRole('button',{name:/^Annuler/}).waitFor();assert.equal(await offer(74).getByRole('button',{name:/^Envoyer/}).count(),0);
  await pc.locator('#messageList li').filter({hasText:'Programmée vers'}).waitFor();assert.equal(await pc.evaluate(()=>Object.keys(store.lucieToSend).length),1);assert.equal(await pc.getByRole('button',{name:/^Envoyer sur Vinted/}).count(),0);assert.equal(await pc.evaluate(()=>opened.length),before);
  if(process.env.SHOTS){await phone.screenshot({path:process.env.SHOTS+'/offers-phone-queue.png',fullPage:true});await pc.screenshot({path:process.env.SHOTS+'/offers-pc-queue.png',fullPage:true});}
  await later();await offer(74).getByText('Prix changé sur Vinted (50').waitFor({timeout:40000});assert.match(await offer(74).textContent(),/45\s€/);
  if(process.env.SHOTS)await phone.screenshot({path:process.env.SHOTS+'/offers-phone-changed.png',fullPage:true});
  await age();prices['504']='illisible';await leave();await offer(74).getByText('Annonce introuvable sur Vinted').waitFor({timeout:60000}).catch(async()=>{throw Error(await offer(74).textContent());});
  await free();await pc.getByRole('button',{name:'Annuler : article 74'}).waitFor();assert.equal(await pc.evaluate(()=>opened.length),before);
  prices['504']='40,00';await leave();await offer(74).getByText('Prix changé sur Vinted (40').waitFor({timeout:40000});
  await pc.evaluate(()=>{window.keep=chrome.tabs.create;chrome.tabs.create=async()=>{throw Error('Onglet refusé.');};});phone.on('dialog',accept);await offer(74).getByRole('button',{name:/^Envoyer/}).click();await offer(74).getByText('Pas envoyée : Onglet refusé.').waitFor({timeout:40000});
  await pc.evaluate(()=>{chrome.tabs.create=keep;});await free();await offer(74).getByRole('button',{name:/^Envoyer/}).click();await offer(74).getByText('Envoyée sur Vinted.').waitFor({timeout:40000});phone.off('dialog',accept);
  assert.deepEqual(await vinted.evaluate(()=>sentOffers),[36]);await pc.bringToFront();await pc.evaluate(()=>{opened.pop();closings--;});
  // Annonce publiée par le propriétaire : seuls le numéro et l’heure partent, l’iPhone les garde pour proposer de la noter.
  await free();await pc.locator('[data-go="articles"]').click();
  await pc.locator('#importFile').setInputFiles({name:'fiche.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'lucie-republication',version:1,records:[{article:'70',title:'Jean publié',description:'Texte.',price:'20',photos:[],details:{},status:'À préparer'}]}))});
  await status(/1 fiche\(s\) importée/);await free();await pc.locator('#list').getByText('Jean publié').click();await free();
  // Le bouton n’apparaît qu’après le remplissage, essayé dans fill-browser.
  pc.once('dialog',d=>d.accept());await pc.locator('#mark').evaluate(b=>b.click());await status(/iPhone te propose de noter le 70 en ligne/);await free();
  await pc.waitForFunction(()=>!Object.keys(store.luciePublished||{70:1}).length,null,{timeout:30000});const sent=tree.resultats['publication-000000000070'];assert.deepEqual(Object.keys(sent).sort(),['at','state']);
  await phone.locator('#offersRefresh').evaluate(b=>b.click());await phone.waitForFunction(()=>JSON.parse(localStorage.getItem('luciePublications')||'{}')[70]>0);
  await phone.evaluate(()=>window.forgetPublications([70]));await phone.waitForTimeout(300);assert.equal('publication-000000000070' in tree.resultats,false);await pc.locator('[data-go="offers"]').click();
  // Envoi automatique : l’accord donné ensuite suffit.
  await free();await pc.evaluate(()=>{favs.push(['4444','503','Chemise Lee']);});await pc.locator('#messageRead').click();await status(/3 favori\(s\) lu/);await free();
  await pc.locator('#messageLinks select').selectOption('71');await pc.locator('#messageLinks button').click();await status(/reliée à l’article n° 71/);await free();
  await phone.locator('#offersMessage summary').click();await phone.locator('#offersType').selectOption('');await pc.locator('#messageOptions summary').click();await pc.locator('#messageType').selectOption('simple');
  await pc.locator('#messageAuto').check();await pc.waitForFunction(()=>/4 offre\(s\) visibles/.test(document.getElementById('relayState').textContent));await menu('offersRefresh');await pc.getByRole('button',{name:'Valider : article 71'}).click();await status(/Offre validée\. Programmée vers/);await later();
  await status(/Offre envoyée sur Vinted : article n° 71/);await pc.bringToFront();assert.deepEqual(await vinted.evaluate(()=>sentOffers),[36]);assert.match(await pc.evaluate(()=>opened.at(-1)),/receiver_id=4444&item_id=503$/);
  assert.match((await vinted.evaluate(()=>sentTexts))[0],/petite offre/);
  await pc.locator('#messageAuto').uncheck();
  // Republication sous un autre titre : reliée seule, l’ancienne oubliée. Deux articles cochés en ligne mais absents de Vinted sont signalés.
  closet=[{item:'601',title:'Parka femme Schott bleue très chaude',brand:'Schott',size:'L',price:40},{item:'602',title:'Objet mystère',brand:'Autre',size:'L',price:9},...closet.slice(2)];
  await free();await pc.evaluate(()=>{const real=Date.now;Date.now=()=>real()+31*6e4;});await pc.locator('#messageRead').click();await status(/3 favori\(s\) lu/);await free();
  assert.deepEqual(await pc.evaluate(()=>[store.lucieVintedLinks['601'],store.lucieVintedLinks['602'],store.lucieOnline.complete,store.lucieOnline.listings.length,store.lucieMember]),['69',undefined,true,25,'77']);
  assert.match(await pc.locator('#messageLinks li',{hasText:'Objet mystère'}).textContent(),/⚠ Aucun article du suivi ne correspond clairement/);assert.match(await pc.locator('#messageSkipped').textContent(),/⚠ N° 70 · Levis — jean brut · Coché en ligne dans ton suivi, mais absent/);
  await phone.bringToFront();await menu('offersRefresh');await phone.locator('#offersLinks .offer',{hasText:'Objet mystère'}).getByText('⚠ Aucun article').waitFor({timeout:30000});await phone.locator('#offersChecks summary').click();assert.match(await phone.locator('#offersChecks').textContent(),/à vérifier entre Vinted et ton suivi.*N° 70/);
  if(process.env.SHOTS){await phone.screenshot({path:process.env.SHOTS+'/offers-phone-doubts.png',fullPage:true});await pc.setViewportSize({width:360,height:760});await pc.locator('#messageLinked summary').click();await pc.screenshot({path:process.env.SHOTS+'/offers-pc-doubts.png',fullPage:true});}
  // Un lien fait par Lucie s’annule, et n’est pas refait.
  if(!await pc.locator('#messageLinked').evaluate(e=>e.open))await pc.locator('#messageLinked summary').click();
  await pc.getByRole('button',{name:'Annuler le lien : Parka femme Schott bleue très chaude'}).click();await status(/Lien annulé/);await free();
  assert.equal(await pc.evaluate(()=>store.lucieVintedLinks['601']),undefined);assert.match(await pc.locator('#messageLinks li',{hasText:'Parka femme'}).textContent(),/Tu as annulé/);
  // Panne : la demande n’est pas affichée comme partie, et la liaison est gardée.
  offline=true;phone.once('dialog',d=>d.accept());await menu('offersStop');await says(/Demande non envoyée/);offline=false;
  phone.once('dialog',d=>d.accept());await menu('offersStop');await says(/arrêt demandé/);
  await pc.locator('#messageStopped').waitFor({timeout:30000});await menu('offersRefresh');await says(/messagerie arrêtée/);
  tree.etat.seenAt-=36e5;
  phone.once('dialog',d=>d.accept());await menu('offersLeave');await phone.locator('#offersForm').waitFor();assert.equal(await phone.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('lucieRelay')).length),0);
  assert.deepEqual(await pc.evaluate(()=>[opened.length,closings]),[5,5]);assert.deepEqual(errors,[]);
  console.log('PASS favourites read, linked, priced and approved from the phone through the relay; no buyer number or message, no password kept; approved offers sent once each on a mock Vinted page (all services mocked)');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await browser?.close();for(const s of servers)s.close();});
