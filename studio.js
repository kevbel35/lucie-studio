'use strict';
(() => {
  const UI=LucieUI;UI.installIcons();
  const settings=$('settingsPanel'),nav=document.querySelector('.studio-nav');
  // ---- Views: four tabs, settings behind the gear ----
  const VIEWS={home:'homePanel',queue:'queuePanel',offers:'offersPanel',article:'articlePanel',buy:'buyPanel',comptes:'accountsPanel',settings:'settingsPanel'};
  let view='home',before='home';
  window.studioNavigate=(next,advanced=null)=>{
    if(next==='settings'&&view!=='settings')before=view;
    view=next;const tools=next==='settings'&&advanced!==null;
    for(const [key,id] of Object.entries(VIEWS))$(id).hidden=key!==next||tools;
    for(let i=0;i<3;i++)$('step'+i).hidden=!(next==='capture'&&i===0||tools&&advanced===i);
    const retouch=tools&&advanced===0;
    if(document.body.classList.contains('advanced-capture')!==retouch){document.body.classList.toggle('advanced-capture',retouch);renderPhotos()}
    document.body.dataset.view=next;
    const tab=next==='article'?'queue':next==='buy'||next==='comptes'?'home':next;
    for(const b of nav.querySelectorAll('button')){if(b.dataset.view===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}
    window.scrollTo(0,0);window.dispatchEvent(new CustomEvent('lucie-view',{detail:next}));window.homeHint?.();
  };
  for(const b of nav.querySelectorAll('button'))b.onclick=()=>studioNavigate(b.dataset.view);
  for(const b of document.querySelectorAll('[data-view-to]'))b.onclick=()=>studioNavigate(b.dataset.viewTo);
  for(const b of document.querySelectorAll('[data-settings]'))b.onclick=()=>studioNavigate('settings');
  $('openSettings').onclick=()=>studioNavigate('settings');$('closeSettings').onclick=()=>studioNavigate(before);
  $('advancedPhotos').onclick=()=>studioNavigate('settings',0);$('advancedText').onclick=()=>go(1);$('advancedExport').onclick=()=>go(2);
  $('themeChoice').value=UI.theme();$('themeChoice').onchange=()=>UI.setTheme($('themeChoice').value);
  for(const id of ['queueMenu','renumber'])if(id==='queueMenu')UI.installSheet($(id));

  // ---- Full-screen photo: type, rotation, cover, removal ----
  const viewer=$('viewer'),box=$('viewerBox'),image=$('viewerImage');
  let shown=null,touch=null,shownURL=null;
  // Zoom on the point that was tapped, or on the centre.
  function zoom(on,x=.5,y=.5){box.classList.toggle('zoomed',on);$('viewerZoom').setAttribute('aria-pressed',String(on));$('viewerZoom').setAttribute('aria-label',on?'Réduire':'Agrandir');if(on){box.scrollLeft=x*box.scrollWidth-box.clientWidth/2;box.scrollTop=y*box.scrollHeight-box.clientHeight/2}}
  const roleChips=roles.filter(r=>r!=='photo').map(r=>{const b=E('button');b.type='button';b.textContent=labels[r];b.onclick=()=>{if(!shown)return;shown.role=r;touchPhotos();show(shown)};$('viewerRoles').append(b);return [r,b]});
  function show(photo){
    const i=photos.indexOf(photo);if(i<0)return;
    if(shown!==photo||shownURL!==photo.blob){if(shown&&shown!==photo)revoke(shown);zoom(false);image.src=urlFor(photo);shownURL=photo.blob}
    shown=photo;image.alt='Photo '+(i+1)+' : '+labels[photo.role];$('viewerTitle').textContent='Photo '+(i+1)+' sur '+photos.length;
    $('viewerPrev').hidden=i===0;$('viewerNext').hidden=i===photos.length-1;$('viewerCover').disabled=i===0;$('viewerRoles').hidden=freeMode();
    for(const [r,b] of roleChips)b.setAttribute('aria-pressed',String(r===photo.role));
  }
  const step=d=>{const p=photos[photos.indexOf(shown)+d];if(p)show(p)};
  window.openViewer=photo=>{show(photo);if(shown===photo&&!viewer.open)viewer.showModal()};
  $('viewerClose').onclick=()=>viewer.close();$('viewerPrev').onclick=()=>step(-1);$('viewerNext').onclick=()=>step(1);
  $('viewerZoom').onclick=()=>zoom(!box.classList.contains('zoomed'));
  $('viewerRemove').onclick=()=>{if(held()){toast('Attends la fin du chargement des photos.',true);return}const p=shown;viewer.close();removePhoto(p)};
  $('viewerRotate').onclick=async()=>{const p=shown;$('viewerRotate').disabled=true;try{await rotate(p)}finally{$('viewerRotate').disabled=false}if(viewer.open&&shown===p)show(p)};
  $('viewerCover').onclick=()=>{const p=shown,i=photos.indexOf(p);if(i<1||held())return;photos.splice(i,1);photos.unshift(p);touchPhotos();show(p)};
  viewer.addEventListener('close',()=>{if(shown)revoke(shown);shown=shownURL=null;image.removeAttribute('src')});
  viewer.addEventListener('keydown',e=>{if(e.key==='ArrowLeft')step(-1);else if(e.key==='ArrowRight')step(1)});
  image.onclick=e=>{const r=image.getBoundingClientRect();zoom(!box.classList.contains('zoomed'),(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height)};
  box.addEventListener('touchstart',e=>{touch=e.touches.length===1&&!box.classList.contains('zoomed')?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null},{passive:true});
  box.addEventListener('touchend',e=>{if(!touch||e.touches.length)return;const dx=e.changedTouches[0].clientX-touch.x,dy=e.changedTouches[0].clientY-touch.y;touch=null;if(Math.abs(dx)>50&&Math.abs(dx)>2*Math.abs(dy))step(dx<0?1:-1)});

  // ---- Correct the number of a queued article ----
  const renumber=$('renumber');let answer=null;$('renumberCancel').onclick=()=>renumber.close('');
  const reply=value=>{const give=answer;answer=null;give?.(value)};
  // The close event comes late: if the sheet is already open again, it belongs to the previous one.
  renumber.addEventListener('close',()=>{if(!renumber.open)reply(renumber.returnValue==='ok'?Number($('renumberInput').value):null)});
  // Resolves to the number typed, or to null when cancelled.
  window.askNumber=current=>new Promise(resolve=>{
    reply(null);answer=resolve;
    $('renumberTitle').textContent='Corriger le n° '+current;$('renumberInput').value=current;renumber.returnValue='';
    renumber.showModal();$('renumberInput').select();
  });

  // ---- Capture: type, reminders and defects. Always optional ----
  const options=$('captureOptions');
  function hint(){
    const mode=val('processingMode'),partial=mode==='replace_partial',text=LucieCore.splitNotes(val('processingNotes')).text;
    if(mode!=='new'||text)options.open=true;else if(!photos.length)options.open=false;
    $('processingNotes').required=partial;
    $('modeHint').textContent=partial?'Obligatoire : indique précisément quelles vues remplacer (nom, position ou couverture) et par quelles nouvelles photos.':'Facultatif. Les originaux et les autres demandes restent conservés.';
  }
  const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}},write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value))}catch{}};
  const press=(b,on)=>b.setAttribute('aria-pressed',String(on));
  // Chips are kept between two refreshes: typing a number does not rebuild them.
  function chips(id,items){
    const host=$(id);
    items.forEach(([text,on,fn],i)=>{let b=host.children[i];if(!b){b=E('button');b.type='button';host.append(b)}if(b.textContent!==text)b.textContent=text;press(b,on);b.onclick=fn});
    while(host.children.length>items.length)host.lastChild.remove();
  }
  const toggleDefect=name=>{
    const notes=LucieCore.splitNotes(val('processingNotes')),had=notes.defects.includes(name);
    notes.defects=had?notes.defects.filter(d=>d!==name):[...notes.defects,name];
    set('processingNotes',LucieCore.joinNotes(notes));touchText();
  };
  // A view is ticked by hand, or by itself when a photo already has that type.
  const SHOTS={face:'Face',dos:'Dos',profil:'Profil',etiquette:'Étiquette',composition:'Composition',mesures:'Mesures',semelles:'Semelles',interieur:'Intérieur',marque:'Marque ou référence',pieces:'Toutes les pièces',boite:'Boîte ou notice',defaut:'Défaut'};
  // Not every article is a garment: each type has its own photos and its own usual defects.
  const TYPES={
    vetement:['Vêtement',['face','dos','etiquette','composition','mesures'],['tache','trou','bouton manquant','bouloché']],
    chaussures:['Chaussures',['profil','face','dos','semelles','etiquette'],['tache','trou','éraflure','semelle usée']],
    sac:['Sac',['face','dos','interieur','etiquette','mesures'],['tache','trou','éraflure','fermeture abîmée']],
    jouet:['Jouet',['face','dos','pieces','marque','boite'],['pièce manquante','cassé','rayure','tache']],
    objet:['Autre objet',['face','dos','marque','mesures'],['pièce manquante','cassé','rayure','tache']]
  };
  const COMMON=['tache','trou','bouton manquant','bouloché','rayure','pièce manquante'];
  let type=read('lucieArticleType',''),ticks=read('lucieTicks',{});
  if(!TYPES[type])type='';
  const typeSelect=$('articleType'),choice=(value,text)=>{const o=E('option');o.value=value;o.textContent=text;return o};
  typeSelect.append(choice('','Type d’article'),...Object.entries(TYPES).map(([key,[label]])=>choice(key,label)));typeSelect.value=type;
  typeSelect.onchange=()=>{type=typeSelect.value;write('lucieArticleType',type);captureHint()};
  window.resetChecklist=()=>{ticks={};write('lucieTicks',ticks)};
  window.captureHint=()=>{
    const mode=val('processingMode'),notes=LucieCore.splitNotes(val('processingNotes')),n=number();
    $('optionsSummary').textContent='Options'+(mode!=='new'?' · '+LucieCore.MODES[mode]:'')+(notes.text?' · avec précisions':'');
    $('captureQuick').hidden=!photos.length;
    // Before the first photo, the camera is the only thing to do.
    const empty=!photos.length&&!importing.length;$('captureBar').classList.toggle('first',empty);$('queueNext').hidden=empty;
    $('takePhoto').className='btn '+(empty?'primary':'soft');$('takePhotoText').textContent=empty?'Photographier'+(n?' le '+n:''):'Photo';
    $('defectSummary').textContent=notes.defects.length?'Défaut'+(notes.defects.length>1?'s':'')+' signalé'+(notes.defects.length>1?'s':'')+' : '+notes.defects.join(', '):'Signaler un défaut';
    // A defect already chosen stays visible, whatever the type.
    chips('defectChips',[...new Set([...(type?TYPES[type][2]:COMMON),...notes.defects])].map(name=>[name[0].toUpperCase()+name.slice(1),notes.defects.includes(name),()=>toggleDefect(name)]));
    const views=[...(type?TYPES[type][1]:[]),...(notes.defects.length?['defaut']:[])],done=v=>ticks[v]??photos.some(p=>p.role===v);
    const missing=views.filter(v=>!done(v)).length;
    $('checklist').hidden=$('checklistStatus').hidden=!views.length;
    chips('checklist',views.map(v=>{const on=done(v);return [(on?'✓ ':'')+SHOTS[v],on,()=>{ticks={...ticks,[v]:!on};write('lucieTicks',ticks);captureHint()}]}));
    $('checklistStatus').textContent=missing?'Encore '+missing+' photo'+(missing>1?'s conseillées':' conseillée')+', sans obligation.':'Toutes les photos conseillées sont là.';
    window.showStockHint?.();window.homeHint?.();
  };
  $('processingMode').addEventListener('change',()=>{hint();captureHint()});window.draftReady.then(()=>{hint();captureHint()});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')persist()});

  // ---- Home: every number opens its list ----
  let counts={today:0,todo:0,retry:0,ready:0,todoPhotos:0,retryText:'',google:'none'},offers={pending:0,paired:false,pc:'Pas relié',text:'iPhone pas encore relié au PC'};
  const plural=(n,one,many)=>n>1?many:one;
  window.homeHint=change=>{
    if(change)counts={...counts,...change};
    if(view!=='home')return;
    const alert=[!$('draftNotice').hidden&&(unsaved?'Des photos ne sont pas enregistrées. Touche ici.':'Un ancien brouillon peut être récupéré. Touche ici.'),!$('spaceNotice').hidden&&$('spaceNotice').textContent].filter(Boolean);
    $('homeAlert').hidden=!alert.length;$('homeAlert').textContent=alert.join(' ');
    $('homeToday').textContent=counts.today;$('homeRetry').textContent=counts.retry;$('homeTodo').textContent=counts.todo;$('homeReady').textContent=counts.ready;$('homeOffers').textContent=offers.pending;
    document.querySelector('[data-home=retry]').hidden=!counts.retry;document.querySelector('[data-home=ready]').hidden=!counts.ready;
    $('homeRetryText').textContent=counts.retryText;$('homeTodoText').textContent=counts.todo?counts.todoPhotos+plural(counts.todoPhotos,' photo',' photos')+' sur cet iPhone':'Tout est envoyé';
    $('homeOffersText').textContent=offers.text;$('homePcText').textContent=offers.pc;$('homePc').dataset.on=String(offers.reachable===true);
    $('homeGoogle').dataset.on=String(counts.google==='connected');$('homeGoogleText').textContent={connected:'Connecté',expired:'À reconnecter'}[counts.google]||'Déconnecté';
    window.homeStock?.();
    for(const row of document.querySelectorAll('.home-row'))row.classList.toggle('zero',row.querySelector('.home-count').textContent==='0');
    const n=number()||window.nextArticle?.();
    $('homeCaptureText').textContent=photos.length?'Continuer le '+(number()||'nouvel article')+' ('+photos.length+plural(photos.length,' photo',' photos')+')':n?'Photographier le '+n:'Nouvel article';
  };
  window.addEventListener('lucie-offers',e=>{
    offers=e.detail;const b=$('offersBadge');b.hidden=!offers.pending;b.textContent=offers.pending;b.setAttribute('aria-label',offers.pending+plural(offers.pending,' offre à valider',' offres à valider'));homeHint();
  });
  for(const b of document.querySelectorAll('[data-home]'))b.onclick=()=>{
    const to=b.dataset.home;if(to==='offers')return studioNavigate('offers');
    window.showArticles?.({today:'all',ready:'sent'}[to]||to);studioNavigate('queue');
  };
  $('homeGoogle').onclick=()=>{if(counts.google==='connected')studioNavigate('settings');else if($('oauthClient').value)window.connectGoogle();else studioNavigate('settings')};
  $('homeAlert').onclick=()=>studioNavigate('capture');
  $('homePc').onclick=()=>studioNavigate('offers');
  // The camera opens in the same tap: iPhone refuses it later.
  $('homeCapture').onclick=()=>{const fresh=!photos.length;if(fresh&&!number()){const n=window.nextArticle?.();if(n){set('article',n);refresh()}}studioNavigate('capture');if(fresh&&number())$('takePhoto').click();else if(!number())$('article').focus()};
  studioNavigate('home');
})();
