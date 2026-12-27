'use strict';
// Icônes, thème et menus communs à l’appli iPhone et à l’extension : les deux copies doivent rester identiques.
(root => {
  const PATHS={
    home:'<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
    cam:'<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.6"/>',
    box:'<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
    offer:'<path d="M12 20S4 15 4 9.2A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 8 2.2C20 15 12 20 12 20z"/>',
    gear:'<circle cx="12" cy="12" r="2.8"/><path d="M18.4 10.4L20.9 10.7L20.9 13.3L18.4 13.6L17.6 15.4L19.2 17.3L17.3 19.2L15.4 17.6L13.6 18.4L13.3 20.9L10.7 20.9L10.4 18.4L8.6 17.6L6.7 19.2L4.8 17.3L6.4 15.4L5.6 13.6L3.1 13.3L3.1 10.7L5.6 10.4L6.4 8.6L4.8 6.7L6.7 4.8L8.6 6.4L10.4 5.6L10.7 3.1L13.3 3.1L13.6 5.6L15.4 6.4L17.3 4.8L19.2 6.7L17.6 8.6z"/>',
    next:'<path d="M9 5l7 7-7 7"/>',
    back:'<path d="M15 5l-7 7 7 7"/>',
    down:'<path d="M6 9l6 6 6-6"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    minus:'<path d="M5 12h14"/>',
    img:'<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 16l5-5 4 4 2-2 5 5"/><circle cx="15.5" cy="9.5" r="1.2"/>',
    check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    warn:'<path d="M12 4l9 16H3zM12 10v4M12 17v.5"/>',
    search:'<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L20 20"/>',
    more:'<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3"/>',
    up:'<path d="M12 19V6M6 11l6-6 6 6"/>',
    pause:'<path d="M9 6v12M15 6v12"/>',
    rot:'<path d="M19 12a7 7 0 1 1-2-5l2 2M19 4v5h-5"/>',
    star:'<path d="M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.700l5.6-.7z"/>',
    trash:'<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
    list:'<path d="M5 7l1.5 1.500L9 6M5 15l1.5 1.500L9 14M12 7.500h7M12 15.500h7"/>',
    pc:'<rect x="3" y="5" width="18" height="11" rx="1.5"/><path d="M9 20h6M12 16v4"/>',
    tag:'<path d="M4 12l8-8h7v7l-8 8z"/><circle cx="15.5" cy="8.5" r="1.3"/>',
    clock:'<circle cx="12" cy="12" r="8"/><path d="M12 8v4.500l3 2"/>',
    close:'<path d="M6 6l12 12M18 6L6 18"/>',
    edit:'<path d="M5 19l1-4L16 5l3 3L9 18z"/>',
    drive:'<path d="M9 4h6l6 11-3 5H6l-3-5z"/><path d="M9 4l6 11h6M15 4L6 20M3 15h12"/>',
    copy:'<rect x="8" y="8" width="11" height="12" rx="2"/><path d="M5 16V6a2 2 0 0 1 2-2h8"/>',
    euro:'<path d="M17 6.500a7 7 0 1 0 0 11M4 10.500h9M4 13.500h8"/>',
    filter:'<path d="M4 7h16M7 12h10M10 17h4"/>',
    sheet:'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 15h16M10 4v16"/>'
  };
  const NS='http://www.w3.org/2000/svg';
  // Dessins fixes ci-dessus, jamais construits à partir du contenu d’un article.
  function icon(name,size=22){
    const svg=document.createElementNS(NS,'svg');
    for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:size,height:size,fill:'none',stroke:'currentColor','stroke-width':1.9,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
    svg.setAttribute('class','icon');svg.innerHTML=PATHS[name]||'';return svg;
  }
  // <span data-icon="gear"></span> dans la page devient le dessin correspondant.
  function installIcons(within=document){for(const el of within.querySelectorAll('[data-icon]')){el.replaceWith(icon(el.dataset.icon,Number(el.dataset.size)||22))}}
  const node=(tag,className,text)=>{const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n};
  // L’étiquette de l’article : « Article » reste lu par VoiceOver, seul le numéro est affiché.
  function numberTag(number,label='Article '){const tag=node('strong','numtag'),hidden=node('span','sr-only',label);tag.append(hidden,String(number));return tag}
  function badge(kind,text,name){const b=node('span','state');b.dataset.kind=kind;if(name)b.append(icon(name,15));b.append(node('span','',text));return b}
  // Une seule écriture des montants : « 12 € » s’il est rond, « 9,50 € » sinon, toujours deux décimales avec « cents ».
  function euros(value,cents=false){const v=Math.round(value*100)/100,digits=cents||!Number.isInteger(v)?2:0;return v.toLocaleString('fr-FR',{minimumFractionDigits:digits,maximumFractionDigits:digits})+'\u00a0€'}
  // ---- Thème : celui de l’appareil, sauf choix contraire ----
  const media=root.matchMedia?.('(prefers-color-scheme: dark)');
  const theme=()=>{try{const t=localStorage.getItem('lucieTheme');if(t)return t;const old=localStorage.getItem('lucieDark');return old==='1'?'dark':old==='0'?'light':'auto'}catch{return 'auto'}};
  function applyTheme(){
    const choice=theme(),dark=choice==='dark'||choice==='auto'&&!!media?.matches;
    document.documentElement.classList.toggle('dark',dark);
    document.querySelector('meta[name=theme-color]')?.setAttribute('content',root.LucieUI?.tint?.(dark)||(dark?'#0e1816':'#f2f5f3'));
  }
  function setTheme(choice){try{localStorage.setItem('lucieTheme',choice)}catch{}applyTheme()}
  media?.addEventListener?.('change',applyTheme);
  // ---- Menus en feuille : un tap dehors ou sur un choix referme ----
  function installSheet(dialog){
    dialog.addEventListener('click',e=>{if(e.target===dialog||e.target.closest('button,a'))dialog.close()},true);
  }
  let sheetBox=null;
  function sheet(title,items){
    if(!sheetBox){sheetBox=node('dialog','sheet');sheetBox.id='sheet';installSheet(sheetBox);document.body.append(sheetBox)}
    sheetBox.setAttribute('aria-label',title);
    sheetBox.replaceChildren(node('h2','',title),...items.filter(Boolean).map(item=>{
      const el=node(item.href?'a':'button','sheet-item'+(item.danger?' danger':''));
      if(item.href){el.href=item.href;el.target='_blank';el.rel='noopener'}else{el.type='button';el.disabled=!!item.disabled;el.onclick=item.run}
      if(item.icon)el.append(icon(item.icon,21));el.append(node('span','',item.label));
      if(item.count!==undefined)el.append(node('strong','sheet-count',String(item.count)));if(item.on)el.setAttribute('aria-current','true');return el;
    }),Object.assign(node('button','sheet-item quiet','Fermer'),{type:'button'}));
    sheetBox.showModal();
  }
  root.LucieUI={icon,installIcons,node,numberTag,badge,euros,tint:null,theme,setTheme,applyTheme,sheet,installSheet};
  applyTheme();
})(globalThis);
