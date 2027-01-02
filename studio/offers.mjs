// Offers prepared by the extension on the PC. The phone only accepts or ignores one: it never sets a price, a text or a recipient.
import {SEND_HOURS,sendingNow,MESSAGE_TYPES,chosenDay,dateOf,depositDays,messageText,messageType,QUEUED} from './offer-messages.mjs';
import {createRelay,newID,readPairing} from './relay-client.mjs';
const $=id=>document.getElementById(id),panel=$('offersPanel'),state=$('offersState'),UI=LucieUI;
const el=(tag,text,className)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;};
const EVERY=15000,EVERY_READING=5000,READ_WAIT=16*6e4,SEND_WAIT=16*6e4,EVERY_HOME=60000,EVERY_LIVE=60000,FOLLOW_EVERY=3e5,PC_SILENT=90000,ANSWER_KEPT=864e5,KEYS={config:'lucieRelay',token:'lucieRelayToken',sent:'lucieRelaySent',message:'lucieRelayMessage',published:'luciePublications'};
const read=key=>{try{return JSON.parse(localStorage.getItem(key))}catch{return null}},write=(key,value)=>{if(value==null)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify(value))};
const memory={get:async()=>read(KEYS.token),set:async value=>write(KEYS.token,value)};
const euros=n=>UI.euros(Number(n)),clock=at=>new Date(at).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const LABELS={approved:'Validée. Pas encore envoyée sur Vinted.',cancelled:'Ignorée.',sending:'Envoi en cours…',sent:'Envoyée sur Vinted.',uncertain:'À vérifier sur Vinted.',failed:'Non envoyée.',expired:'Expirée.'};

const form=el('form');form.id='offersForm';form.hidden=true;
form.innerHTML='<p class="mini">Sur le PC, ouvre l’extension Lucie, touche la roue dentée, puis « Relier mon iPhone », et copie le code de liaison.</p><label>Code de liaison<input id="offersCode" autocomplete="off" autocapitalize="none" spellcheck="false" required></label><label>Adresse e-mail Firebase<input id="offersMail" type="email" autocomplete="username" required></label><label>Mot de passe Firebase<input id="offersPassword" type="password" autocomplete="current-password" required></label><p class="mini">Le mot de passe n’est pas enregistré dans Lucie.</p><button class="btn primary">Relier cet iPhone</button>';
const list=el('div');list.id='offersList';
const tools=el('dialog',undefined,'sheet');tools.id='offersTools';tools.setAttribute('aria-label','Actions sur les offres');
tools.innerHTML='<h2>Offres</h2><button class="sheet-item" id="offersRefresh" type="button"><span data-icon="rot"></span>Actualiser l’affichage</button><button class="sheet-item" id="offersLeave" type="button"><span data-icon="close"></span>Oublier la liaison sur cet iPhone</button><button class="sheet-item danger" id="offersStop" type="button"><span data-icon="pause"></span>Tout arrêter</button><button class="sheet-item quiet" type="button">Fermer</button>';
const hours=el('p',`Lucie envoie les offres entre ${SEND_HOURS.start} h et ${SEND_HOURS.end} h. Reviens à partir de ${SEND_HOURS.start} h pour les envoyer.`,'mini');hours.id='offersHours';hours.hidden=true;
const others=el('details',undefined,'more');others.id='offersOthers';others.hidden=true;others.append(el('summary'),el('ul'));
const checks=el('details',undefined,'more');checks.id='offersChecks';checks.hidden=true;checks.append(el('summary'),el('ul'));
const links=el('section');links.id='offersLinks';links.hidden=true;links.append(el('h2','Annonces à relier'),el('p','Choisis l’article de ton suivi qui correspond. Lucie s’en souvient ensuite.','mini'),el('div'));
const picker=el('details',undefined,'more');picker.id='offersMessage';picker.hidden=true;
picker.innerHTML='<summary><span id="offersSummary"></span></summary><label>Message envoyé après l’offre<select id="offersType"></select></label><label id="offersDayRow">Dépôt des colis<select id="offersDay"></select></label><p class="muted" id="offersPreview" role="status"></p>';
// What waits for a decision first, then the message, then what is only to be read.
const drafts=el('section');drafts.id='offersDrafts';drafts.hidden=true;
$('offersReadState').after(form,drafts,hours,list,links,picker,checks,others,tools);UI.installIcons(tools);UI.installSheet(tools);$('offersMore').onclick=()=>tools.showModal();
const option=(value,text)=>{const o=el('option',text);o.value=value;return o};
let message=read(KEYS.message)||{type:'',day:null};
$('offersType').replaceChildren(option('','Comme sur le PC'),...MESSAGE_TYPES.map(t=>option(t.id,t.label)));
function showMessage(){
  $('offersType').value=message.type;$('offersDayRow').hidden=!messageType(message.type)?.day;
  $('offersDay').replaceChildren(...depositDays().map(d=>option(d.day,d.label)));$('offersDay').value=chosenDay(message);
  const kind=messageType(message.type),day=kind?.day&&depositDays().find(d=>d.day===chosenDay(message));$('offersSummary').textContent='Message : '+(kind?kind.label:'comme sur le PC')+(day?' · dépôt '+day.label.toLowerCase():'');
  const said=message.type?messageText(message):null;$('offersPreview').textContent=!said?'Le réglage choisi dans l’extension s’applique.':said.ok?said.text||'L’offre part sans message.':said.reason;
}
$('offersType').onchange=$('offersDay').onchange=()=>{message={type:$('offersType').value,day:$('offersDay').value||null,on:dateOf()};write(KEYS.message,message);showMessage()};
showMessage();

let relay=null,timer=null,running=false,stream=null,live=false,soon=null,again=false,home=!$('homePanel').hidden,visible=home||!panel.hidden,data=null;
// Offer or « stop » → the order sent from this phone, until the PC answers.
let sent=read(KEYS.sent)||{};
const remember=()=>write(KEYS.sent,sent);

let cardsShown='';
function layout(){const on=Boolean(relay);form.hidden=on;$('offersMore').hidden=!on;list.hidden=!on;picker.hidden=!on;$('offersReading').hidden=$('offersReadState').hidden=!on;if(!on){drafts.hidden=hours.hidden=links.hidden=checks.hidden=others.hidden=true;list.replaceChildren();cardsShown='';state.textContent='Relie cet iPhone à ton PC pour valider les offres à distance.'}tell()}
// The home screen and the tab badge only need the count and the state of the PC.
function tell(){
  const seen=data?.status?.seenAt,reachable=!!seen&&Date.now()-seen<PC_SILENT,waiting=relay&&data?Object.entries(data.offers).filter(([ref,o])=>o.state==='prepared'&&(!sent[ref]||data.results[sent[ref].id]?.state==='refuse')).map(([,o])=>o.number):[];
  window.dispatchEvent(new CustomEvent('lucie-offers',{detail:{pending:waiting.length,paired:!!relay,reachable,pc:!relay?'Pas relié':!data?'Vérification…':reachable?'Joignable':'Injoignable',text:!relay?'iPhone pas encore relié au PC':waiting.length?'N° '+waiting.slice(0,3).join(', ')+(waiting.length>3?'…':''):'Aucune pour le moment'}}));
}
const reachable=()=>!!data?.status?.seenAt&&Date.now()-data.status.seenAt<PC_SILENT;
const chosen=()=>message.type?{message:message.type,...(messageType(message.type).day&&chosenDay(message)?{day:chosenDay(message)}:{})}:{};
// The buyer says yes on Vinted: the owner notes the sale here, at the price of the offer. Lucie does not read the answer.
function accepted(offer){
  const r=window.stockOffer?.(offer.number);if(!r)return [];
  const row=el('div',undefined,'row'),button=(text,kind,run)=>{const b=el('button',text,kind);b.type='button';b.setAttribute('aria-label',text+' : article '+offer.number);b.onclick=run;return b};
  row.append(button('Voir la fiche','btn',r.open));if(r.sell)row.append(button('Acceptée, noter la vente','btn primary',()=>r.sell(offer.price)));
  return r.sold?[el('p','Vente déjà notée dans ton tableau.'),row]:[row];
}
// What is decided comes first: the article, the price offered, what is left. The rest is small, below.
function card(ref,offer){
  const box=el('article',undefined,'offer'),order=sent[ref],answer=order&&data.results[order.id],r=window.stockOffer?.(offer.number),shot=r?.picture();
  const top=el('div',undefined,'offer-top'),text=el('div'),price=el('p',euros(offer.price)+' ','price'),small=el('p',undefined,'who'),closed=['cancelled','expired','failed'].includes(offer.state);
  price.append(el('s',euros(offer.shown)));text.append(el('strong',offer.name||'Article','offer-name'),price);
  if(typeof offer.profit==='number'&&!closed)text.append(el('p','Il te reste '+euros(offer.profit),'left'));
  if(shot&&!closed)top.append(shot);top.append(text);small.append(UI.numberTag(offer.number));
  if(offer.who||offer.favAt)small.append(el('span',(offer.who||'Pseudo non lu')+(offer.favAt?' · favori du '+clock(offer.favAt):'')));
  box.append(top,small);box.classList.toggle('closed',closed);
  if(offer.title&&!closed)box.append(el('p','Annonce : '+offer.title,'mini'));
  if(order&&!answer&&['prepared','approved'].includes(offer.state)){box.append(el('p','Demande envoyée à '+clock(order.at)+'. En attente du PC…','said'));return box}
  const approved=offer.state==='approved';
  if(!approved&&offer.state!=='prepared'){box.append(el('p',(LABELS[offer.state]||offer.state)+(offer.note?' '+offer.note:''),'said'));if(offer.state==='sent')box.append(...accepted(offer));return box}
  const queued=approved&&!!offer.note?.startsWith(QUEUED);
  if(queued)box.append(el('p',offer.note,'said'));
  else if(approved&&offer.note)box.append(el('p','Pas envoyée : '+offer.note,'said'));
  else if(approved&&order?.action==='partir'&&answer?.state==='ok'&&Date.now()-order.at<SEND_WAIT){box.append(el('p','Le PC envoie l’offre sur Vinted…','said'));return box}
  else if(approved)box.append(el('p',LABELS.approved,'said'));
  if(answer?.state==='refuse')box.append(el('p','Refusé par le PC : '+(answer.reason||'raison inconnue'),'said'));
  if(!approved&&offer.note)box.append(el('p',offer.note,'said'));
  const row=el('div',undefined,'row');
  for(const [text,action,kind] of queued?[['Annuler','ignorer','btn']]:[...(approved?[]:[['Ignorer','ignorer','btn']]),['Envoyer','partir','btn primary']]){const b=el('button',text,kind);b.type='button';b.setAttribute('aria-label',text+' : article '+offer.number+(action==='partir'?' à '+euros(offer.price):''));if(action==='partir')b.disabled=!sendingNow()||!reachable();
    b.onclick=()=>{if(action==='partir'&&!confirm(`Envoyer l’offre à ${euros(offer.price)}${offer.who?' à '+offer.who:''} sur Vinted ? Elle part à son tour, ${SEND_HOURS.gap} minutes au moins après la précédente.`))return;send(ref,{action,offer:ref,...(action==='partir'?{price:offer.price,...(approved?{}:chosen())}:{})},b)};row.append(b)}
  box.append(row);return box;
}
// Reading Vinted happens on the PC. The phone asks, then waits for the report that carries its own request.
function reading(){
  const order=sent.lire,answer=order&&data.results[order.id],r=data.reading;if(!order)return null;
  if(answer?.state==='refuse')return {done:true,text:answer.reason||'Refusé par le PC.'};
  if(r&&(r.order===order.id||r.at>order.at+12e4))return {done:true};
  if(Date.now()-order.at>READ_WAIT)return {done:true,text:'La lecture n’a pas abouti. Relance-la.'};
  return {done:false,text:answer?'Le PC lit tes favoris sur Vinted…':'Lecture demandée. En attente du PC…'};
}
function report(r){
  if(!r)return 'Aucune lecture connue. Touche le bouton pour chercher les nouveaux favoris.';
  if(r.state!=='ok')return 'Lecture du '+clock(r.at)+' ratée : '+(r.reason||'raison inconnue');
  const parts=[r.ready+' à valider'];for(const [n,text] of [[r.unlinked,'à relier'],[r.waiting,'trop récents'],[r.old,'de plus de 3 jours, non repris'],[r.unreadable,'illisibles']])if(n)parts.push(n+' '+text);
  return 'Favoris lus le '+clock(r.at)+' : '+parts.join(', ')+'.';
}
// Rebuilt only when something changed: a refresh must not close the picker under the finger.
let linksShown='';
function showLinks(rows){
  rows=rows.map(o=>({...o,order:sent[o.ref]?.id,answer:sent[o.ref]&&data.results[sent[o.ref].id]})).filter(o=>o.answer?.state!=='ok');
  const articles=Object.entries(data.articles||{}).filter(([,a])=>a),shown=JSON.stringify([rows,articles]);
  links.hidden=!rows.length||!articles.length;if(shown===linksShown)return;linksShown=shown;
  links.querySelector('div').replaceChildren(...rows.map(o=>{
    const box=el('article',undefined,'offer');box.append(el('strong',o.title));if(o.who)box.append(el('p','Favori de '+o.who,'mini'));if(o.why&&!/^À relier/.test(o.why))box.append(el('p','⚠ '+o.why,'mini'));
    if(o.order&&!o.answer){box.append(el('p','Demande envoyée. En attente du PC…'));return box}
    if(o.answer)box.append(el('p','Refusé par le PC : '+(o.answer.reason||'raison inconnue')));
    const best=(o.best||'').split(',').filter(n=>articles.some(([number])=>number===n)),select=el('select'),line=([number,a])=>option(number,number+' · '+a.name),group=(label,items)=>{const g=el('optgroup');g.label=label;g.append(...items);return g};
    select.setAttribute('aria-label','Article correspondant à '+o.title);select.append(option('','Choisis l’article…'));
    if(best.length)select.append(group('Les plus proches',best.map(n=>line(articles.find(([number])=>number===n)))));
    select.append(group('Tous les articles en vente',articles.filter(([n])=>!best.includes(n)).map(line)));
    const b=el('button','Relier','btn primary');b.type='button';b.disabled=true;b.setAttribute('aria-label','Relier : '+o.title);select.onchange=()=>{b.disabled=!select.value};
    b.onclick=()=>send(o.ref,{action:'relier',offer:o.ref,number:select.value},b);const row=el('div',undefined,'row');row.append(select,b);box.append(row);return box;
  }));
}
function showReading(){
  const now=reading(),r=data.reading,seen=data.status?.seenAt;
  $('offersRead').disabled=!!now&&!now.done||!seen||Date.now()-seen>=PC_SILENT;
  $('offersReadState').textContent=now?.text||report(r);hours.hidden=sendingNow();
  const all=r?.state==='ok'?Object.values(r.others||{}):[],rows=all.filter(o=>!o.ref&&o.who),warn=all.filter(o=>!o.ref&&!o.who);showLinks(all.filter(o=>o.ref));others.hidden=!rows.length;checks.hidden=!warn.length;
  // Sans pseudo, ce n’est pas un favori : un écart entre Vinted et le suivi.
  checks.querySelector('summary').textContent='⚠ '+warn.length+' à vérifier entre Vinted et ton suivi';
  checks.querySelector('ul').replaceChildren(...warn.map(o=>{const li=el('li');li.append(el('strong',o.title),el('p',o.why));return li}));
  others.querySelector('summary').textContent=rows.length+(rows.length>1?' favoris sans offre':' favori sans offre');
  others.querySelector('ul').replaceChildren(...rows.map(o=>{const li=el('li');li.append(el('strong',o.title),el('p',(o.who?o.who+' · ':'')+o.why));return li}));
}
// ---- Republier: this phone asks, the PC prepares the draft then removes the old listing, the owner publishes ----
// What the PC says about a draft: « number of the draft | price chosen here | text ».
const DRAFT=/^brouillon-0*(\d{1,8})$/,DRAFT_WAIT=12*36e5,key=n=>'republier-'+n;
function reposts(){
  const out=new Map();
  for(const [id,r] of Object.entries(data?.results||{})){const n=DRAFT.exec(id)?.[1];if(!n||gone[id+r.at]||r.state==='publie')continue;const [draft,asked,...text]=String(r.reason||'').split('|');out.set(Number(n),{n:Number(n),state:r.state,at:r.at,draft:/^\d+$/.test(draft)?draft:'',asked:Number(asked)||undefined,text:text.join('|')})}
  for(const [k,o] of Object.entries(sent)){
    if(!k.startsWith('republier-'))continue;const n=Number(k.slice(10)),answer=data?.results[o.id],known=out.get(n);if(known&&known.at>=o.at-6e4)continue;
    if(answer?.state==='refuse')out.set(n,{n,state:'refuse',at:o.at,text:answer.reason||'raison inconnue'});
    else if(answer||Date.now()-o.at<DRAFT_WAIT)out.set(n,{n,state:answer?'attente':'demande',at:o.at,text:''});
  }
  return out;
}
const SAYS={demande:'Demande envoyée. Le PC la prendra dès que Lucie y sera ouverte.',attente:'En attente de son tour sur le PC.',encours:'Le PC prépare le brouillon sur Vinted…'};
const ready=r=>['pret','garde'].includes(r.state);
function forgetDraft(r){const id='brouillon-'+String(r.n).padStart(12,'0');gone[id+r.at]=true;delete sent[key(r.n)];remember();relay?.remove('resultats/'+id).catch(()=>{delete gone[id+r.at]});render();tellDrafts()}
function draftCard(r,name=true){
  const box=el('article',undefined,'offer repost'),article=window.stockOffer?.(r.n),row=el('div',undefined,'row');
  const button=(text,kind,run)=>{const b=el('button',text,'btn '+kind);b.type='button';b.setAttribute('aria-label',text+' : article '+r.n);b.onclick=run;return b};
  if(name){const top=el('div',undefined,'offer-top'),text=el('div'),shot=article?.picture();text.append(UI.numberTag(r.n),el('strong',article?.name||'Article','offer-name'));if(shot)top.append(shot);top.append(text);box.append(top)}
  if(!ready(r)){
    const failed=['echec','refuse'].includes(r.state);box.append(el('p',failed?'Pas republié : '+r.text:SAYS[r.state]||'',failed?'late':'said'));
    if(failed){row.append(button('Masquer','',()=>forgetDraft(r)));if(article?.repost)row.append(button('Réessayer','primary',article.repost));box.append(row)}
    return box;
  }
  box.append(el('p',r.state==='pret'?'Brouillon prêt. Relis-le, puis publie-le sur Vinted.':'Brouillon prêt, mais attention :','said'));if(r.text)box.append(el('p',r.text,r.state==='garde'?'late':'mini'));
  const open=el('a','Ouvrir le brouillon','btn primary');open.href='https://www.vinted.fr/items/'+r.draft+'/edit';open.target='_blank';open.rel='noopener';
  row.append(button('C’est publié','',()=>{if(article?.published?article.published(r.asked):true)forgetDraft(r)}),open);
  box.append(row,el('p','Dans l’appli Vinted : ton profil, puis le brouillon en haut de tes annonces.','mini'));return box;
}
let draftsShown='';
function tellDrafts(){const now=JSON.stringify([...reposts().values()]);if(now!==draftsShown){draftsShown=now;window.dispatchEvent(new CustomEvent('lucie-brouillons'))}}
function showDrafts(){
  const all=[...reposts().values()].sort((a,b)=>ready(b)-ready(a)||b.at-a.at),shown=JSON.stringify([all,all.map(r=>{const a=window.stockOffer?.(r.n);return a?[a.name,!!a.repost]:0})]);
  drafts.hidden=!all.length;if(drafts.dataset.shown!==shown){drafts.dataset.shown=shown;drafts.replaceChildren(el('h2','Republications'),...all.map(r=>draftCard(r)))}tellDrafts();
}
// Used by the page of an article and by the home screen.
window.lucieDrafts={paired:()=>!!relay,reachable:()=>reachable(),of:n=>{const r=relay&&reposts().get(n);return r?{...r,ready:ready(r),busy:['demande','attente','encours'].includes(r.state),card:()=>draftCard(r,false)}:null},
  waiting:()=>relay?[...reposts().values()].filter(ready):[],ask:async(n,price)=>{await send(key(n),{action:'brouillon',number:String(n),...(price?{price}:{})},{});if(!sent[key(n)])toast(state.textContent,true)}};
const rank=o=>{const i=['prepared','approved','sending','uncertain','sent'].indexOf(o.state);return i<0?9:i};
function render(){
  if(!relay||!data)return;
  const {status,offers,results}=data,seen=status?.seenAt,stop=sent.stop,stopAnswer=stop&&results[stop.id];
  state.textContent=!seen?'Le PC ne s’est pas encore connecté.':(Date.now()-seen<PC_SILENT?'PC joignable':'PC injoignable depuis '+clock(seen)+'. Ouvre Lucie dans Chrome sur le PC')+(status.state==='arrete'?' · messagerie arrêtée':stop&&!stopAnswer?' · arrêt demandé, en attente du PC':'')+'.';
  const all=Object.entries(offers).sort(([,a],[,b])=>rank(a)-rank(b)||b.createdAt-a.createdAt);
  // Rebuilt only when something changed: a reading must not move the button under the finger.
  const shown=JSON.stringify([all,sent,results,sendingNow(),reachable(),all.map(([,o])=>{const r=window.stockOffer?.(o.number);return r?[r.sold,!!r.sell]:0}),all.some(([ref])=>sent[ref]?.action==='partir'&&Date.now()-sent[ref].at<SEND_WAIT)]);
  if(shown!==cardsShown){
    cardsShown=shown;const none=el('div',undefined,'empty');none.append(el('h2','Aucune offre à valider'),el('p','Touche « Lire mes favoris » : le PC cherche les nouveaux et prépare les offres.'));
    list.replaceChildren(...(all.length?all.map(([ref,offer])=>card(ref,offer)):[none]));
  }
  showDrafts();$('offersRead').className='btn '+(all.some(([,o])=>o.state==='prepared')?'soft':'primary');showReading();tell();
}
async function refresh(){
  if(!relay)return;if(running){again=true;return}
  running=true;clearTimeout(timer);const current=relay;
  try{
    const [status,offers,results,reading,articles]=await Promise.all([relay.read('etat'),relay.read('offres'),relay.read('resultats'),relay.read('lecture'),relay.read('articles')]);
    if(current!==relay)return;data={status,offers:offers||{},results:results||{},reading,articles};
    for(const [key,order] of Object.entries(sent))if(Date.now()-order.at>ANSWER_KEPT)delete sent[key];
    remember();render();readPublished();readFollow(current);
  }catch(error){
    if(current!==relay)return;
    if(read(KEYS.token))state.textContent=navigator.onLine===false?'Pas de réseau.':error.message;
    else{relay=null;layout();state.textContent=error.message}
  }finally{
    running=false;
    if(again){again=false;refresh()}else if(relay&&visible&&document.visibilityState==='visible')timer=setTimeout(refresh,home?EVERY_HOME:live?EVERY_LIVE:data&&(reading()?.done===false||Object.entries(sent).some(([ref,o])=>(/^(annonce|republier)-/.test(ref)?!data.results[o.id]:o.action==='partir'&&['prepared','approved'].includes(data.offers[ref]?.state)&&data.results[o.id]?.state!=='refuse'&&!data.offers[ref].note)&&Date.now()-o.at<READ_WAIT))?EVERY_READING:EVERY);
  }
}
// Firebase tells at once that something changed; it is then read as usual. The regular readings stay, slower, as a safety net.
function listen(){
  if(stream||!relay||!visible||document.visibilityState!=='visible')return;
  const current=relay;
  stream=relay.listen('',{state:on=>{const lost=live&&!on;live=on;if(lost&&visible)refresh()},change:(path,value)=>{
    if(current!==relay||path==='/'||/^\/(ordres|suivi)/.test(path))return;
    // The PC says « I am here » every 20 seconds: nothing else to read.
    if(path==='/etat'&&data){data.status=value;render();return}
    clearTimeout(soon);soon=setTimeout(refresh,120);
  }});
}
function hush(){stream?.();stream=null;live=false;clearTimeout(soon);clearTimeout(timer)}
// Listings confirmed as published on the PC: a number and a time, offered to be noted in the sheet.
const PUBLISHED=/^publication-0*(\d{1,8})$/;
function tellPublished(){window.dispatchEvent(new CustomEvent('lucie-publications',{detail:Object.entries(read(KEYS.published)||{}).map(([n,at])=>({n:Number(n),at})).sort((a,b)=>b.at-a.at)}))}
function readPublished(){
  const next=Object.fromEntries(Object.entries(data.results).filter(([id,r])=>PUBLISHED.test(id)&&r?.state==='publie'&&r.at>0&&!gone[id+r.at]).map(([id,r])=>[PUBLISHED.exec(id)[1],r.at]));
  if(JSON.stringify(next)!==JSON.stringify(read(KEYS.published)||{})){write(KEYS.published,next);tellPublished()}
}
const gone={};
window.forgetPublications=numbers=>{
  const list=read(KEYS.published)||{};let some=false;
  for(const n of numbers)if(list[n]){const id='publication-'+String(n).padStart(12,'0');const known=id+list[n];some=true;gone[known]=true;delete list[n];relay?.remove('resultats/'+id).catch(()=>{delete gone[known]})}
  if(some){write(KEYS.published,list);setTimeout(tellPublished)}
};
// Where each article stands after ChatGPT: a number and one of three words, sent by the extension.
let followAt=0;
async function readFollow(current){
  if(Date.now()-followAt<FOLLOW_EVERY)return;followAt=Date.now();
  try{const value=await current.read('suivi')||{};if(current!==relay)return;write('lucieSuivi',value);window.dispatchEvent(new CustomEvent('lucie-suivi',{detail:value}))}catch{}
}
async function send(key,order,button){
  const id=newID(),at=Date.now();button.disabled=true;
  // Kept before sending: a lost answer must not invite a second tap.
  sent[key]={id,at,action:order.action};remember();render();
  try{await relay.write('ordres/'+id,{...order,createdAt:at})}
  catch(error){delete sent[key];remember();render();state.textContent='Demande non envoyée : '+error.message+(['lire','relier','partir','brouillon'].includes(order.action)?' Si cela continue, les règles du relais sont à republier.':order.message?' Si cela continue, choisis « Comme sur le PC » ou republie les règles du relais.':'');button.disabled=false;return}
  button.disabled=false;render();refresh();
}
form.onsubmit=async event=>{
  event.preventDefault();const submit=form.querySelector('button'),password=$('offersPassword').value;$('offersPassword').value='';submit.disabled=true;state.textContent='Connexion…';
  try{const config=readPairing($('offersCode').value),next=createRelay(config,memory);await next.signIn($('offersMail').value.trim(),password);write(KEYS.config,config);$('offersCode').value='';relay=next;layout();state.textContent='iPhone relié. Lecture des offres…';hush();refresh();listen()}
  catch(error){state.textContent=error.message}finally{submit.disabled=false}
};
$('offersRead').onclick=event=>send('lire',{action:'lire'},event.currentTarget);
$('offersRefresh').onclick=()=>{state.textContent='Lecture des offres…';refresh()};
$('offersStop').onclick=event=>{if(confirm('Arrêter toute la messagerie de Lucie ? Tu la reprendras depuis le PC.'))send('stop',{action:'arreter'},event.currentTarget)};
$('offersLeave').onclick=async()=>{if(!confirm('Oublier la liaison sur cet iPhone ? Les photos et la file ne changent pas.'))return;hush();const old=relay;relay=null;data=null;sent={};for(const key of [KEYS.config,KEYS.sent,KEYS.message,KEYS.published,'lucieSuivi'])write(key,null);message={type:'',day:null};showMessage();tellPublished();await old.signOut();layout()};
window.addEventListener('lucie-view',event=>{home=event.detail==='home';visible=home||['offers','article'].includes(event.detail);if(visible){showMessage();refresh();listen()}else hush()});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&visible){refresh();listen()}else hush()});
try{const config=read(KEYS.config);if(config&&read(KEYS.token))relay=createRelay(config,memory)}catch{}
layout();tellPublished();if(relay&&visible){refresh();listen()}
