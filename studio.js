'use strict';
(() => {
  const settings=E('section');settings.id='settingsPanel';settings.className='panel';settings.hidden=true;
  settings.innerHTML='<h2>Réglages</h2><p class="muted">Lucie Studio <strong>v0.6.0</strong></p><p class="mini">Aucun abonnement ni clé API payante. Les photos et la file restent sur cet appareil jusqu’à leur envoi.</p><div class="settings-actions"><button class="btn" id="checkUpdate">Vérifier les mises à jour</button><button class="btn" id="advancedText">Ouvrir l’éditeur d’annonce</button><button class="btn" id="advancedExport">Ouvrir l’export final</button></div><p id="updateStatus" class="mini" role="status"></p><p class="mini">La mise à jour conserve les données locales. Pense aussi à exporter les originaux : le navigateur peut effacer son stockage en cas de manque de place ou d’effacement manuel.</p>';
  const drive=$('queuePanel').querySelector('details');drive.open=true;settings.append(drive,$('darkMode'));
  document.querySelector('main').append(settings);
  const advancedPhotos=button('Ouvrir les outils photo','Ouvrir les outils photo',()=>go(0));advancedPhotos.onclick=()=>studioNavigate('settings',0);settings.querySelector('.settings-actions').append(advancedPhotos);
  const next=$('queueNext'),add=$('queueAdd');$('step0').firstElementChild.append(next,add);
  $('queuePanel').querySelector('p.muted').textContent='Sélectionne les articles à envoyer. Chaque demande conserve ses propres originaux.';
  const controls=E('div');controls.className='queue-controls';controls.innerHTML='<button class="btn small" id="selectAll">Tout sélectionner</button><button class="btn small" id="selectNone">Tout désélectionner</button><button class="btn small danger" id="removeSelected">Supprimer sélection locale</button><button class="btn small" id="removeSent">Nettoyer les envoyés</button>';$('queueList').before(controls);
  const filters=E('div');filters.id='queueFilters';filters.hidden=true;
  filters.innerHTML='<p class="mini" id="queueToday"></p><div class="queue-tiles" role="group" aria-label="Trier la file"><button type="button" data-filter="all"><strong></strong>Tous</button><button type="button" data-filter="todo"><strong></strong>À envoyer</button><button type="button" data-filter="retry"><strong></strong>À reprendre</button><button type="button" data-filter="sent"><strong></strong>Envoyés</button></div><input id="queueSearch" type="search" inputmode="numeric" autocomplete="off" placeholder="Chercher un numéro d’article" aria-label="Chercher un numéro d’article">';
  controls.before(filters);
  const noMatch=E('p');noMatch.id='queueNoMatch';noMatch.className='mini';noMatch.textContent='Aucun article ne correspond.';noMatch.hidden=true;$('queueList').after(noMatch);
  const transfer=E('p');transfer.id='transferStatus';transfer.className='mini';transfer.setAttribute('role','status');const bar=E('progress');bar.id='transferBar';bar.hidden=true;bar.setAttribute('aria-label','Avancement de l’envoi');const quick=button('Connecter Google','Connecter Google',()=>{});quick.id='driveQuick';quick.className='btn full';$('queueList').before(transfer,bar,quick,$('driveUpload'));
  const nav=document.querySelector('.mobile-nav');nav.className='studio-nav';nav.setAttribute('aria-label','Navigation principale');nav.replaceChildren();
  for(const [key,label] of [['capture','Capture'],['queue','File'],['settings','Réglages']]){const b=button(label,label,()=>studioNavigate(key));b.dataset.view=key;nav.append(b);if(key==='queue'){const badge=E('span');badge.id='queueBadge';badge.hidden=true;b.append(badge)}}
  window.studioNavigate=(view,advanced=null)=>{
    $('queuePanel').hidden=view!=='queue';settings.hidden=view!=='settings';document.body.classList.toggle('advanced-capture',view==='settings'&&advanced===0);
    for(let i=0;i<3;i++)$('step'+i).hidden=!(view==='capture'&&i===0||view==='settings'&&advanced===i);
    nav.querySelectorAll('button').forEach(b=>{b.classList.toggle('active',b.dataset.view===view);if(b.dataset.view===view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
    window.scrollTo(0,0);
  };
  // ---- Full-screen photo ----
  const viewer=E('dialog');viewer.id='viewer';viewer.setAttribute('aria-label','Photo en grand');
  viewer.innerHTML='<div class="viewer-top"><strong id="viewerTitle"></strong><button class="btn small" id="viewerClose" type="button">Fermer</button></div><div class="viewer-image" id="viewerBox"><img id="viewerImage" alt=""></div><div class="viewer-tools"><button class="btn" id="viewerPrev" type="button" aria-label="Photo précédente">←</button><button class="btn" id="viewerZoom" type="button">Zoom</button><button class="btn danger" id="viewerRemove" type="button">Supprimer</button><button class="btn" id="viewerNext" type="button" aria-label="Photo suivante">→</button></div>';
  document.body.append(viewer);
  let shown=null,touch=null;const box=$('viewerBox'),image=$('viewerImage');
  // Zoom on the point that was tapped, or on the centre.
  function zoom(on,x=.5,y=.5){box.classList.toggle('zoomed',on);$('viewerZoom').textContent=on?'Réduire':'Zoom';if(on){box.scrollLeft=x*box.scrollWidth-box.clientWidth/2;box.scrollTop=y*box.scrollHeight-box.clientHeight/2}}
  function show(photo){const i=photos.indexOf(photo);if(i<0)return;shown=photo;zoom(false);image.src=urlFor(photo);image.alt='Photo '+(i+1)+' : '+labels[photo.role];$('viewerTitle').textContent='Photo '+(i+1)+' / '+photos.length;$('viewerPrev').disabled=i===0;$('viewerNext').disabled=i===photos.length-1}
  const step=d=>{const p=photos[photos.indexOf(shown)+d];if(p)show(p)};
  window.openViewer=photo=>{show(photo);if(shown===photo&&!viewer.open)viewer.showModal()};
  $('viewerClose').onclick=()=>viewer.close();$('viewerPrev').onclick=()=>step(-1);$('viewerNext').onclick=()=>step(1);
  $('viewerZoom').onclick=()=>zoom(!box.classList.contains('zoomed'));
  $('viewerRemove').onclick=()=>{if(busy){toast('Attends la fin du chargement des photos.',true);return}const p=shown;viewer.close();removePhoto(p)};
  viewer.addEventListener('close',()=>{shown=null;image.removeAttribute('src')});
  viewer.addEventListener('keydown',e=>{if(e.key==='ArrowLeft')step(-1);else if(e.key==='ArrowRight')step(1)});
  image.onclick=e=>{const r=image.getBoundingClientRect();zoom(!box.classList.contains('zoomed'),(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height)};
  box.addEventListener('touchstart',e=>{touch=e.touches.length===1&&!box.classList.contains('zoomed')?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null},{passive:true});
  box.addEventListener('touchend',e=>{if(!touch||e.touches.length)return;const dx=e.changedTouches[0].clientX-touch.x,dy=e.changedTouches[0].clientY-touch.y;touch=null;if(Math.abs(dx)>50&&Math.abs(dx)>2*Math.abs(dy))step(dx<0?1:-1)});
  // ---- Correct the number of a queued article ----
  const renumber=E('dialog');renumber.id='renumber';
  renumber.innerHTML='<form method="dialog"><h2 id="renumberTitle"></h2><p class="mini">Les photos ne changent pas. Seul le numéro est corrigé.</p><label for="renumberInput">Nouveau numéro</label><input id="renumberInput" type="number" inputmode="numeric" min="1" max="999999" step="1" required><div class="row"><button class="btn" type="button" id="renumberCancel">Annuler</button><button class="btn primary" value="ok">Corriger</button></div></form>';
  document.body.append(renumber);$('renumberCancel').onclick=()=>renumber.close('');
  // Resolves to the number typed, or to null when cancelled.
  window.askNumber=current=>new Promise(resolve=>{
    $('renumberTitle').textContent='Corriger le n° '+current;$('renumberInput').value=current;renumber.returnValue='';
    renumber.addEventListener('close',()=>resolve(renumber.returnValue==='ok'?Number($('renumberInput').value):null),{once:true});
    renumber.showModal();$('renumberInput').select();
  });
  $('advancedText').onclick=()=>go(1);$('advancedExport').onclick=()=>go(2);
  const notes=E('details'),summary=E('summary');summary.textContent='Précisions pour Lucie';$('processingNotesField').before(notes);notes.append(summary,$('processingNotesField'));
  function hint(){const partial=val('processingMode')==='replace_partial';notes.open=partial||!!val('processingNotes');$('processingNotes').required=partial;$('modeHint').textContent=partial?'Obligatoire : indique précisément quelles vues remplacer (nom, position ou couverture) et par quelles nouvelles photos.':'Facultatif. Les originaux et les autres demandes restent conservés.';}
  $('processingMode').addEventListener('change',hint);window.draftReady.then(hint);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')persist()});
  studioNavigate('capture');
})();
