/* Fenêtre « Faire une offre » d’une conversation Vinted, et case du message. Seul fichier de la messagerie qui clique ou saisit.
   Ni cookies ni API interne. `submit` ne clique qu’une fois et revérifie le prix juste avant. */
(() => {
  if(globalThis.LucieOffer?.version==='2')return;
  const by=(id,root=document)=>root.querySelector(`[data-testid="${id}"]`);
  const need=(e,message)=>{if(!e)throw new Error(message);return e;};
  const usable=(e,message)=>{need(e,message);if(e.disabled||e.getAttribute('aria-disabled')==='true')throw new Error(message);return e;};
  const input=()=>by('offer-price-field--input',need(by('offer-modal'),'Fenêtre d’offre non ouverte.'));

  function open(){if(!by('offer-modal'))usable(by('make-offer-button'),'Vinted ne permet pas de faire une offre ici.').click();return true;}
  function fill(price){
    const field=need(input(),'Case du prix introuvable.');
    // Vinted suit la saisie avec React : passer par le vrai setter, puis prévenir la page.
    field.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,price.toFixed(2));
    field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}));return true;
  }
  function filled(price){if(Number(input()?.value)!==price)throw new Error('Le prix saisi n’est pas resté dans la case.');usable(by('offer-submit-button',by('offer-modal')),'Bouton d’envoi indisponible.');return true;}
  function submit({price,path}){
    if(location.pathname!==path)throw new Error('La conversation a changé.');
    filled(price);by('offer-submit-button',by('offer-modal')).click();return true;
  }
  const composer=()=>need(by('composer--input'),'Case du message introuvable.');
  function write(text){
    const field=composer();if(field.value&&field.value!==text)throw new Error('Un brouillon est déjà dans la case du message.');
    field.focus();Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,text);field.dispatchEvent(new Event('input',{bubbles:true}));return true;
  }
  function say({text,path}){
    if(location.pathname!==path)throw new Error('La conversation a changé.');
    const field=composer();if(field.value!==text)throw new Error('Le message n’est pas resté dans la case.');
    usable(by('composer')?.querySelector('button[aria-label="Envoyer un message"]'),'Bouton d’envoi du message introuvable.').click();return true;
  }
  globalThis.LucieOffer={version:'2',open,fill,filled,submit,write,say};
})();
