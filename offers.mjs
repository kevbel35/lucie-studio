// Offers prepared by the extension on the PC. The phone only accepts or ignores one: it never sets a price, a text or a recipient.
import {MESSAGE_TYPES,chosenDay,dateOf,depositDays,messageText,messageType} from './offer-messages.mjs';
import {createRelay,newID,readPairing} from './relay-client.mjs';
const $=id=>document.getElementById(id),panel=$('offersPanel'),state=$('offersState'),UI=LucieUI;
const el=(tag,text,className)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;};
const EVERY=15000,EVERY_HOME=60000,FOLLOW_EVERY=3e5,PC_SILENT=90000,ANSWER_KEPT=864e5,KEYS={config:'lucieRelay',token:'lucieRelayToken',sent:'lucieRelaySent',message:'lucieRelayMessage'};
const read=key=>{try{return JSON.parse(localStorage.getItem(key))}catch{return null}},write=(key,value)=>{if(value==null)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify(value))};
const memory={get:async()=>read(KEYS.token),set:async value=>write(KEYS.token,value)};
const euros=n=>Number(n).toLocaleString('fr-FR',{style:'currency',currency:'EUR'}),clock=at=>new Date(at).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const LABELS={approved:'Validée. Pas encore envoyée sur Vinted.',cancelled:'Ignorée.',sending:'Envoi en cours…',sent:'Envoyée sur Vinted.',uncertain:'À vérifier sur Vinted.',failed:'Non envoyée.',expired:'Expirée.'};

const form=el('form');form.id='offersForm';form.hidden=true;
form.innerHTML='<p class="mini">Sur le PC, ouvre l’extension Lucie, touche la roue dentée, puis « Relier mon iPhone », et copie le code de liaison.</p><label>Code de liaison<input id="offersCode" autocomplete="off" autocapitalize="none" spellcheck="false" required></label><label>Adresse e-mail Firebase<input id="offersMail" type="email" autocomplete="username" required></label><label>Mot de passe Firebase<input id="offersPassword" type="password" autocomplete="current-password" required></label><p class="mini">Le mot de passe n’est pas enregistré dans Lucie.</p><button class="btn primary">Relier cet iPhone</button>';
const list=el('div');list.id='offersList';
const tools=el('dialog',undefined,'sheet');tools.id='offersTools';tools.setAttribute('aria-label','Actions sur les offres');
tools.innerHTML='<h2>Offres</h2><button class="sheet-item" id="offersRefresh" type="button"><span data-icon="rot"></span>Actualiser</button><button class="sheet-item" id="offersLeave" type="button"><span data-icon="close"></span>Oublier la liaison sur cet iPhone</button><button class="sheet-item danger" id="offersStop" type="button"><span data-icon="pause"></span>Tout arrêter</button><button class="sheet-item quiet" type="button">Fermer</button>';
const picker=el('details',undefined,'more');picker.id='offersMessage';picker.hidden=true;
picker.innerHTML='<summary><span id="offersSummary"></span></summary><label>Message envoyé après l’offre<select id="offersType"></select></label><label id="offersDayRow">Dépôt des colis<select id="offersDay"></select></label><p class="muted" id="offersPreview" role="status"></p>';
panel.append(form,picker,list,tools);UI.installIcons(tools);UI.installSheet(tools);$('offersMore').onclick=()=>tools.showModal();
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

let relay=null,timer=null,running=false,again=false,home=!$('homePanel').hidden,visible=home||!panel.hidden,data=null;
// Offer or « stop » → the order sent from this phone, until the PC answers.
let sent=read(KEYS.sent)||{};
const remember=()=>write(KEYS.sent,sent);

function layout(){const on=Boolean(relay);form.hidden=on;$('offersMore').hidden=!on;list.hidden=!on;picker.hidden=!on;if(!on){list.replaceChildren();state.textContent='Relie cet iPhone à ton PC pour valider les offres à distance.'}tell()}
// The home screen and the tab badge only need the count and the state of the PC.
function tell(){
  const seen=data?.status?.seenAt,reachable=!!seen&&Date.now()-seen<PC_SILENT,waiting=relay&&data?Object.entries(data.offers).filter(([ref,o])=>o.state==='prepared'&&(!sent[ref]||data.results[sent[ref].id]?.state==='refuse')).map(([,o])=>o.number):[];
  window.dispatchEvent(new CustomEvent('lucie-offers',{detail:{pending:waiting.length,paired:!!relay,reachable,pc:!relay?'Pas relié':!data?'Vérification…':reachable?'Joignable':'Injoignable',text:!relay?'iPhone pas encore relié au PC':waiting.length?'N° '+waiting.slice(0,3).join(', ')+(waiting.length>3?'…':''):'Aucune pour le moment'}}));
}
const chosen=()=>message.type?{message:message.type,...(messageType(message.type).day&&chosenDay(message)?{day:chosenDay(message)}:{})}:{};
function card(ref,offer){
  const box=el('article',undefined,'offer'),order=sent[ref],answer=order&&data.results[order.id];
  const top=el('div',undefined,'offer-top'),price=el('p',euros(offer.price)+' ','price');
  top.append(UI.numberTag(offer.number),el('span',offer.name||'Article'));price.append(el('s',euros(offer.shown)));box.append(top,price);
  if(typeof offer.profit==='number')box.append(el('p','Il te reste '+euros(offer.profit),'left'));
  if(offer.state!=='prepared'){box.append(el('p',LABELS[offer.state]||offer.state));return box}
  if(order&&!answer){box.append(el('p','Demande envoyée à '+clock(order.at)+'. En attente du PC…'));return box}
  if(answer?.state==='refuse')box.append(el('p','Refusé par le PC : '+(answer.reason||'raison inconnue')));
  const row=el('div',undefined,'row');
  for(const [text,action,kind] of [['Ignorer','ignorer','btn'],['Valider','envoyer','btn primary']]){const b=el('button',text,kind);b.type='button';b.setAttribute('aria-label',text+' : article '+offer.number+(action==='envoyer'?' à '+euros(offer.price):''));b.onclick=()=>send(ref,{action,offer:ref,...(action==='envoyer'?{price:offer.price,...chosen()}:{})},b);row.append(b)}
  box.append(row);return box;
}
function render(){
  if(!relay||!data)return;
  const {status,offers,results}=data,seen=status?.seenAt,stop=sent.stop,stopAnswer=stop&&results[stop.id];
  state.textContent=!seen?'Le PC ne s’est pas encore connecté.':(Date.now()-seen<PC_SILENT?'PC joignable':'PC injoignable depuis '+clock(seen)+'. Ouvre Lucie dans Chrome sur le PC')+(status.state==='arrete'?' · messagerie arrêtée':stop&&!stopAnswer?' · arrêt demandé, en attente du PC':'')+'.';
  const all=Object.entries(offers).sort(([,a],[,b])=>(b.state==='prepared')-(a.state==='prepared')||b.createdAt-a.createdAt);
  list.replaceChildren(...(all.length?all.map(([ref,offer])=>card(ref,offer)):[el('p','Aucune offre à valider. Sur le PC, « Lire mes favoris » en prépare de nouvelles.','muted')]));tell();
}
async function refresh(){
  if(!relay)return;if(running){again=true;return}
  running=true;clearTimeout(timer);const current=relay;
  try{
    const [status,offers,results]=await Promise.all([relay.read('etat'),relay.read('offres'),relay.read('resultats')]);
    if(current!==relay)return;data={status,offers:offers||{},results:results||{}};
    for(const [key,order] of Object.entries(sent))if(Date.now()-order.at>ANSWER_KEPT)delete sent[key];
    remember();render();readFollow(current);
  }catch(error){
    if(current!==relay)return;
    if(read(KEYS.token))state.textContent=navigator.onLine===false?'Pas de réseau.':error.message;
    else{relay=null;layout();state.textContent=error.message}
  }finally{
    running=false;
    if(again){again=false;refresh()}else if(relay&&visible&&document.visibilityState==='visible')timer=setTimeout(refresh,home?EVERY_HOME:EVERY);
  }
}
// Where each article stands after ChatGPT: a number and one of three words, sent by the extension.
let followAt=0;
async function readFollow(current){
  if(Date.now()-followAt<FOLLOW_EVERY)return;followAt=Date.now();
  try{const value=await current.read('suivi')||{};if(current!==relay)return;write('lucieSuivi',value);window.dispatchEvent(new CustomEvent('lucie-suivi',{detail:value}))}catch{}
}
async function send(key,order,button){
  const id=newID(),at=Date.now();button.disabled=true;
  // Kept before sending: a lost answer must not invite a second tap.
  sent[key]={id,at};remember();render();
  try{await relay.write('ordres/'+id,{...order,createdAt:at})}
  catch(error){delete sent[key];remember();render();state.textContent='Demande non envoyée : '+error.message+(order.message?' Si cela continue, choisis « Comme sur le PC » ou republie les règles Firebase.':'');button.disabled=false;return}
  button.disabled=false;refresh();
}
form.onsubmit=async event=>{
  event.preventDefault();const submit=form.querySelector('button'),password=$('offersPassword').value;$('offersPassword').value='';submit.disabled=true;state.textContent='Connexion…';
  try{const config=readPairing($('offersCode').value),next=createRelay(config,memory);await next.signIn($('offersMail').value.trim(),password);write(KEYS.config,config);$('offersCode').value='';relay=next;layout();state.textContent='iPhone relié. Lecture des offres…';refresh()}
  catch(error){state.textContent=error.message}finally{submit.disabled=false}
};
$('offersRefresh').onclick=()=>{state.textContent='Lecture des offres…';refresh()};
$('offersStop').onclick=event=>{if(confirm('Arrêter toute la messagerie de Lucie ? Tu la reprendras depuis le PC.'))send('stop',{action:'arreter'},event.currentTarget)};
$('offersLeave').onclick=async()=>{if(!confirm('Oublier la liaison sur cet iPhone ? Les photos et la file ne changent pas.'))return;clearTimeout(timer);const old=relay;relay=null;data=null;sent={};for(const key of [KEYS.config,KEYS.sent,KEYS.message,'lucieSuivi'])write(key,null);message={type:'',day:null};showMessage();await old.signOut();layout()};
window.addEventListener('lucie-view',event=>{home=event.detail==='home';visible=home||event.detail==='offers';if(visible){showMessage();refresh()}else clearTimeout(timer)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&visible)refresh();else clearTimeout(timer)});
try{const config=read(KEYS.config);if(config&&read(KEYS.token))relay=createRelay(config,memory)}catch{}
layout();if(relay&&visible)refresh();
