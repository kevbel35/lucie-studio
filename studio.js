'use strict';
(() => {
  const settings=E('section');settings.id='settingsPanel';settings.className='panel';settings.hidden=true;
  settings.innerHTML='<h2>Réglages</h2><p class="muted">Lucie Studio <strong>v0.5.0</strong></p><p class="mini">Aucun abonnement ni clé API payante. Les photos et la file restent sur cet appareil jusqu’à leur envoi.</p><div class="settings-actions"><button class="btn" id="checkUpdate">Vérifier les mises à jour</button><button class="btn" id="advancedText">Ouvrir l’éditeur d’annonce</button><button class="btn" id="advancedExport">Ouvrir l’export final</button></div><p id="updateStatus" class="mini" role="status"></p><p class="mini">La mise à jour conserve les données locales. Pense aussi à exporter les originaux : le navigateur peut effacer son stockage en cas de manque de place ou d’effacement manuel.</p>';
  const drive=$('queuePanel').querySelector('details');drive.open=true;settings.append(drive,$('darkMode'));
  document.querySelector('main').append(settings);
  const advancedPhotos=button('Ouvrir les outils photo','Ouvrir les outils photo',()=>go(0));advancedPhotos.onclick=()=>studioNavigate('settings',0);settings.querySelector('.settings-actions').append(advancedPhotos);
  const next=$('queueNext'),add=$('queueAdd');$('step0').firstElementChild.append(next,add);
  $('queuePanel').querySelector('p.muted').textContent='Sélectionne les articles à envoyer. Chaque demande conserve ses propres originaux.';
  const controls=E('div');controls.className='queue-controls';controls.innerHTML='<button class="btn small" id="selectAll">Tout sélectionner</button><button class="btn small" id="selectNone">Tout désélectionner</button><button class="btn small danger" id="removeSelected">Supprimer sélection locale</button><button class="btn small" id="removeSent">Nettoyer les envoyés</button>';$('queueList').before(controls);const transfer=E('p');transfer.id='transferStatus';transfer.className='mini';transfer.setAttribute('role','status');const bar=E('progress');bar.id='transferBar';bar.hidden=true;bar.setAttribute('aria-label','Avancement de l’envoi');const quick=button('Connecter Google','Connecter Google',()=>{});quick.id='driveQuick';quick.className='btn full';$('queueList').before(transfer,bar,quick,$('driveUpload'));
  const nav=document.querySelector('.mobile-nav');nav.className='studio-nav';nav.setAttribute('aria-label','Navigation principale');nav.replaceChildren();
  for(const [key,label] of [['capture','Capture'],['queue','File'],['settings','Réglages']]){const b=button(label,label,()=>studioNavigate(key));b.dataset.view=key;nav.append(b)}
  window.studioNavigate=(view,advanced=null)=>{
    $('queuePanel').hidden=view!=='queue';settings.hidden=view!=='settings';document.body.classList.toggle('advanced-capture',view==='settings'&&advanced===0);
    for(let i=0;i<3;i++)$('step'+i).hidden=!(view==='capture'&&i===0||view==='settings'&&advanced===i);
    nav.querySelectorAll('button').forEach(b=>{b.classList.toggle('active',b.dataset.view===view);if(b.dataset.view===view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
    window.scrollTo(0,0);
  };
  $('advancedText').onclick=()=>go(1);$('advancedExport').onclick=()=>go(2);
  const notes=E('details'),summary=E('summary');summary.textContent='Précisions pour Lucie';$('processingNotesField').before(notes);notes.append(summary,$('processingNotesField'));
  function hint(){const partial=val('processingMode')==='replace_partial';notes.open=partial||!!val('processingNotes');$('processingNotes').required=partial;$('modeHint').textContent=partial?'Obligatoire : indique précisément quelles vues remplacer (nom, position ou couverture) et par quelles nouvelles photos.':'Facultatif. Les originaux et les autres demandes restent conservés.';}
  $('processingMode').addEventListener('change',hint);window.draftReady.then(hint);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')persist()});
  studioNavigate('capture');
})();
