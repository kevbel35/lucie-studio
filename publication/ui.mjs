// UI helpers only: never delete a saved article, photo or Drive file.
export function clearField(field){
  if(field.readOnly||field.disabled||field.type==='file'||field.type==='checkbox')return false;
  field.value='';
  field.dispatchEvent(new Event('input',{bubbles:true}));
  field.dispatchEvent(new Event('change',{bubbles:true}));
  field.focus();return true;
}
export function installFieldActions(doc=document){
  for(const field of doc.querySelectorAll('input:not([type="file"]):not([type="checkbox"]):not([readonly]), textarea')){
    if(field.closest('.field-action'))continue;
    const name=field.getAttribute('aria-label')||field.closest('label')?.firstChild?.textContent?.trim()||field.placeholder||'ce champ';
    const wrapper=doc.createElement('span');wrapper.className='field-action'+(field.tagName==='TEXTAREA'?' multiline':'');
    field.before(wrapper);wrapper.append(field);
    const button=doc.createElement('button');button.type='button';button.className='clear-field';
    button.setAttribute('aria-label','Vider : '+name);button.title='Vider : '+name;
    // Fixed local SVG, never constructed from article content.
    button.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    button.onclick=event=>{event.preventDefault();event.stopPropagation();clearField(field);};wrapper.append(button);
  }
}
if(typeof document!=='undefined')installFieldActions();
const copy=typeof document!=='undefined'&&document.getElementById('copyRedirect');
if(copy)copy.onclick=async()=>{
  const field=document.getElementById('googleRedirect');
  try{await navigator.clipboard.writeText(field.value);copy.textContent='Copié ✓';setTimeout(()=>copy.textContent='Copier l’adresse de retour',2000);}
  catch{field.focus();field.select();copy.textContent='Ctrl+C pour copier';}
};
