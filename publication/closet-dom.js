/* Lecture de la page des annonces de Kevin. Seul clic : le filtre « Actifs », qui change l’affichage et rien d’autre.
   Tous les repères de la page sont ici, relevés le 30/12/2026 ; l’interprétation est dans online.mjs. */
(() => {
  if(globalThis.LucieCloset?.version==='1')return;
  const by=(id,root=document)=>root.querySelector(`[data-testid="${id}"]`);
  const text=e=>e?.textContent.replace(/\s+/g,' ').trim()||'';
  const filter=()=>{const e=by('closet-seller-filters-active');if(!e)throw new Error('Ta page d’annonces n’est pas affichée : es-tu connecté au bon compte Vinted ?');return e;};
  // Sur sa propre annonce seulement, Vinted propose « Marquer comme vendu » ou « réservé ».
  function seller(){
    if(!/^\/items\/\d+/.test(location.pathname)||!by('mark-as-sold-button')&&!by('mark-as-reserved-button'))throw new Error('Cette annonce n’est pas à toi, ou n’est pas chargée.');
    const ids=new Set([...document.querySelectorAll('a[href^="/member/"]')].map(a=>a.getAttribute('href').match(/^\/member\/(\d+)(?:-[^/?]*)?$/)?.[1]).filter(Boolean));
    if(ids.size!==1)throw new Error('Profil Vinted non reconnu.');return [...ids][0];
  }
  function active(){const e=filter();if(e.getAttribute('aria-pressed')!=='true')e.click();return true;}
  function read(){
    if(filter().getAttribute('aria-pressed')!=='true')throw new Error('Filtre « Actifs » non appliqué.');
    const total=[...document.querySelectorAll('h2')].map(e=>text(e).match(/^(\d[\d ]*) articles?$/)?.[1]).find(Boolean);
    if(!total)throw new Error('Nombre d’annonces introuvable.');
    const items=[...document.querySelectorAll('[data-testid^="product-item-id-"][data-testid$="--overlay-link"]')].map(a=>{
      const item=a.dataset.testid.match(/^product-item-id-(\d+)--/)?.[1];
      return {item,label:text({textContent:a.querySelector('[title]')?.title||''}),price:text(by(`product-item-id-${item}--price-text`)),status:text(by(`product-item-id-${item}--status-text`))};
    }).filter(x=>x.item);
    return {total:Number(total.replace(/ /g,'')),items};
  }
  // Vinted charge la suite quand ce repère entre à l’écran ; aller tout en bas le dépasse et ne charge rien.
  function more(){
    const end=by('infinite-scroll');if(!end)return false;
    scrollTo(0,Math.max(0,end.getBoundingClientRect().top+scrollY-innerHeight*3));setTimeout(()=>end.scrollIntoView({block:'center'}),400);return true;
  }
  globalThis.LucieCloset={version:'1',seller,active,read,more};
})();
