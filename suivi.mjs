// The tracking sheet on the phone. The last copy opens at once, then it is read again when Google allows it.
import {RANGES,STATES,LISTS,SORTS,plain,parseStock,monthTotals,monthName,since,age,dateOfDay,dayOf,shownPrice,profitOf,incomplete,counts,pick,tasks,quarterDue,quarterName} from './suivi-data.mjs';
import {createGestures} from './suivi-gestes.mjs';
import {createReperes} from './reperes.mjs';
const $=id=>document.getElementById(id),UI=LucieUI,G=window.lucieGoogle,node=UI.node;
const KEYS={sheet:'lucieSheet',stock:'lucieStock',sort:'lucieStockSort',filter:'lucieFiltre',accounts:'lucieComptes'},REMIND='lucieRappel',FRESH=3e5,FIRST=10,STEP=40;
const read=key=>{try{return JSON.parse(localStorage.getItem(key))}catch{return null}},write=(key,value)=>{try{if(value==null)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}};
const euros=UI.euros;
const plural=(n,one,many=one+'s')=>n+' '+(n>1?many:one),days=d=>d===0?'aujourd’hui':plural(d,'jour');
const shortDate=day=>dateOfDay(day).toLocaleDateString('fr-FR',{day:'numeric',month:'short',timeZone:'UTC',...(dateOfDay(day).getUTCFullYear()===new Date().getFullYear()?{}:{year:'numeric'})});
const clock=at=>{const d=new Date(at),time=d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}).replace(':',' h ');return (d.toDateString()===new Date().toDateString()?'à ':'le '+d.toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit'})+' à ')+time};
const nameOf=r=>{const s=[r.brand,r.name].filter(Boolean).join(' · ');return s[0].toUpperCase()+s.slice(1)};
let sheet=read(KEYS.sheet),base=sheet?read(KEYS.stock):null,stock=null,version=0,reading=false,problem=null,pc={paired:false,pc:'Pas relié'};
if(!Array.isArray(base?.rows))base=null;
G.readRanges=(id,ranges=RANGES)=>G.readSheet(encodeURIComponent(id)+'/values:batchGet?'+new URLSearchParams([...ranges.map(r=>['ranges',r]),['valueRenderOption','UNFORMATTED_VALUE'],['dateTimeRenderOption','SERIAL_NUMBER']]));
const reperes=createReperes({G,changed:()=>{delete thumbs.dataset.sign;show(false)}});
const gestures=createGestures({G,reperes,sheet:()=>sheet,stock:()=>stock,euros,shortDate,nameOf,read,write,photograph:n=>photograph(n),viewRepere:x=>viewRepere(x),picture:r=>picture(r),noted:(numbers,on,kind)=>{if(opened&&numbers.includes(opened.n)){opened.done=on;opened.flash=on&&kind==='vente'?performance.now():0;drawArticle()}},changed:()=>{stock=gestures.apply(base);show()},received:(ranges,id)=>{if(id===sheet?.id)keep(ranges)}});
stock=gestures.apply(base);
// « base » is what the sheet said, « stock » adds what still waits on this phone.
function keep(ranges){
  const first=!base;base={...parseStock(ranges),at:Date.now()};stock=gestures.apply(base);version++;problem=null;if(first)mode='stock';
  if(!write(KEYS.stock,base))toast('Plus assez de place pour garder la copie du tableau sur cet iPhone.',true);
}

// ---- Reading the sheet ----
async function refresh(){
  if(!sheet||reading)return;
  reading=true;show();const asked=sheet.id,before=version;
  try{
    const data=await G.readRanges(asked);
    // An answer older than what a gesture has just read again is not worth showing.
    if(asked===sheet?.id&&before===version)keep(data.valueRanges);
  }catch(error){if(asked===sheet?.id)problem=error}
  finally{reading=false;show()}
}
// Asked by a tap: Google may then open its window.
async function reload(){
  try{if(!G.valid())await G.connect();await gestures.sync();await refresh();if(problem)toast(problem.message,true)}catch(error){toast(error.message,true)}
}
function refreshIfOld(){reperes.sync();if(G.valid()&&gestures.pending().some(o=>o.state==='attente'))gestures.sync();else if(sheet&&G.valid()&&document.visibilityState==='visible'&&Date.now()-(base?.at||0)>FRESH)refresh()}
async function choose(){
  try{await G.pickSheet(file=>{
    if(file.id!==sheet?.id&&gestures.pending().length){toast('Termine d’abord les saisies en attente du tableau actuel.',true);return}
    if(file.id!==sheet?.id){base=stock=accounts=null;write(KEYS.stock,null);write(KEYS.accounts,null)}
    sheet={id:file.id,name:file.name||'Tableau'};write(KEYS.sheet,sheet);problem=null;refresh();
  })}catch(error){toast(error.message,true)}
}
function forget(){
  if(gestures.pending().length){toast('Des saisies attendent encore. Envoie-les ou annule-les avant d’effacer la copie.',true);return}
  if(!confirm('Effacer de cet iPhone la copie du tableau et l’historique de tes saisies ? Le tableau et tes photos ne changent pas.'))return;
  gestures.forget();accounts=null;sheet=base=stock=problem=null;for(const key of Object.values(KEYS))write(key,null);list='tous';mode='photos';show();
}

// ---- Articles: the whole stock, or the photos waiting on this phone ----
let mode=stock?'stock':'photos',list=read(KEYS.filter)?.day===dayOf()&&LISTS.some(([k])=>k===read(KEYS.filter).list)?read(KEYS.filter).list:'tous',query='',sort=read(KEYS.sort)||'',limit=FIRST,found=[];
const cards=new Map(),covers=new Map();
const SHAPES={
  haut:'<path d="M30 28l12-8q8 7 16 0l12 8 12 16-11 7-5-6v36H34V45l-5 6-11-7z" fill="currentColor"/>',
  pantalon:'<path d="M32 18h36l5 66H56l-6-44-6 44H27z" fill="currentColor"/>',
  manteau:'<path d="M38 18h24l14 12 8 34-10 3-5-18v37H31V49l-5 18-10-3 8-34z" fill="currentColor"/><path d="M50 20v66" stroke="var(--shot)" stroke-width="3"/>',
  chaussure:'<path d="M18 46l20-8 14 14 26 7q7 3 5 11H18z" fill="currentColor"/><path d="M17 74h67v5H17z" fill="currentColor"/>',
  vetement:'<path d="M50 34v-6a7 7 0 1 1 7-7M50 34L16 62q-5 6 3 6h62q8 0 3-6z" fill="none" stroke="currentColor" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>',
  autre:'<path d="M50 20l28 13v33L50 80 22 66V33z" fill="currentColor"/><path d="M22 33l28 14 28-14M50 47v33" fill="none" stroke="var(--shot)" stroke-width="3"/>'
};
const kinds=new Map(),kindOf=cat=>{let k=kinds.get(cat);if(!k){k=plain(cat);kinds.set(cat,k=Object.hasOwn(SHAPES,k)?k:'autre')}return k};
function picture(r,big=false){
  const box=node('div','stock-shot'),kind=kindOf(r.cat);box.dataset.cat=kind;
  // Fixed drawings above, never built from the content of the sheet.
  box.innerHTML='<svg viewBox="0 0 100 100" aria-hidden="true">'+SHAPES[kind]+'</svg>';box.append(node('span','',r.cat||'Sans photo'));
  cover(r.n,big).then(found=>{
    if(!found){if(big&&!r.twice){const b=node('button','btn small repere-add');b.type='button';b.append(UI.icon('cam',18),node('span','','Photo repère'));b.onclick=()=>shootFor(r.n);box.classList.add('repere-none');box.append(b)}return}
    const {url,repere}=found,im=document.createElement('img');im.alt='';im.decoding='async';im.src=url;box.classList.add('photo-in');box.style.setProperty('--photo','url('+url+')');box.replaceChildren(im);
    if(big&&repere){const b=node('button','repere-open');b.type='button';b.setAttribute('aria-label','Voir la photo repère en grand');b.append(node('span','tile-label','Photo repère'));b.onclick=()=>viewRepere({title:'Photo repère du '+r.n,id:repere,again:()=>shootFor(r.n),remove:()=>reperes.remove(r.n)});box.append(b)}
  });
  return box;
}
// An address found once is kept; a missing photo is looked for again, because it may be taken today.
// A photo of the listing always comes before the small one taken with the purchase.
async function cover(n,big){
  if(!covers.has(n)){
    const blob=await window.articleThumb(n).catch(()=>null);
    if(blob&&!covers.has(n))covers.set(n,URL.createObjectURL(blob));
  }
  if(covers.has(n))return {url:covers.get(n)};
  const repere=await reperes.find(n),url=await reperes.urlOf(repere,big);
  return url?{url,repere}:null;
}
const shootFor=n=>reperes.shoot(file=>reperes.assign(reperes.add(file),n));
// Large enough to read a label, with what can be done about it.
let viewBox=null;
function viewRepere({title,id,again,remove}){
  if(!viewBox){viewBox=node('dialog','sheet repere-view');viewBox.id='repereView';UI.installSheet(viewBox);document.body.append(viewBox)}
  const im=document.createElement('img'),row=node('div','row'),act=(text,kind,icon,run)=>{const b=node('button','btn '+kind);b.type='button';b.append(UI.icon(icon),node('span','',text));if(run)b.onclick=run;return b};
  im.alt=title;reperes.urlOf(id,true).then(url=>{if(url)im.src=url});row.append(act('Supprimer','danger','trash',remove),act('Reprendre','soft','cam',again));
  viewBox.setAttribute('aria-label',title);viewBox.replaceChildren(node('h2','',title),im,row,act('Fermer','quiet','close'));viewBox.showModal();
}
const stateTag=r=>UI.badge(STATES[r.state].kind,STATES[r.state].label,STATES[r.state].icon);
function card(r,today){
  const line=node('article','stockRow'),open=node('button','queueOpen'),label=node('div','stock-label'),top=node('div'),low=node('div'),d=age(r,today),price=shownPrice(r);
  open.type='button';open.setAttribute('aria-label','Article '+r.n+', '+nameOf(r));open.onclick=()=>openArticle(r,'queue',found);
  top.append(node('span','stock-name',nameOf(r)));low.append(UI.numberTag(r.n),stateTag(r));
  // The line runs under the price: the state is always whole, only the days may leave.
  if(d!==null&&r.state!=='pret'&&r.state!=='preparer')low.append(node('small','',days(d)));
  label.append(top,low);
  if(r.sync)label.append(node('small','stock-sync '+r.sync,r.sync==='attente'?'à synchroniser':'saisie à vérifier'));
  if(incomplete(r))label.append(node('small','stock-check','à compléter'));
  if(price!==null){const text=euros(price);top.append(node('strong','stock-price'+(text.length>7?' long':''),text))}line.append(picture(r),label,open);return line;
}
let shotHere=new Set();
function cardOf(r,today){
  const key=r.row+':'+r.n,sign=JSON.stringify(r)+today+reperes.mark(r.n)+(shotHere.has(r.n)?'photo':''),old=cards.get(key);if(old?.sign===sign){old.row=r;return old.line}
  const line=card(r,today);cards.set(key,{sign,line});return line;
}
const chips=new Map(),FRONT=['tous','photos','ligne','encaisser'],ICONS={tous:'box',photos:'img',revoir:'clock',completer:'edit'};
// Every list with its count, the photos of this phone included.
function filters(){const c=counts(stock),waiting=$('queueBadge').hidden?0:Number($('queueBadge').textContent)||0;return [['tous','Tous',c.tous],['photos','Photos',waiting],...LISTS.slice(1).map(([k,label])=>[k,label,c[k]])]}
const isOn=key=>mode==='photos'?key==='photos':key===list;
$('stockFilter').onclick=()=>UI.sheet('Filtrer',filters().filter(([k,,count])=>count||isOn(k)||k==='photos').map(([key,label,count])=>({label:key==='photos'?'Photos sur cet iPhone':label,icon:isOn(key)?'check':ICONS[key]||STATES[key]?.icon,count,on:isOn(key),run:()=>select(key)})));
function drawChips(){
  // In front: the useful ones, and always the one on screen. The others wait behind « Filtrer ».
  const front=filters().filter(([key,,count])=>isOn(key)||key==='tous'||FRONT.includes(key)&&count).sort(([a],[b])=>(b==='tous')-(a==='tous')||(isOn(b)&&!FRONT.includes(b))-(isOn(a)&&!FRONT.includes(a))),box=$('stockChips');
  const shown=front.map(([key,label,count])=>{
    let b=chips.get(key);if(!b){b=node('button');b.type='button';b.onclick=()=>select(key);chips.set(key,b)}
    const text=label+(key==='tous'||key==='photos'&&!count?'':' '+count);if(b.textContent!==text)b.textContent=text;b.setAttribute('aria-pressed',String(isOn(key)));return b;
  });
  if(shown.length!==box.children.length||shown.some((b,i)=>box.children[i]!==b))box.replaceChildren(...shown);
}
function drawList(){
  const today=dayOf(),box=$('stockList');shotHere=new Set(window.phoneNumbers?.().photos);found=pick(stock,{list,query,sort,today});
  const shown=found.slice(0,limit).map(r=>cardOf(r,today)),kept=new Set(shown);
  for(const el of [...box.children])if(!kept.has(el))el.remove();
  shown.forEach((el,i)=>{if(box.children[i]!==el)box.insertBefore(el,box.children[i]||null)});
  const chosen=SORTS.find(([k])=>k===sort);
  $('stockCount').textContent=found.length?(query||chosen?plural(found.length,'article')+(chosen?' · '+chosen[1].toLowerCase():''):''):query?'Aucun article ne correspond à « '+query.trim()+' ».':'Aucun article dans cette liste.';
  $('stockCount').hidden=!$('stockCount').textContent;
  const due=list==='encaisser'&&!query?found.filter(gestures.cashable):[],holes=list==='completer'&&!query?found.filter(gestures.fixable):[];
  $('stockCash').hidden=due.length<2&&!holes.length;$('stockCash').textContent=holes.length?'Compléter une fiche après l’autre':'Encaisser plusieurs ventes';$('stockCash').onclick=()=>holes.length?gestures.complete(holes):gestures.cash(due);
  // One screen answers the tap at once, the next cards follow after it is painted.
  if(limit===FIRST&&found.length>FIRST)requestAnimationFrame(()=>setTimeout(()=>{if(limit===FIRST){limit=STEP;drawList();lookAgain()}}));
}
function drawArticles(){
  if($('queuePanel').hidden)return;
  const on=!!stock&&mode==='stock';
  $('stockTop').hidden=!stock;$('stockZone').hidden=!on;$('photoZone').hidden=on;$('searchToggle').hidden=!!stock&&on;$('stockSearch').hidden=!on;
  if(!stock)return;
  drawChips();if(on)drawList();
}
function select(key,keepSearch=true,remember=true){
  mode=key==='photos'?'photos':'stock';if(mode==='stock'){list=key;if(remember)write(KEYS.filter,{list,day:dayOf()})}
  if(!keepSearch){query='';$('stockSearch').value=''}
  limit=FIRST;drawArticles();window.scrollTo(0,0);chips.get(key)?.scrollIntoView({block:'nearest',inline:'center'});
}
// From the home screen: the whole stock, with the keyboard ready in the same tap.
$('homeSearch').onclick=()=>{select('tous',false,false);studioNavigate('queue');$('stockSearch').focus({preventScroll:true})};
$('stockSearch').oninput=()=>{query=$('stockSearch').value;limit=FIRST;drawList()};
$('stockSearch').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
const ending=new IntersectionObserver(([e])=>{if(e.isIntersecting&&stock&&mode==='stock'&&limit>FIRST&&limit<found.length&&e.target.getBoundingClientRect().top<innerHeight+900){limit+=STEP;drawList();lookAgain()}},{rootMargin:'900px'});
// The browser only tells when the end of the list comes in or goes out. After each batch it is asked again, or a quick scroll would leave the list stuck.
const lookAgain=()=>{ending.unobserve($('stockMore'));ending.observe($('stockMore'))};
lookAgain();
window.stockMenu=()=>{
  if(!stock||mode!=='stock')return false;
  UI.sheet('Articles',[...[['','Ordre habituel'],...SORTS].map(([key,label])=>({label,icon:key===sort?'check':'list',run:()=>{sort=key;write(KEYS.sort,sort||null);limit=FIRST;drawList();window.scrollTo(0,0)}})),
    {label:'Relire le tableau',icon:'rot',run:reload},{label:'Ouvrir le tableau',icon:'sheet',href:sheetLink()}]);
  return true;
};
// The home screen and the capture keep opening the photos of this phone.
const showPhotos=window.showArticles;window.showArticles=kind=>{showPhotos(kind);if(stock)select('photos')};

// ---- One article ----
const sheetLink=r=>'https://docs.google.com/spreadsheets/d/'+encodeURIComponent(sheet.id)+'/edit'+(r?.row?'#gid=708878175&range=A'+r.row:'');
let opened=null,backTo=0,from='queue';
window.openStockArticle=n=>{const r=stock?.rows.find(x=>x.n===n);if(r)openArticle(r);else toast('Le n° '+n+' n’est plus dans le tableau.',true)};
// Opened from a list, the record keeps that list as it was: a noted sale does not change the order under the finger.
function openArticle(r,origin='queue',rows=null){backTo=window.scrollY;from=origin;opened={row:r.row,n:r.n,rows:rows?.length>1?rows.map(({row,n})=>({row,n})):null,at:rows?rows.findIndex(x=>x.n===r.n&&x.row===r.row):0};drawArticle();studioNavigate('article')}
const rowOfList=x=>stock?.rows.find(r=>r.n===x.n&&r.row===x.row)||stock?.rows.find(r=>r.n===x.n);
function neighbour(d){for(let at=opened.at+d;opened.rows?.[at];at+=d)if(rowOfList(opened.rows[at]))return at;return -1}
function stepArticle(d){const at=neighbour(d);if(at<0)return;opened={...opened,...opened.rows[at],at,done:false,flash:0,moved:true};drawArticle();window.scrollTo(0,0)}
// An accepted offer: the record of the article, with the sale ready at the price of the offer.
window.stockOffer=n=>{const r=stock?.rows.find(x=>x.n===Number(n));return r?{name:nameOf(r),repost:gestures.repostable(r)?()=>gestures.repost(r):null,published:price=>gestures.noteRepost(r,price),picture:()=>picture(r),open:()=>openArticle(r,'offers'),sold:['encaisser','encaisse','retour'].includes(r.state),sell:gestures.sellable(r)?price=>{openArticle(r,'offers');gestures.sell(r,price)}:null}:null};
function closeArticle(){
  const last=opened;opened=null;studioNavigate(from);window.scrollTo(0,backTo);
  // After several articles, the list comes back on the last one seen, when it is still there.
  if(last?.moved)cards.get(last.row+':'+last.n)?.line.scrollIntoView({block:'center'});
}
function pair(name,value,kind=''){const line=node('div','pair '+kind);line.append(node('dt','',name),node('dd','',value));return line}
function drawArticle(){
  if(!opened)return;
  const r=stock?.rows.find(x=>x.n===opened.n&&x.row===opened.row)||stock?.rows.find(x=>x.n===opened.n);if(!r)return closeArticle();
  const head=node('div','view-head'),back=node('button','icon-btn'),name=node('h1'),title=node('div','article-title'),line=node('div'),d=age(r),price=shownPrice(r),s=STATES[r.state];
  back.type='button';back.setAttribute('aria-label','Retour à la liste');back.append(UI.icon('back'));back.onclick=closeArticle;name.append(UI.numberTag(r.n));head.append(back,name);
  const before=neighbour(-1),after=neighbour(1);
  if(opened.rows){
    const nav=node('div','article-nav'),place=node('span'),step=(icon,label,d,at)=>{const b=node('button','icon-btn');b.type='button';b.disabled=at<0;b.setAttribute('aria-label',label);b.append(UI.icon(icon));b.onclick=()=>stepArticle(d);return b};
    place.append(String(opened.at+1),node('i','',' sur '),String(opened.rows.length));nav.append(step('back','Article précédent',-1,before),place,step('next','Article suivant',1,after));head.append(nav);
  }
  if(price!==null)line.append(node('strong','article-price',euros(price)));line.append(stateTag(r));
  if(d!==null)line.append(node('small','',r.state==='ligne'?'depuis '+(d?days(d):'aujourd’hui'):s.from.toLowerCase()+(d?' il y a ':' ')+days(d)));
  title.append(node('h2','',nameOf(r)),line);
  // Back in stock, or withdrawn: the first listing date stays in the sheet, but the article is no longer online.
  const listed=!!(r.vinted||r.ebay||r.sold);
  const steps=node('ol','steps');
  // A sale just noted fills its step. A redraw during the movement goes on from where it was.
  const since=opened.flash?performance.now()-opened.flash:1e3;if(since<280){steps.classList.add('flash');steps.style.setProperty('--since',-Math.round(since)+'ms')}
  for(const [label,day,done] of [['Acheté',r.bought,true],['En ligne',listed&&r.online,listed&&(!!r.online||!!r.vinted||!!r.ebay)],['Vendu',r.soldAt,!!r.soldAt||r.sale!==undefined],['Encaissé',r.paidAt,!!r.paidAt]]){
    const li=node('li',done?'done':''),dot=node('span','step-dot');if(done)dot.append(UI.icon('check',15));li.append(dot,node('strong','',label),node('small','',day?shortDate(day):''));if(label==='Vendu')li.classList.add('sold');li.setAttribute('aria-label',label+' : '+(done?day?shortDate(day):'fait':'pas encore'));steps.append(li);
  }
  // What must be looked at comes before the details of the purchase.
  const facts=node('dl','facts'),alerts=node('dl','facts alerts'),profit=profitOf(r),fact=(label,value,kind,box=facts)=>{if(value!==undefined&&value!==null&&value!=='')box.append(pair(label,value,kind))};
  if(incomplete(r))fact('À compléter',r.twice?'Ce numéro est sur deux lignes du tableau':r.state==='inconnu'?'Statut du tableau non reconnu : '+(r.status||'vide'):r.check.replace(/^à vérifier\s*:\s*/i,''),'warn',alerts);
  if(r.back&&r.back!=='Aucun')fact('Retour',r.back,'warn',alerts);
  fact('Coût d’achat',r.cost!==undefined?euros(r.cost):null);
  if(r.sale!==undefined&&r.price!==undefined&&r.price!==r.sale)fact('Prix annoncé',euros(r.price));
  fact(r.sale!==undefined?'Bénéfice':'Bénéfice prévu',profit===null?null:euros(profit),profit<0?'warn':'');
  if(r.refund)fact('Remboursé',euros(r.refund),'warn');
  fact('Taille',r.size);fact('État',r.cond);fact('Catégorie',r.cat);fact('Acheté à',r.place);fact('Vendu sur',r.site);fact('Lot',r.lot);fact('Notes',r.notes);
  const bar=node('div','action-bar'),action=(text,icon,run)=>{const b=node('button','btn primary');b.type='button';b.append(UI.icon(icon),node('span','',text));b.onclick=run;return b},next=gestures.mainAction(r),others=gestures.others(r);
  if(r.state==='preparer')bar.append(action('Photographier','cam',()=>photograph(r.n)));
  else if(next)bar.append(action(...next));
  else{const open=node('a','btn primary');open.href=sheetLink(r);open.target='_blank';open.rel='noopener';open.append(UI.icon('sheet'),node('span','','Ouvrir dans le tableau'));bar.append(open)}
  // Something was just noted: the next article of the list becomes the main button.
  if(opened.done&&after>=0){bar.classList.add('two');bar.firstChild.classList.replace('primary','soft');const go=node('button','btn primary');go.type='button';go.append(node('span','','Article suivant'),UI.icon('next'));go.onclick=()=>stepArticle(1);bar.append(go)}
  const more=node('button','icon-btn');more.type='button';more.setAttribute('aria-label','Autres actions');more.append(UI.icon('more'));head.append(more);
  more.onclick=()=>UI.sheet('Article '+r.n,[...others,{label:'Ouvrir dans le tableau',icon:'sheet',href:sheetLink(r)}]);
  const waiting=gestures.notice(r.n);
  $('articlePanel').replaceChildren(...[head,waiting,picture(r,true),title,steps,alerts.childElementCount&&alerts,gestures.repostBox(r),gestures.boxes(r),node('h3','','Achat et détails'),facts,bar].filter(Boolean));
}
function photograph(n){
  if(photos.length&&number()!==n){toast('Termine d’abord la capture du n° '+(number()||'en cours')+'.',true);studioNavigate('capture');return}
  const fresh=!photos.length;if(fresh){set('article',n);renderPhotos();refreshCapture()}
  studioNavigate('capture');if(fresh)$('takePhoto').click();
}
// Before the first photo: the next articles to prepare, one tap from the camera.
let prepareSign='';
function drawToPrepare(){
  const box=$('toPrepare');if($('step0').hidden)return;
  const mine=new Set(window.phoneNumbers?.().photos),rows=stock&&!photos.length?stock.rows.filter(r=>r.state==='preparer'&&!r.twice&&!mine.has(r.n)).sort((a,b)=>a.n-b.n):[];
  const ask=!!rows.length&&!number(),bar=$('captureBar'),shoot=$('takePhoto');box.hidden=!rows.length;$('step0').classList.toggle('choosing',!!rows.length);
  if(ask){shoot.className='btn soft';$('takePhotoText').textContent='Un autre numéro'}
  const was=bar.classList.contains('ask');bar.classList.toggle('ask',ask);if(was&&!ask)window.captureHint?.();
  const shown=rows.slice(0,6),sign=rows.length+JSON.stringify(shown.map(r=>[r.n,nameOf(r),r.cat,r.size,reperes.mark(r.n)]));if(sign===prepareSign)return;prepareSign=sign;if(!rows.length){box.replaceChildren();return}
  const list=node('div');
  for(const r of shown){const b=node('button','prepare-row'),text=node('span','home-text'),cam=node('span','prepare-cam');b.type='button';b.setAttribute('aria-label','Photographier le '+r.n+', '+nameOf(r));text.append(UI.numberTag(r.n),node('strong','stock-name',nameOf(r)));cam.append(UI.icon('cam'));b.append(picture(r),text,cam);b.onclick=()=>photograph(r.n);list.append(b)}
  box.replaceChildren(node('h2','','Lequel photographies-tu ?'),node('p','mini',plural(rows.length,'article')+' à préparer. Touche celui que tu as en main.'),list);
  if(rows.length>shown.length){const all=node('button','btn soft wide','Voir les '+rows.length+' articles');all.type='button';all.onclick=()=>{select('preparer',false,false);studioNavigate('queue')};box.append(all)}
}
const refreshCapture=()=>$('article').dispatchEvent(new Event('input'));
// While taking photos: is this really the article in hand?
window.showStockHint=()=>{
  drawToPrepare();
  const box=$('stockHint'),n=stock&&number(),r=n&&stock.rows.find(x=>x.n===n);box.hidden=!r;if(!r)return;
  const late=['encaisser','encaisse','retour'].includes(r.state),text=nameOf(r)+(r.size?' · '+r.size:'')+(late?' · '+STATES[r.state].label.toLowerCase()+', vérifie le numéro':'');
  box.className=late?'notice':'mini';if(box.textContent!==text)box.textContent=text;
};

// ---- Home: money first, then five things to do at most ----
// The name of the tile, then the sentence of the first task, for one and for several.
const HOME={retry:['À reprendre','article à reprendre','articles à reprendre'],offers:['Offres à valider','offre à valider','offres à valider'],declare:['Chiffre d’affaires à déclarer'],encaisser:['À encaisser','vente à encaisser','ventes à encaisser'],todo:['À envoyer','article à envoyer','articles à envoyer'],
  retour:['Retours à suivre','retour à suivre','retours à suivre'],pret:['Prêts à publier','article prêt à publier','articles prêts à publier'],revoir:['Annonces à revoir','annonce à revoir','annonces à revoir'],completer:['Fiches à compléter','fiche à compléter','fiches à compléter']};
const thumbs=node('span','home-thumbs');thumbs.setAttribute('aria-hidden','true');
// The first task is a large card with its photos, the others are tiles.
function arrange(rows){
  const [first]=rows;
  for(const [key,[name,one,many]] of Object.entries(HOME)){
    const el=rowOf(key),count=Number(el.querySelector('.home-count').textContent),title=el.querySelector('.home-text strong'),text=el===first&&one?plural(count,one,many):name;
    if(title.textContent!==text)title.textContent=text;el.classList.toggle('first',el===first);el.classList.toggle('wide',el===rows.at(-1)&&rows.length>1&&rows.length%2===0);
  }
  const key=first?.dataset.stock,shown=key?pick(stock,{list:key}).slice(0,4):[],sign=shown.map(r=>r.n+r.cat).join();
  if(!shown.length){thumbs.remove();return}
  if(thumbs.parentElement!==first)first.append(thumbs);
  if(thumbs.dataset.sign!==sign){thumbs.dataset.sign=sign;thumbs.replaceChildren(...shown.map(r=>picture(r)))}
}
UI.tint=dark=>{const view=document.body.dataset.view;return view==='home'&&stock?dark?'#153a34':'#12443d':!dark&&['queue','article'].includes(view)?'#ffffff':''};
const rowOf=key=>document.querySelector('[data-stock='+key+'],[data-home='+key+']');
window.homeStock=()=>{
  const on=!!stock;$('homePanel').classList.toggle('linked',on);UI.applyTheme();
  $('homeMoney').hidden=$('homeTitle').hidden=!on;document.querySelector('[data-home=today]').hidden=on;document.querySelector('.home-links').hidden=on;$('homeSheet').hidden=!!sheet;$('homeSearch').hidden=!on;$('homeNote').hidden=!on;$('homeSync').hidden=!sheet;$('homeCalm').hidden=true;
  if(sheet)drawSync();
  if(!on){arrange([]);for(const el of document.querySelectorAll('[data-stock]'))el.hidden=true;document.querySelector('[data-home=todo]').hidden=document.querySelector('[data-home=offers]').hidden=false;return}
  const month=monthTotals(stock),now=new Date(),t=tasks(stock);
  $('homeMoney').onclick=openAccounts;
  const due=quarterDue(now),remind=read(REMIND),late=due&&remind?.on&&!remind.done?.includes(due.year+'-'+due.quarter),declare=rowOf('declare');
  declare.querySelector('.home-count').textContent=late?'1':'0';if(late)declare.querySelector('small').textContent=quarterName(due.quarter)+' '+due.year+', au plus tard le '+due.end.toLocaleDateString('fr-FR',{day:'numeric',month:'long'});declare.onclick=()=>openAccounts(due);
  $('homeMoneyTitle').textContent='Encaissé en '+monthName(now.getMonth());
  $('homeMoneyNet').textContent=month?euros(month.net):'—';$('homeMoneyNet').classList.toggle('long',$('homeMoneyNet').textContent.length>7);
  $('homeMoneyMargin').textContent=month?month.margin===null?'':euros(Math.round(month.margin))+' de marge après frais':'Le bilan du tableau est réglé sur '+(stock.balance?.year||'une autre année')+'. Change l’année dans Bilan mensuel.';
  const put=(key,count,text)=>{const el=rowOf(key);el.querySelector('.home-count').textContent=count;if(text!==undefined)el.querySelector('small').textContent=text};
  put('encaisser',t.encaisser.count,euros(t.encaisser.total)+(t.encaisser.oldest?', la plus ancienne a '+days(t.encaisser.oldest):''));
  put('retour',t.retour.count,(t.retour.count>1?'Articles ':'Article ')+t.retour.numbers.slice(0,3).join(', ').replace(/, (\d+)$/,t.retour.count>3?', $1…':' et $1'));
  put('pret',t.pret.count);put('revoir',t.revoir.count,'En ligne depuis '+(stock.delay.vinted===stock.delay.ebay?stock.delay.vinted+' jours ou plus':'plus longtemps que prévu'));put('completer',t.completer.count,'Une information manque dans le tableau');
  document.querySelector('[data-home=ready]').hidden=true;
  const order=['retry','offers','declare','encaisser','todo','retour','pret','revoir','completer'];let room=5;
  for(const key of order){const el=rowOf(key);el.hidden=el.querySelector('.home-count').textContent==='0'||room<1;if(!el.hidden)room--}
  // Same order on screen as in this list, without touching rows already in place.
  let previous=$('homeTitle');for(const key of order){const el=rowOf(key);if(previous.nextElementSibling!==el)previous.after(el);previous=el}
  $('homeCalm').hidden=room<5;arrange(order.map(rowOf).filter(el=>!el.hidden));
};
const trial=()=>/test|essai|copie/i.test(sheet?.name||'');
function drawSync(){
  const waiting=gestures.pending(),wrong=waiting.filter(o=>o.state!=='attente').length,again=!G.valid(),today=Number($('homeToday').textContent);
  $('homeSyncText').textContent=reading?'Lecture du tableau…':wrong?plural(wrong,'saisie')+' à vérifier':waiting.length?plural(waiting.length,'saisie')+' à synchroniser':problem&&!problem.session?problem.message:stock?(trial()?'Copie d’essai lue ':'Tableau lu ')+clock(stock.at)+(today?' · '+plural(today,'article photographié','articles photographiés')+' aujourd’hui':''):'Tableau pas encore lu';
  $('homeSyncDo').textContent=reading?'':wrong?'Voir':problem&&(problem.access||problem.disabled)?'Réparer':again?'Reconnecter':'Relire';$('homeSync').classList.toggle('trouble',!!wrong||!!problem&&!problem.session&&!reading);
}
for(const b of document.querySelectorAll('[data-stock]'))b.onclick=()=>{select(b.dataset.stock,false);studioNavigate('queue')};
$('homeSync').onclick=()=>{if(gestures.pending().some(o=>o.state!=='attente')||problem?.access||problem?.disabled)studioNavigate('settings');else reload()};
$('homeNote').onclick=gestures.menu;$('homeDrafts').onclick=()=>studioNavigate('offers');
$('homeSheet').onclick=()=>studioNavigate('settings');

// ---- Published on the PC: one tap to note it in the sheet ----
let published=[];
window.addEventListener('lucie-publications',e=>{published=e.detail;drawPublished()});
function drawPublished(){
  const waiting=$('homeDrafts'),drafts=window.lucieDrafts?.waiting()||[];waiting.hidden=!drafts.length;
  if(drafts.length)waiting.querySelector('.home-text strong').textContent=(drafts.length>1?drafts.length+' brouillons à publier : n° ':'Brouillon à publier : n° ')+drafts.slice(0,4).map(d=>d.n).join(', ')+(drafts.length>4?'…':'');
  const box=$('homePublished');box.hidden=true;if(!stock||!published.length)return;
  const known=published.map(p=>({...p,day:dayOf(new Date(p.at)),r:stock.rows.find(r=>r.n===p.n)})),news=known.filter(p=>p.r&&gestures.toNote(p.r,p.day));
  // Sold since, or already noted in the sheet read after the publication: nothing left to ask.
  const done=known.filter(p=>!news.includes(p)&&!p.r?.sync&&base.at>p.at);if(done.length)window.forgetPublications?.(done.map(p=>p.n));
  if(!news.length)return;
  box.hidden=false;const button=(text,kind,run)=>{const b=node('button','btn small '+kind,text);b.type='button';b.onclick=run;return b},list=node('div');
  for(const p of news.slice(0,5)){
    const line=node('div','cash-line'),text=node('span','home-text');text.append(node('strong','',nameOf(p.r)),node('small','',(p.r.onVinted?'Republié':'Publié')+' sur le PC '+clock(p.at)));
    const no=button('Non','quiet',()=>window.forgetPublications([p.n])),yes=button('Noter','soft',()=>gestures.noteOnline([p]));yes.setAttribute('aria-label','Noter le '+p.n+' en ligne');no.setAttribute('aria-label','Ne pas noter le '+p.n);line.append(UI.numberTag(p.n),text,no,yes);list.append(line);
  }
  const ready=news.filter(p=>p.r.price!==undefined);
  box.replaceChildren(node('h2','',news.length>1?'Noter ces '+news.length+' annonces en ligne ?':'Noter le '+news[0].n+' en ligne ?'),list);if(ready.length>1)box.append(button(ready.length===news.length?'Tout noter':'Noter les '+ready.length+' qui ont un prix','soft wide',()=>gestures.noteOnline(ready)));
}

// ---- Accounts: loaded only when they are opened ----
let accounts=null;
async function openAccounts(due){
  studioNavigate('comptes');
  try{
    if(!accounts){
      const {createAccounts}=await import('./comptes.mjs');
      accounts=createAccounts({G,sheet:()=>sheet,base:()=>base,waiting:()=>gestures.pending().length,euros:v=>euros(v,true),plural,clock,nameOf,read,write,key:KEYS.accounts,remind:REMIND,reading:()=>reading,reload,back:()=>studioNavigate('home'),openArticle:r=>openArticle(r,'comptes'),openList:list=>{select(list,false);studioNavigate('queue')}});
    }
    accounts.open(due?.quarter?due:null);
  }catch(error){toast('Les comptes ne se sont pas ouverts. Réessaie avec Internet.',true);console.error(error)}
}

// ---- Connections: one line each, with the button that repairs it ----
function drawLinks(){
  if($('settingsPanel').hidden)return;
  const line=(icon,name,text,good,action,run)=>{
    const li=node('li'),label=node('span','home-text'),b=node('button','btn soft small',action);b.type='button';b.setAttribute('aria-label',action+' : '+name);b.onclick=run;
    const state=node('small',good?'':'late');state.append(UI.icon(good?'check':'warn',15),node('span','',text));label.append(node('strong','',name),state);li.append(UI.icon(icon,24),label,b);return li;
  };
  const on=G.valid(),until=new Date(G.expires()).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}).replace(':',' h ');
  $('linkList').replaceChildren(
    line('drive','Google',on?'Connecté jusqu’à '+until:G.known()?'À reconnecter, Google limite à une heure':'Pas connecté',on,on?'Renouveler':G.known()?'Reconnecter':'Connecter',()=>window.connectGoogle()),
    line('sheet','Tableau de suivi',!sheet?'Pas encore choisi':reading?'Lecture…':problem?problem.message:stock?sheet.name+', lu '+clock(stock.at):sheet.name+', pas encore lu',!!stock&&!problem,!sheet||problem?.access?'Choisir':'Relire',!sheet||problem?.access?choose:reload),
    line('img','Dossier des photos',G.folder()||($('driveParent').value?'Dossier choisi':'Mon Drive'),true,'Changer',()=>$('drivePick').click()),
    line('pc','PC',pc.pc==='Pas relié'?'Pas relié':'PC '+pc.pc.toLowerCase(),pc.reachable===true,pc.paired?'Voir':'Relier',()=>studioNavigate('offers')));
  const kept=reperes.summary();
  if(kept.count){
    const size=kept.size<1e6?'moins de 1 Mo':'environ '+Math.round(kept.size/1e6)+' Mo',late=kept.pending;
    $('linkList').append(line('cam','Photos repères',late&&kept.trouble||(late?plural(late,'photo')+' à ranger dans Drive':plural(kept.count,'photo')+' dans Drive, '+size),!late,late?on?'Réessayer':'Reconnecter':'Ouvrir',()=>{if(!late){if(kept.link)window.open(kept.link,'_blank','noopener')}else if(on)reperes.sync(true);else window.connectGoogle()}));
  }
  const help=$('linkHelp');help.replaceChildren();
  const link=(text,api)=>{const a=node('a','',text);a.href='https://console.cloud.google.com/apis/library/'+api+'.googleapis.com'+(/^\d+$/.test(G.project())?'?project='+G.project():'');a.target='_blank';a.rel='noopener';return a};
  if(!sheet||problem?.disabled)help.append('Lucie ne remplit ce tableau que lorsque tu notes une vente, un encaissement, un achat, une dépense ou un retour. Si Google refuse, active une seule fois ',link('Google Picker API','picker'),' et ',link('Google Sheets API','sheets'),'.');
  else{
    const change=node('button','btn quiet small','Changer de tableau'),clear=node('button','btn quiet small danger','Effacer la copie');change.type=clear.type='button';change.onclick=choose;clear.onclick=forget;help.append(change,clear);
  }
}

// ---- One place that redraws what is on screen ----
// « buy » false: a photo that is ready must not close the keyboard of the purchase being typed.
function show(buy=true){UI.applyTheme();window.homeHint?.();drawPublished();drawArticles();if(!$('articlePanel').hidden)drawArticle();drawLinks();if(buy)gestures.drawBuy();if(!$('accountsPanel').hidden)accounts?.draw();if(!$('settingsPanel').hidden)gestures.drawHistory($('gestureLog'));window.showStockHint()}
let wasValid=G.valid();
window.googleChanged=()=>{const now=G.valid();if(now&&!wasValid)refreshIfOld();wasValid=now;show()};
window.addEventListener('lucie-offers',e=>{pc=e.detail;drawLinks()});
// The PC moved on with a draft: the open article and the home screen say so.
window.addEventListener('lucie-brouillons',()=>{if(!$('articlePanel').hidden)drawArticle();drawPublished()});
// Coming back to a screen, a photo taken meanwhile may replace a drawing.
window.addEventListener('lucie-view',()=>{delete thumbs.dataset.sign;show();refreshIfOld()});
// A number corrected, an article saved or removed: the photo kept for these numbers is no longer the right one.
window.photosMoved=numbers=>{for(const n of numbers){covers.delete(n);for(const key of cards.keys())if(key.endsWith(':'+n))cards.delete(key)}delete thumbs.dataset.sign;show(false)};
document.addEventListener('visibilitychange',refreshIfOld);
// The « Photos » count follows the badge of the tab.
new MutationObserver(()=>{if(stock&&!$('queuePanel').hidden)drawChips()}).observe($('queueBadge'),{childList:true,attributes:true});
window.lucieStock={refresh,choose};
show();refreshIfOld();
