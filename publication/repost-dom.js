/* Republication : lecture de ses propres annonces et brouillons, enregistrement d’un brouillon, suppression de l’ancienne annonce.
   Repères relevés sur vinted.fr le 02/01/2027. Lucie ne touche jamais « Ajouter » : Kevin publie lui-même. */
(() => {
  if(globalThis.LucieRepublish?.version==='1')return;
  const by=(id,root=document)=>root.querySelector(`[data-testid="${id}"]`);
  const text=e=>e?.textContent.replace(/\s+/g,' ').trim()||'';
  const visible=e=>Boolean(e&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden');
  const need=(e,message)=>{if(!visible(e)||e.disabled)throw new Error(message);return e;};
  const itemHere=()=>location.pathname.match(/^\/items\/(\d+)(?:-[^/]*)?\/?$/)?.[1];
  // « Supprimer » n’existe que sur sa propre annonce.
  function mine(item){
    if(itemHere()!==String(item))throw new Error('L’ancienne annonce n’est pas affichée : supprimée, ou page trop lente.');
    need(by('item-delete-button'),'Cette annonce n’est pas à toi, ou n’est pas chargée.');
  }
  function listing(item){
    mine(item);
    const held=by('mark-as-reserved-button');if(held&&!/^Marquer comme réservé$/i.test(text(held)))throw new Error('L’ancienne annonce est réservée pour un acheteur.');
    const path=[...new Map([...document.querySelectorAll('a[href*="referrer=item-crumbs"]')].map(a=>[a.getAttribute('href'),text(a)])).entries()].filter(([href])=>/^\/catalog\/\d+/.test(href)&&!href.includes('/brand/')).map(x=>x[1]);
    const title=text(document.querySelector('h1'));if(!title||!path.length)throw new Error('Ancienne annonce pas encore chargée.');
    return {item:String(item),title,path,price:text(by('item-price'))};
  }
  function showDrafts(){const e=need(by('closet-seller-filters-draft'),'Ta page d’annonces n’est pas affichée : es-tu connecté au bon compte Vinted ?');if(e.getAttribute('aria-pressed')!=='true')e.click();return true;}
  function drafts(){
    if(by('closet-seller-filters-draft')?.getAttribute('aria-pressed')!=='true')throw new Error('Filtre « Brouillons » non appliqué.');
    const total=[...document.querySelectorAll('h2')].map(e=>text(e).match(/^(\d[\d ]*) articles?$/)?.[1]).find(Boolean);
    const cards=[...document.querySelectorAll('[data-testid^="product-item-id-"][data-testid$="--overlay-link"]')].map(a=>{const item=a.dataset.testid.match(/^product-item-id-(\d+)--/)?.[1];return {item,draft:/^brouillon/i.test(text(by(`product-item-id-${item}--status-text`))),title:(a.querySelector('[title]')?.title||a.title||'').split(/, (?:marque|état|taille): |, \d[\d\s]*(?:,\d+)?\s?€/i)[0]};});
    return {total:Number((total||'0').replace(/ /g,'')),loaded:cards.every(c=>c.draft),items:cards.filter(c=>c.draft&&c.item).map(({item,title})=>({item,title}))};
  }
  // Photos parties vers Vinted : l’aperçu local est remplacé, ou chaque envoi a reçu sa réponse.
  function uploaded(count){
    const shots=[...document.querySelectorAll('[data-testid^="media-select-photo-"] img')];
    return shots.length===count&&(shots.every(i=>/^https:/.test(i.currentSrc||i.src))||performance.getEntriesByType('resource').filter(r=>/^(fetch|xmlhttprequest)$/.test(r.initiatorType)&&/\/photos(\?|$)/.test(r.name)).length>=count);
  }
  function saveDraft(title){
    if(!/^\/items\/new\/?$/.test(location.pathname)||document.getElementById('title')?.value!==title)throw new Error('Le formulaire rempli n’est plus affiché.');
    need(by('upload-form-save-draft-button'),'Bouton « Sauvegarder le brouillon » introuvable.').click();return true;
  }
  const where=()=>location.pathname;
  function askDelete(item){mine(item);if(!visible(by('item-delete-modal')))by('item-delete-button').click();return true;}
  const deleteReady=()=>visible(by('item-delete-confirmation-button'));
  function confirmDelete(item){mine(item);need(by('item-delete-confirmation-button'),'Confirmation de Vinted non affichée.').click();return true;}
  globalThis.LucieRepublish={version:'1',listing,showDrafts,drafts,uploaded,saveDraft,where,askDelete,deleteReady,confirmDelete};
})();
