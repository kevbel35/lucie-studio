// UI/storage smoke test of the packaged extension with Chrome APIs mocked.
// Real installation is tested separately by extension-install.cjs.
const path=require('node:path'),assert=require('node:assert/strict');
const {root,serve,launch}=require('./helpers/browser.cjs');
let browser,server;
(async()=>{
  const hosted=await serve('/',path.join(root,'dist/publication'));server=hosted.server;
  browser=await launch();const page=await (await browser.newContext()).newPage();const errors=[];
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
  await page.locator('[data-go="articles"]').click();await page.locator('#search').fill('fixture conservee');await page.locator('#list .card').click();
  await page.waitForFunction(()=>document.getElementById('title').value==='Fixture conservée');
  assert.equal(await page.locator('#description').inputValue(),'Texte exact.');
  assert.equal(await page.locator('#onlineFolder').inputValue(),'https://drive.google.com/drive/folders/existing');
  // Varier le texte avant une republication : les faits restent, l’ancien texte revient d’un clic, sans changement en attente.
  await page.locator('#variantNew').click();assert.match(await page.locator('#status').textContent(),/aucune tournure/);assert.equal(await page.locator('#variantShown').isVisible(),false);
  const plainText='Jean Levi’s 511 gris, coupe slim. Taille W33 L34. Bon état. À savoir : un petit trou au genou, voir photo. Largeur et longueur à plat en photo.\n\nEnvoi rapide et soigné ! 📦\n#Levis';
  await page.evaluate(async description=>{const db=await import('./db.mjs');await db.save({...await db.get('preserved-record'),id:'variant-record',article:'9145',title:'Jean Levi’s 511 gris W33 L34',description,details:{size:'33'}});},plainText);
  await page.reload();await page.waitForFunction(()=>document.getElementById('count').textContent==='2');
  await page.locator('[data-go="articles"]').click();await page.locator('#search').fill('levi');await page.locator('#list .card').click();
  await page.locator('#variantNew').click();const varied=await page.locator('#description').inputValue();
  assert.notEqual(varied,plainText);for(const fact of ['Levi’s 511 gris, coupe slim','W33 L34','bon état','un petit trou au genou','#Levis'])assert.ok(varied.toLowerCase().includes(fact.toLowerCase()),fact);
  assert.equal(await page.locator('#variantText').textContent(),varied);assert.equal(await page.locator('#title').inputValue(),'Jean Levi’s 511 gris taille W33 L34');
  if(process.env.SHOTS){await page.setViewportSize({width:380,height:900});await page.screenshot({path:process.env.SHOTS+'/variant.png'});}
  await page.locator('#variantNew').click();assert.notEqual(await page.locator('#description').inputValue(),varied);
  await page.locator('#variantUndo').click();assert.equal(await page.locator('#description').inputValue(),plainText);assert.equal(await page.locator('#variantShown').isVisible(),false);
  await page.locator('#ficheBack').click();await page.evaluate(async()=>{await (await import('./db.mjs')).remove('variant-record');});
  await page.reload();await page.waitForFunction(()=>document.getElementById('count').textContent==='1');await page.locator('[data-go="articles"]').click();await page.locator('#search').fill('fixture conservee');await page.locator('#list .card').click();
  await page.waitForFunction(()=>document.getElementById('title').value==='Fixture conservée');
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
  assert.deepEqual(await page.locator('#stockBlockedList li').allTextContents(),['N° 3 · retour non terminé : Retour en cours']);
  // « À faire » : les colonnes manquantes sont expliquées sans gêner la connexion ni le stock.
  assert.match(await page.locator('#todaySummary').textContent(),/Colonnes de suivi non reconnues.*Marque/);
  await page.evaluate(()=>{
    const today=Math.floor((Date.now()-new Date().getTimezoneOffset()*6e4)/864e5)+25569,H=['Numéro','Marque','Article / lot','Coût d’achat (€)','Brouillon prêt','Prix annoncé (€)','Date de mise en ligne','En ligne sur Vinted','En ligne sur eBay','Vendu','Date de vente','Prix de vente (€)','Date d’encaissement','Retour / annulation','Montant remboursé (€)','Date de remboursement','Contrôle','Date publication Vinted'];
    const row=(n,name,o={})=>{const r={'Numéro':n,'Marque':name,'Article / lot':'pièce de test au nom assez long','Coût d’achat (€)':4,'Brouillon prêt':true,'Prix annoncé (€)':29,'En ligne sur Vinted':false,'En ligne sur eBay':false,'Vendu':false,...o};return H.map(h=>r[h]??'');};
    const online=(n,days)=>row(n,'Schott',{'En ligne sur Vinted':true,'Date publication Vinted':today-days});
    window.sheet=[H,online(225,32),online(230,16),online(231,17),online(232,18),online(233,19),online(234,20),online(235,3),row(240,'Levis'),row(241,'Diesel',{'Vendu':true,'Prix de vente (€)':20,'Date de vente':today-20}),row(242,'Crocs',{'Vendu':true,'Prix de vente (€)':23,'Date de vente':today-9,'Retour / annulation':'Retour en cours'})];
    window.soldColumn=H.indexOf('Vendu');window.opened=[];chrome.tabs.create=async o=>{opened.push(o.url);return {id:7};};
    const previous=window.fetch;window.fetch=async(url,o={})=>{if(!String(url).includes('sheets.googleapis.com'))return previous(url,o);if(o.method&&o.method!=='GET')writes++;const single=new URL(url).searchParams.getAll('ranges').length===1;return new Response(JSON.stringify({valueRanges:single?[{values:[['Vinted',14]]}]:[{values:sheet},{values:[['Numéro','Finalisée']]}]}));};
  });
  await page.locator('[data-go="today"]').click();
  const idle=()=>page.waitForFunction(()=>!document.getElementById('todayRefresh').disabled),press=async(selector,name)=>{await page.locator(selector).getByRole('button',name?{name,exact:true}:undefined).first().click();await idle();};
  const headings=()=>page.locator('#todayList h3').evaluateAll(list=>list.map(h=>h.firstChild.textContent+' ('+h.lastChild.textContent+')'));
  const today=()=>page.locator('[data-go="today"]').click(),pick=async(selector,number,label)=>{await page.locator(selector).locator('.open').click();await page.locator('dialog[open] .sheet-item',{hasText:label}).click();await idle();};
  await page.locator('#todayRefresh').click();await idle();
  assert.deepEqual(await headings(),['Retours à suivre (1)','À encaisser (1)','Prêts à publier (1)','Annonces à revoir (6)']);
  assert.match(await page.locator('#todaySummary').textContent(),/^9 à faire · suivi lu le/);
  for(const theme of ['light','dark']){
    await page.evaluate(t=>LucieUI.setTheme(t),theme);
    // Fonts differ between systems: the layout must also hold with a wide one.
    if(theme==='dark')await page.addStyleTag({content:'body{font-family:"DejaVu Sans",Verdana,sans-serif!important;letter-spacing:.3px}'});
    for(const width of [320,400]){
      await page.setViewportSize({width,height:760});
      for(const view of ['today','articles','offers','settings']){
        await page.locator(view==='settings'?'#openSettings':`[data-go="${view}"]`).click();
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`horizontal overflow: ${view} ${width}`);
        if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/ext-${view}-${width}-${theme}.png`});
      }
    }
  }
  await page.evaluate(()=>LucieUI.setTheme('auto'));await today();
  // Au moins cinq articles visibles à 400 × 760, et un message qui ne déplace rien.
  const listTop=()=>page.locator('#todayList').evaluate(e=>e.getBoundingClientRect().top),before=await (async()=>{if(await page.locator('#statusBar').isVisible())await page.locator('#statusClose').click();return listTop();})();
  await page.locator('#todayRefresh').click();await idle();assert.equal(await page.locator('#statusBar').isVisible(),true);assert.equal(await listTop(),before);
  assert.ok(await page.evaluate(()=>{const end=document.getElementById('statusBar').getBoundingClientRect().top;return [...document.querySelectorAll('#todayList li')].filter(li=>li.getBoundingClientRect().bottom<=end).length;})>=5);
  assert.equal(await page.locator('#todayList li').count(),8);await page.getByRole('button',{name:'Tout voir (6)'}).click();assert.equal(await page.locator('#todayList li').count(),9);
  const item=n=>`#todayList li[data-number="${n}"]`;
  // Une raison sur une ligne, un seul bouton d’action, et tout le détail en touchant l’article.
  assert.equal(await page.locator(item(225)+' .why').textContent(),'32 jours · conseillé 23\u00a0€');assert.equal(await page.locator(item(225)+' .btn').count(),1);
  await page.locator(item(225)+' .open').click();assert.match(await page.locator('#sheet').textContent(),/En ligne depuis 32 jours.*Prix conseillé : 23\s€ au lieu de 29\s€/);await page.locator('#sheet .quiet').click();
  await pick(item(240),240,'C’est fait');await pick(item(241),241,'Reporter de 7 jours');
  assert.deepEqual(await headings(),['Retours à suivre (1)','Annonces à revoir (6)']);assert.equal(await page.locator('#todayHiddenTitle').textContent(),'Lignes masquées ou reportées (2)');
  await page.locator('#todayHidden summary').click();await press('#todayHiddenList li[data-number="240"]','Remettre dans la liste : article 240');assert.equal((await headings()).length,3);
  await pick(item(225),225,'Voir dans le suivi');assert.match(await page.evaluate(()=>opened.pop()),/#gid=708878175&range=A9$/);
  // La fiche locale s’ouvre sans changer son prix ; une nouvelle annonce demande confirmation.
  await press(item(225),'Ouvrir la fiche : article 225');assert.equal(await page.locator('#price').inputValue(),'24.50');assert.match(await page.locator('#status').textContent(),/Prix conseillé/);
  assert.match(await page.locator('#checks').textContent(),/Pas encore vendu.*Il manque les photos/);
  // Vendu entre-temps : ni proposition, ni remplissage.
  await page.evaluate(()=>{sheet[1][soldColumn]=true;});await today();await press(item(225),'Ouvrir la fiche : article 225');
  assert.match(await page.locator('#status').textContent(),/n’est plus à proposer/);
  await page.locator('#openSettings').click();await page.locator('#todayDays').fill('18');await page.locator('#todaySave').click();await idle();assert.ok((await headings()).includes('Annonces à revoir (3)'));
  await page.locator('#todayDays').fill('0');await page.locator('#todaySave').click();await idle();assert.match(await page.locator('#status').textContent(),/Réglage refusé/);
  assert.equal(await page.evaluate(()=>writes),0);
  // Journal des envois : vraie base du navigateur, deux onglets, un seul envoi, et fiches intactes.
  const second=await page.context().newPage();await second.route('**/*',route=>new URL(route.request().url()).origin===hosted.origin?route.continue():route.abort());await second.goto(hosted.origin+'/LIRE-MOI.md');
  const sent={kind:'favori',buyer:'test',number:'69',price:16,text:'Essai'},noon=new Date(2026,11,22,12).getTime();
  const key=await page.evaluate(async([data,now])=>{const m=await import('./send-log.mjs'),log=m.createSendLog(m.openSendStore()),{entry}=await log.prepare(data,now);await log.approve(entry.key,{...data,by:'kevin'},now);return entry.key;},[sent,noon]);
  const claim=([key,now])=>import('/send-log.mjs').then(m=>m.createSendLog(m.openSendStore()).claim(key,now));
  const claims=await Promise.all([page.evaluate(claim,[key,noon]),second.evaluate(claim,[key,noon])]);
  assert.equal(claims.filter(r=>r.ok).length,1,JSON.stringify(claims));
  await page.reload();assert.equal(await page.evaluate(async now=>{const m=await import('./send-log.mjs'),log=m.createSendLog(m.openSendStore());await log.recover(now);return (await log.list())[0].state;},noon),'uncertain');
  assert.equal(await page.evaluate(async()=>(await import('./db.mjs')).all().then(r=>r.some(x=>x.id==='preserved-record'))),true);
  // Lecture de la messagerie sur une copie anonyme de la structure relevée sur Vinted le 22/12/2026.
  await second.evaluate(()=>{
    window.clicks=0;addEventListener('click',()=>clicks++,true);
    const t=(id,body='',more='',tag='div')=>`<${tag} data-testid="${id}" ${more}>${body}</${tag}>`,date=d=>`<span title="${d}">il y a 1 jour</span>`;
    const row=(id,body)=>t(id+'-container',t(id,body)),uuid='01a2401a-7782-77a9-9bad-41879dedf390',other='01a2401a-7782-77a9-9bad-41879dedf391';
    const offer=(p,price,status)=>t(p+'-current-price-label',price,'','span')+t(p+'-original-price-label','15,00&nbsp;€','','span')+(status?t('offer-status-title',status,'','span'):'');
    const text=(menu,body)=>t('message-menu-content',t(menu,t(menu+'--content','x')))+t('conversation-message','<span>'+body+'</span>'),avatar=t('user-photo-container','','href="/member/42-test"','a');
    document.body.innerHTML=t('header-conversations-button','','aria-label="1 nouveaux messages" href="/inbox"','a')
      +'<a href="/inbox/want_it?receiver_id=42&item_id=99">'+t('user-notification-item',t('user-notification-item--content','<span><b>camille</b> a ajouté ton article Jean à ses favoris.</span><span>'+date('22/12/2026 07:16:03')+'</span>'))+'</a>'
      +t('conversation-list',row('inbox-list-item-'+uuid,t('inbox-list-item-description','Jean')+t('inbox-list-item-order-status','Vendu')+t('inbox-list-item-time',date('22/12/2026 08:00:00')))+row('inbox-list-item-'+other,t('moderator-badge-icon')+t('inbox-list-item-description','Aide'))+row('inbox-list-item-NmE1MGEw',t('inbox-list-item-description','Publicité')))
      +t('hero-message',t('hero-message-price','12,00 €'),'href="/items/99"','a')
      +t('conversation-content',avatar+date('20/12/2026 09:00:00')+text('delete-option','Bonjour')+text('delete-option','Merci')+date('20/12/2026 10:00:00')+avatar+offer('offer-request','9,00 €','Refusée')+t('counter-offer-button','','','button')+date('20/12/2026 11:00:00')+offer('offer','12,00 €')+date('21/12/2026 11:00:00')+avatar+text('report-option','Dispo ?')+date('21/12/2026 12:00:00')+avatar+offer('offer-request','10,00 €')+t('offer-message-accept-button','','','button')+t('offer-message-decline-button','','','button')+t('counter-offer-button','','','button'));
    window.go=p=>history.replaceState(null,'',p);go('/member/notifications');
  });
  await second.addScriptTag({path:path.join(root,'dist/publication/inbox-dom.js')});
  const inbox=await second.evaluate(async()=>{
    const m=await import('/inbox.mjs'),L=LucieInbox,fails=f=>{try{f();return false;}catch{return true;}};
    const out={unread:m.unreadCount(L.unread()),wrongPage:fails(L.conversation),favourites:m.favourites(L.notifications())};
    go('/inbox/01a2401a-7782-77a9-9bad-41879dedf390');out.wrongPage2=fails(L.notifications);out.list=L.conversations();const raw=L.conversation();out.authors=raw.events.map(e=>e.type+':'+e.from);out.read=m.readConversation(raw);
    document.querySelector('[data-testid="conversation-content"]').remove();out.missing=fails(L.conversation);out.clicks=clicks;return out;
  });
  assert.equal(inbox.unread,1);assert.ok(inbox.wrongPage&&inbox.wrongPage2&&inbox.missing);assert.equal(inbox.clicks,0);
  assert.deepEqual(inbox.favourites.items.map(({at,...x})=>x),[{buyer:'42',item:'99',title:'Jean',who:'camille'}]);assert.equal(inbox.favourites.unreadable,0);
  assert.deepEqual(inbox.list.map(x=>[x.text,x.status,x.support,x.time]),[['Jean','Vendu',false,'22/12/2026 08:00:00'],['Aide','',true,'']]);
  assert.deepEqual(inbox.authors,['message:kevin','message:kevin','offer:buyer','offer:kevin','message:buyer','offer:buyer']);
  assert.deepEqual([inbox.read.state,inbox.read.offer,inbox.read.price,inbox.read.proposed,inbox.read.message],['offer',10,15,[12],'21/12/2026 12:00:00#1']);
  await second.close();
  assert.deepEqual(errors,[]);
  console.log('PASS packaged Publication UI/modules, stored article after reload, daily list, single-send log across tabs, read-only inbox reader and OAuth redirect/configuration (Chrome APIs mocked)');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.close();});
