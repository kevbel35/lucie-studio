/* Lecture seule de la messagerie affichée par Vinted. Aucun clic, aucune saisie, ni cookies ni API interne.
   Tous les repères de la page sont ici ; l’interprétation est dans inbox.mjs. */
(() => {
  if(globalThis.LucieInbox?.version==='2')return;
  const by=(id,root=document)=>root.querySelector(`[data-testid="${id}"]`);
  const text=e=>e?.textContent.replace(/\s+/g,' ').trim()||'';
  // Date exacte « 22/12/2026 07:16:03 », portée par l’infobulle de la date relative.
  const DATE=/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/;
  const time=root=>[...root.querySelectorAll('[title]')].map(e=>e.getAttribute('title')).find(t=>DATE.test(t))||'';
  const need=(e,message)=>{if(!e)throw new Error(message);return e;};

  // Compteur de l’en-tête : lisible sans ouvrir la messagerie, qui marque la dernière conversation comme lue.
  function unread(){return {label:need(by('header-conversations-button'),'Messagerie Vinted introuvable : es-tu connecté ?').getAttribute('aria-label')||''};}

  function notifications(){
    if(location.pathname!=='/member/notifications')throw new Error('Ouvre la page des notifications Vinted.');
    const items=[...document.querySelectorAll('[data-testid="user-notification-item"]')];
    if(!items.length)throw new Error('Aucune notification affichée : page non chargée ou modifiée.');
    return items.map(e=>({href:(e.closest('a')||e.querySelector('a'))?.getAttribute('href')||'',text:text(by('user-notification-item--content',e)?.firstElementChild),time:time(e)}));
  }

  function conversations(){
    const list=need(by('conversation-list'),'Liste des conversations non chargée ou modifiée.');
    // Le motif écarte les publicités, qui portent un autre identifiant.
    return [...list.querySelectorAll('[data-testid^="inbox-list-item-"]')].flatMap(e=>{
      const id=e.dataset.testid.match(/^inbox-list-item-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/)?.[1];
      return id?[{id,text:text(by('inbox-list-item-description',e)),status:text(by('inbox-list-item-order-status',e)),support:Boolean(by('moderator-badge-icon',e)),time:time(e)}]:[];
    });
  }

  function conversation(){
    const id=location.pathname.match(/^\/inbox\/([0-9a-f-]{36})\/?$/)?.[1];
    if(!id)throw new Error('Ouvre une conversation Vinted.');
    const content=need(by('conversation-content'),'Conversation non chargée ou modifiée.'),events=[];
    let at='',author='',offer=null;
    const start=(from,e)=>{offer={type:'offer',from,price:text(e),listed:'',status:'',open:false,time:at};events.push(offer);};
    // La page est une suite à plat : une date vaut pour tout ce qui la suit, un état pour l’offre qui le précède.
    for(const e of content.querySelectorAll('[data-testid],[title]')){
      const title=e.getAttribute('title')||'';if(DATE.test(title))at=title;
      switch(e.dataset.testid){
        case 'offer-request-current-price-label':start('buyer',e);break;
        case 'offer-current-price-label':start('kevin',e);break;
        case 'offer-request-original-price-label':case 'offer-original-price-label':if(offer)offer.listed=text(e);break;
        case 'offer-status-title':if(offer)offer.status=text(e);break;
        // Seule une offre à laquelle Kevin peut encore répondre porte le bouton « Accepter l’offre ».
        case 'offer-message-accept-button':if(offer)offer.open=true;break;
        // « Supprimer » n’existe que sur les messages de Kevin, « Signaler » que sur ceux de l’acheteur.
        case 'delete-option':author='kevin';break;
        case 'report-option':author='buyer';break;
        case 'conversation-message':events.push({type:'message',from:author,text:text(e),time:at});author='';offer=null;break;
        case 'conversation-message--status-message':events.push({type:'status',text:text(e.querySelector('[role="status"]')),time:at});offer=null;break;
      }
    }
    return {id,buyerHref:by('user-photo-container',content)?.getAttribute('href')||'',itemHref:by('hero-message')?.getAttribute('href')||'',price:text(by('hero-message-price')),events};
  }

  // Prix demandé sur la page d’une annonce. Le total « Frais Vinted inclus », affiché juste après, n’est jamais retenu.
  function listing(){
    const item=location.pathname.match(/^\/items\/(\d+)/)?.[1];
    if(!item)throw new Error('Page de l’annonce non affichée.');
    const title=need(document.querySelector('h1'),'Annonce non chargée, ou retirée de Vinted.');
    const own=text(by('item-price'));if(own)return {item,price:own};
    // Sans repère connu : le montant placé juste avant ce total. Aucun autre montant n’est deviné.
    const FEES=/^(frais vinted inclus|(inclut la )?protection acheteurs( incluse)?)$/i,PRICE=/^\d[\d\s]*(,\d{1,2})?\s?€$/;
    const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),amounts=[];
    for(let n;(n=walk.nextNode());){
      const t=n.data.replace(/\s+/g,' ').trim();
      if(PRICE.test(t)&&(title.compareDocumentPosition(n)&Node.DOCUMENT_POSITION_FOLLOWING)&&!n.parentElement.closest('s,del'))amounts.push(t);
      else if(FEES.test(t)){if(amounts.length===2)return {item,price:amounts[0]};break;}
    }
    throw new Error('Prix de l’annonce introuvable sur la page.');
  }
  globalThis.LucieInbox={version:'2',unread,notifications,conversations,conversation,listing};
})();
