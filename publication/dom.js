/* Isolated content world. Only visible form controls; no cookies, internal state or private API. */
(() => {
  if(globalThis.LucieRepost?.version==='0.7') return;
  const photos = () => [...document.querySelectorAll('[data-testid^="media-select-photo-"] img')];
  const fields = () => ['title','description','price'].map(id=>document.getElementById(id));
  // The new-listing form only: tells the panel when it can be filled.
  const ready=()=>/^\/items\/new\/?$/.test(location.pathname)&&fields().every(Boolean);
  function capture() {
    if(!/^\/items\/\d+(?:-[^/]+)?\/edit\/?$/.test(location.pathname))throw new Error('Ouvre d’abord « Modifier » sur une de tes annonces.');
    const [title,description,price]=fields();
    if(!title||!description||!price)throw new Error('Formulaire non chargé. Attends son affichage complet.');
    const details={};
    for(const id of ['category','brand','size','condition','color','material']) {
      const e=document.getElementById(id);
      if(e&&!e.hasAttribute('data-placeholder'))details[id]=selected(id);
    }
    details.package=document.querySelector('input[id^="package_type_selector_"]:checked')?.id||'';
    return {source:location.href,title:title.value,description:description.value,price:price.value,details,
      photoURLs:photos().map(e=>e.currentSrc||e.src)};
  }
  function setValue(e,value) {
    const proto=e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto,'value').set.call(e,value);
    e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));
  }
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  // « Levi’s », « Levi's » et « Levis » désignent la même marque.
  const normal=value=>String(value||'').normalize('NFKC').replace(/['’`]/g,'').replace(/\s+/g,' ').trim().toLocaleLowerCase('fr');
  const visible=e=>Boolean(e&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden');
  const selected=id=>{const e=document.getElementById(id);return (e?.tagName==='INPUT'?e.value:e?.querySelector('[data-testid$="--value"]')?.textContent)?.trim()||'';};
  // Formulaire relevé le 02/01/2027 : chaque champ est un <input> en lecture seule, sa liste porte le même repère terminé par « -content ».
  const FIELDS=['category','brand','size','condition','color','material'];
  const panel=id=>{const mark=document.getElementById(id)?.dataset?.testid;return mark?.endsWith('-input')?document.querySelector(`[data-testid="${mark.replace(/-input$/,'-content')}"]`):null;};
  const label=e=>e.querySelector('.web_ui__Cell__title')?.textContent||e.getAttribute('aria-label')||e.textContent;
  // Couleur et matière acceptent plusieurs choix, séparés par une virgule.
  const MANY=new Set(['color','material']),parts=value=>String(value||'').split(',').map(x=>normal(x.replace(/^\s*\d+\s*%\s*/,''))).filter(Boolean);
  const agrees=(id,actual,wanted)=>MANY.has(id)?parts(actual).sort().join()===parts(wanted).sort().join():normal(actual)===normal(wanted)||id==='size'&&waist(wanted)!==''&&normal(actual).startsWith(waist(wanted)+' ');
  // « W33 L34 » ou « 33x34 » : Vinted range les jeans par tour de taille, « W33 | FR 42 ».
  const waist=value=>{const m=/^w\s*(\d{2})\b|^(\d{2})\s*[x/]\s*\d{2}$/.exec(normal(value));return m?'w'+(m[1]||m[2]):'';};
  const MENUS='[role="dialog"], [role="listbox"], [role="menu"], [data-state="open"][data-radix-popper-content-wrapper]';
  // Panels already on the page before Lucie started, such as a cookie notice, are never touched.
  let foreign=new Set(),missed={};
  const menus=()=>[...new Set([...document.querySelectorAll(MENUS),...FIELDS.map(panel).filter(Boolean)])].filter(e=>visible(e)&&!foreign.has(e));
  // A menu left open would hide the next fields: close it, whatever way this form accepts.
  async function closeMenus(control){
    const escape=target=>{for(const type of ['keydown','keyup'])target?.dispatchEvent(new KeyboardEvent(type,{key:'Escape',code:'Escape',keyCode:27,bubbles:true,cancelable:true}));};
    const ways=[()=>escape(menus()[0]),()=>escape(control),()=>{for(const type of ['pointerdown','mousedown','pointerup','mouseup','click'])document.body.dispatchEvent(new MouseEvent(type,{bubbles:true}));},()=>{if(control?.getAttribute('aria-expanded')==='true')control.click();}];
    for(const close of ways){if(!menus().length)return true;close();await pause(150);}
    return !menus().length;
  }
  async function choose(id,value,more=false){
    const control=document.getElementById(id);
    if(!value||!visible(control))return false;
    if(agrees(id,selected(id),value))return true;
    const stuck=new Set(more?[]:menus());
    if(control.getAttribute('aria-expanded')!=='true'&&!(more&&menus().length))control.click();
    if(MANY.has(id)&&document.getElementById(id).tagName==='INPUT')return chooseMany(id,value);
    let candidates=[];
    for(let i=0;i<20;i++){
      const scopes=menus().filter(e=>!stuck.has(e));
      candidates=[...new Set(scopes.flatMap(scope=>[...scope.querySelectorAll('[role="option"], [role="menuitem"], [role="radio"], [role="checkbox"], [role="button"], label, button')]))].filter(e=>visible(e)&&!e.disabled&&agrees(id==='category'?'':id,label(e),value));
      // Nested wrappers can describe the same choice; only an unambiguous actionable item is used.
      candidates=candidates.filter(e=>!candidates.some(other=>other!==e&&e.contains(other)));
      if(candidates.length)break;
      // Une marque hors de la courte liste proposée se cherche par son nom.
      if(i===3&&id==='brand'){const search=panel(id)?.querySelector('input[id$="-search-input"]');if(search)setValue(search,value);}
      await pause(150);
    }
    if(candidates.length!==1){missed[id]=value;return false;}
    candidates[0].click();await pause(300);return true;
  }
  async function chooseMany(id,value){
    const wanted=new Set(parts(value)),boxes=()=>[...(panel(id)?.querySelectorAll('[role="checkbox"]')||[])],on=e=>e.getAttribute('aria-checked')==='true';
    for(let i=0;i<12&&!boxes().length;i++)await pause(150);
    // Vinted peut proposer un choix de lui-même : ce qui n’est pas voulu est décoché d’abord, le nombre de choix étant limité.
    for(const add of [false,true])for(const name of boxes().map(label)){
      const box=boxes().find(e=>label(e)===name),want=wanted.has(normal(name));
      if(box&&want===add&&on(box)!==want){box.click();await pause(200);}
    }
    const ok=agrees(id,selected(id),value);if(!ok)missed[id]=value;return ok;
  }
  async function fillDetails(details={}){
    const path=(details.categoryPath||'').split('>').map(x=>x.trim()).filter(Boolean);
    if(path.length>1){for(const [i,value] of path.entries()){if(!await choose('category',value,i>0))break;}await closeMenus(document.getElementById('category'));}
    // Category changes can recreate all dependent controls: resolve each again.
    for(const id of ['brand','size','condition','color','material']){
      if(!visible(document.getElementById(id)))continue;
      if(await choose(id,details[id]))await pause(200);
      // Not found, or a list with several choices: the menu stays open. Never let it stop the next fields.
      await closeMenus(document.getElementById(id));
    }
    const packs={'Petit':'1','Moyen':'2','Grand':'3','Volumineux et lourd':'8'};
    const pack=details.package||'',suffix=packs[pack]||(/^package_type_selector_(1|2|3|8)$/.test(pack)?pack.split('_').at(-1):'');
    if(suffix){const radio=document.getElementById('package_type_selector_'+suffix);if(radio&&!radio.checked){const label=document.querySelector('label[for="'+radio.id+'"]');if(visible(label))label.click();else if(visible(radio))radio.click();}}
  }
  function assess(data,existing=0){
    const [title,description,price]=fields();
    const money=x=>Number(String(x).replace(/[€\s\u00a0\u202f]/g,'').replace(',','.'));
    const checks=[
      {label:'Titre',ok:title?.value===data.title,message:'texte '+(title?.value===data.title?'confirmé':'différent')},
      {label:'Description',ok:description?.value===data.description,message:'texte '+(description?.value===data.description?'confirmé':'différent')},
      {label:'Prix',ok:money(price?.value)===money(data.price),message:price?.value||'absent'}
    ];
    const loaded=photos().filter(e=>e.complete&&e.naturalWidth>0).length,expected=data.photos?.length||0;
    const uploadError=[...document.querySelectorAll('[role="alert"]')].some(e=>visible(e)&&/photo|image|chargement|envoi/i.test(e.textContent));
    checks.push({label:'Photos',ok:!uploadError&&!existing&&loaded===expected&&expected>0,message:`${loaded}/${expected} aperçu(s) chargé(s)`+(existing?' — photos déjà présentes, identité non vérifiée':' — contrôler aussi le statut d’envoi Vinted')});
    for(const [id,label] of Object.entries({category:'Catégorie',brand:'Marque',size:'Taille',condition:'État',color:'Couleur',material:'Matière'})){
      const wanted=data.details?.[id]||(id==='category'?data.details?.categoryPath?.split('>').at(-1)?.trim():'');
      if(!document.getElementById(id)&&!wanted)continue;
      const actual=selected(id);
      checks.push({label,ok:Boolean(wanted)&&agrees(id,actual,wanted),message:actual?(wanted&&agrees(id,actual,wanted)?actual+' confirmé':actual+' — à vérifier'):missed[id]?`« ${missed[id]} » introuvable dans la liste de Vinted`:wanted?`« ${wanted} » à choisir dans Vinted`:'absente de la fiche, à choisir dans Vinted'});
    }
    const pack=document.querySelector('input[id^="package_type_selector_"]:checked')?.id||'';
    const wanted=data.details?.package||'',packages={'Petit':'package_type_selector_1','Moyen':'package_type_selector_2','Grand':'package_type_selector_3','Volumineux et lourd':'package_type_selector_8'};
    checks.push({label:'Colis',ok:Boolean(wanted)&&pack===(packages[wanted]||wanted),message:pack?'sélection à contrôler'+(wanted&&pack===(packages[wanted]||wanted)?' — confirmé':''):'à sélectionner'});
    return {checks,complete:checks.every(c=>c.ok)};
  }
  async function fill(data) {
    if(!/^\/items\/new\/?$/.test(location.pathname))throw new Error('Préremplissage autorisé uniquement sur une nouvelle annonce /items/new.');
    const [title,description,price]=fields();
    if(!title||!description||!price)throw new Error('Le nouveau formulaire n’est pas encore chargé. Réessaie après son affichage.');
    if(!data.overwrite && (title.value.trim()||description.value.trim()||/[1-9]/.test(price.value)))throw new Error('Ce formulaire contient déjà du texte. Vérifie-le ou autorise explicitement le remplacement.');
    // Validate photos before touching fields; retain any photos already on the form.
    const existing=photos().length;
    const input=document.querySelector('input[type="file"][name="photos"]');
    if(data.photos?.length&&!existing&&!input)throw new Error('Champ photo introuvable. Aucun champ modifié.');
    let dt;
    if(data.photos?.length&&!existing) {
      dt=new DataTransfer();
      for(const p of data.photos) {
        const match=/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(p.data);
        if(!match)throw new Error('Format photo invalide.');
        const raw=atob(match[2]);const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
        dt.items.add(new File([bytes],p.name,{type:match[1]}));
      }
    }
    foreign=new Set();missed={};
    if(menus().some(e=>e.getAttribute('role')!=='dialog')){menus()[0].dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await pause(150);}
    foreign=new Set(menus());
    setValue(title,data.title);setValue(description,data.description);setValue(price,data.price.replace('.',','));
    if(dt) {input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));}
    await fillDetails(data.details);
    // Wait for rendered image previews, not merely the file-input assignment.
    for(let i=0;i<60&&!existing;i++){
      if(photos().filter(e=>e.complete&&e.naturalWidth>0).length===(data.photos?.length||0))break;
      await pause(500);
    }
    return assess(data,existing);
  }
  globalThis.LucieRepost={version:'0.7',ready,capture,fill,assess};
})();
