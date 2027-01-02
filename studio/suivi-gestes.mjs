// The panels that note a sale, a payment, a listing or a price, and what waits to be written.
import {STATES,COLUMNS,amount,cellValue,dateOfDay,dayOf,isTick} from './suivi-data.mjs';
import {KINDS,gesture,numbersOf,overlay,titlesOf,cellRequests,createQueue} from './suivi-ecriture.mjs';
import {createDossiers} from './suivi-dossiers.mjs';
const UI=LucieUI,node=UI.node,KEY='lucieGestes',PLATFORM={vinted:'Vinted',ebay:'eBay'};
export const priceOf=text=>{const v=amount(text);return v!==null&&v>0&&v<1e5&&Math.abs(v*100-Math.round(v*100))<1e-6?v:null};
export function createGestures({G,sheet,stock,euros,shortDate,nameOf,received,changed,noted,picture,read,write,photograph,reperes,viewRepere}){
  const tabs=new Map(),queue=createQueue({
    load:()=>read(KEY),save:list=>write(KEY,list),received,changed,
    readSheet:async(id,ranges)=>(await G.readRanges(id,ranges)).valueRanges,writeSheet:async(id,data)=>{
      // The number Google gives to each tab, asked once: it stays the same when a tab is renamed or moved.
      if(!tabs.has(id)||titlesOf(data).some(t=>tabs.get(id)[t]===undefined))tabs.set(id,Object.fromEntries((await G.readSheet(encodeURIComponent(id)+'?fields=sheets.properties(sheetId,title)')).sheets.map(s=>[s.properties.title,s.properties.sheetId])));
      try{return await G.writeSheet(id,cellRequests(data,tabs.get(id)))}catch(error){tabs.delete(id);throw error}
    }
  });
  const button=(text,kind,run,icon)=>{const b=node('button','btn '+kind);b.type='button';if(icon)b.append(UI.icon(icon));b.append(node('span','',text));b.onclick=run;return b};
  // ---- The bar that says what happened, with « Annuler » ----
  const bar=node('div'),barText=node('span');bar.id='gestureBar';bar.hidden=true;bar.setAttribute('role','status');document.body.append(bar);
  let barTimer,last=[],sending=0;const busy=()=>sending>0;
  function hideBar(){clearTimeout(barTimer);bar.hidden=true;last=[]}
  const FEMININE=['vente','ligne','republication','annulation','fiche','depense','lot','stock'];
  const label=o=>o.kind==='annulation'?'Annulation'+(o.n?' du '+(o.code||o.of==='credit'&&o.data.code||o.n):' de la dépense'):o.kind==='depense'?'Dépense de '+euros(o.data.amount):o.kind==='lot'?'Vente du lot '+(o.code||'de '+o.name):o.kind==='credit'?'Encaissement du lot '+o.data.code:KINDS[o.kind]+' du '+o.n;
  function tell(ids){
    const ops=ids.map(id=>queue.get(id)).filter(Boolean);if(!ops.length)return hideBar();
    const one=ops[0],what=ops.length>1?ops.length+' '+(one.kind==='annulation'?'annulations':KINDS[one.kind].toLowerCase()+'s'):label(one);
    const wrong=ops.filter(o=>o.state==='conflit'||o.state==='refus'),waiting=ops.some(o=>o.state==='attente'),moving=waiting&&busy();
    barText.textContent=wrong.length?what+' : à vérifier':moving?what+' : envoi au tableau…':waiting?what+' : gardé ici, à synchroniser':what+(ops.length>1?' enregistré':' : enregistré')+(FEMININE.includes(one.kind)?'e':'')+(ops.length>1?'s':'');
    bar.className=wrong.length?'trouble':'';bar.replaceChildren(barText);
    // What the sale brings, said at once.
    const sold=ops.length===1&&one.kind==='vente'&&!wrong.length&&stock()?.rows.find(r=>r.n===one.n);
    if(sold?.cost!==undefined&&typeof one.set?.sale==='number'){const gain=Math.round((one.set.sale-sold.cost)*100)/100;barText.append(node('strong','bar-gain',(gain<0?'Perte ':'Bénéfice ')+euros(Math.abs(gain))))}
    if(wrong.length)bar.append(button('Voir','small',()=>{hideBar();wrong[0].n?window.openStockArticle(wrong[0].n):studioNavigate('settings')}));
    else{
      if(waiting&&!moving&&!G.valid())bar.append(button('Reconnecter','small',()=>sync(true)));
      if(!moving&&ops.every(o=>queue.canUndo(o.id)))bar.append(button('Annuler','small',()=>undo(ids)));
    }
    bar.hidden=false;clearTimeout(barTimer);if(!moving)barTimer=setTimeout(hideBar,wrong.length||waiting?15000:10000);
  }
  function undo(ids){
    const numbers=ids.map(id=>queue.get(id)).filter(Boolean).flatMap(numbersOf);
    try{const made=ids.map(id=>{const o=queue.get(id),undone=queue.undo(id);if(!undone&&o.kind==='achat')reperes.remove(o.n);return undone}).filter(Boolean).map(o=>o.id);noted(numbers,false);if(!made.length){hideBar();toast('Saisie annulée, le tableau n’a pas changé.');return}last=made;sync()}
    catch(error){toast(error.message,true)}
  }
  // Two windows of Lucie never send at the same time.
  const alone=run=>navigator.locks?navigator.locks.request('lucie-gestes',run):run();
  // A purchase taken out of the sheet takes its small photo with it.
  const tidied=new Set();
  function tidy(){for(const o of queue.all())if(o.kind==='annulation'&&o.of==='achat'&&o.state==='fait'&&!tidied.has(o.id)){tidied.add(o.id);reperes.remove(o.n,o.at)}}
  async function sync(ask=false){
    const id=sheet()?.id;if(!id||!queue.pending(id).length)return;
    try{
      if(!G.valid()){if(!ask)return;await G.connect()}
      sending++;tell(last);
      try{await alone(()=>queue.flush(id))}finally{sending--;tidy()}
    }catch(error){if(ask||!error.session&&!error.network)toast(error.message,true)}
    changed();tell(last);
  }
  function record(ops){
    try{queue.add(ops)}catch(error){toast(error.message,true);return false}
    last=ops.map(o=>o.id);tell(last);noted(ops.flatMap(numbersOf),true,ops[0].kind);sync();return true;
  }
  const make=(kind,r,values)=>gesture(kind,r,values,{sheet:sheet().id,name:nameOf(r)});
  // ---- Panels ----
  const panel=node('dialog','sheet gesture');panel.id='gesture';document.body.append(panel);
  panel.addEventListener('click',e=>{if(e.target===panel)panel.close()});
  function open(title,parts,label,save){
    const head=node('div','gesture-head'),close=button('','icon-btn',()=>panel.close(),'close'),note=node('p','gesture-note'),go=button(label,'primary',()=>{
      // A second tap on a panel already closed notes nothing more.
      if(!panel.open)return;const wrong=save();if(wrong){note.textContent=wrong;note.hidden=false;return}panel.close();
    },'check');
    close.className='icon-btn';close.setAttribute('aria-label','Fermer');note.hidden=true;note.setAttribute('role','alert');go.id='gestureSave';
    head.append(node('h2','',title),close);panel.setAttribute('aria-label',title);panel.replaceChildren(head,...parts.filter(Boolean),note,go);
    for(const el of panel.querySelectorAll('input'))el.addEventListener('input',()=>{note.hidden=true});
    if(!panel.open)panel.showModal();panel.scrollTop=0;return {note,go,warn(text){note.textContent=text;note.hidden=!text}};
  }
  const part=(title,...content)=>{const box=node('div','gesture-part');box.append(node('h3','',title),...content);return box};
  function choice(options,value,change){
    const box=node('div','chips even'),draw=()=>{for(const b of box.children)b.setAttribute('aria-pressed',String(b.value===value))};
    for(const [key,label] of options){const b=node('button','',label);b.type='button';b.value=key;b.onclick=()=>{value=key;draw();change?.(key)};box.append(b)}
    draw();return {box,value:()=>value};
  }
  function dayChoice(value=null){
    const other=node('input');other.type='date';other.hidden=true;other.setAttribute('aria-label','Autre date');other.max=iso(dayOf());
    const picked=choice([['0','Aujourd’hui'],['1','Hier'],['other','Autre date']],value===null||value===dayOf()?'0':value===dayOf()-1?'1':'other',key=>{other.hidden=key!=='other';if(!other.hidden){other.focus();try{other.showPicker?.()}catch{}}});
    if(picked.value()==='other'){other.hidden=false;other.value=iso(value)}
    const box=node('div');box.append(picked.box,other);
    // The day is read when saving: a panel left open past midnight stays right.
    return {box,value(){const today=dayOf();if(picked.value()!=='other')return today-Number(picked.value());const m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(other.value),day=m&&dayOf(new Date(+m[1],m[2]-1,+m[3]));return day&&day<=today?day:null}};
  }
  const iso=day=>dateOfDay(day).toISOString().slice(0,10);
  function priceField(value,name,change=null){
    const label=node('label','price-field'),input=node('input');input.type='text';input.inputMode='decimal';input.autocomplete='off';input.enterKeyHint='done';input.setAttribute('aria-label',name);input.value=value===undefined?'':String(value).replace('.',',');
    input.oninput=change;input.onfocus=()=>input.select();input.onkeydown=e=>{if(e.key==='Enter')input.blur()};label.append(input,node('span','','€'));return {label,input,value:()=>priceOf(input.value)};
  }
  function result(r,name,price){
    const box=node('p','gesture-result'),amountText=node('strong');box.append(node('span','',name),amountText);
    const draw=()=>{const v=price(),left=v===null||r.cost===undefined?null:Math.round((v-r.cost)*100)/100;box.classList.toggle('loss',left!==null&&left<0);box.firstChild.textContent=r.cost===undefined?'Coût d’achat inconnu':left<0?'Sous le coût d’achat':name;amountText.textContent=left===null?'—':euros(left)};
    draw();return {box,draw};
  }
  const badPrice='Écris un prix en euros, par exemple 12,50.',badDay='Choisis une date, aujourd’hui au plus tard.';
  const siteOf=r=>r?.ebay&&!r.vinted?'eBay':'Vinted';
  const siteChoice=(r,change)=>choice([...new Set(['Vinted','eBay',...stock().rows.map(x=>x.site).filter(Boolean)])].slice(0,4).map(s=>[s,s]),siteOf(r),change);
  function sell(r,agreed){
    const price=priceField(agreed??r.price,'Prix de vente en euros',()=>left.draw()),left=result(r,'Il te reste',price.value),day=dayChoice();
    const site=siteChoice(r);
    open('Vente du '+r.n,[part('Prix payé par l’acheteur, hors frais',price.label),part('Vendu le',day.box),part('Sur',site.box),left.box,!r.lot&&!r.sync&&button('Plusieurs articles dans ce colis','quiet',()=>dossiers.parcel(r))],'Enregistrer la vente',()=>{
      if(price.value()===null)return badPrice;if(day.value()===null)return badDay;
      if(!record([make('vente',r,{price:price.value(),day:day.value(),site:site.value()})]))return 'Saisie non gardée.';
    });
    if(r.price===undefined)price.input.focus();
  }
  // ---- One sale from the home screen: the number, a look at the article, save ----
  function quick(){
    let r=null,typed=false,chosen=false,site=siteChoice(null);
    const input=node('input'),number=node('label','price-field'),day=dayChoice(),seen=node('div','quick-article'),left=node('p','gesture-result'),amountText=node('strong');
    input.type='text';input.inputMode='numeric';input.autocomplete='off';input.maxLength=6;input.setAttribute('aria-label','Numéro de l’article');number.append(input);
    const price=priceField(undefined,'Prix de vente en euros',()=>{typed=true;total()}),fields=node('div','quick-fields'),options=node('div','quick-options'),slot=node('div');options.hidden=true;
    fields.append(part('Numéro',number),part('Prix payé, hors frais',price.label));left.append(node('span','','Il te reste'),amountText);left.setAttribute('aria-live','polite');seen.setAttribute('role','status');
    const putSite=()=>{site=siteChoice(r,()=>{chosen=true});slot.replaceChildren(site.box)};putSite();options.append(part('Vendu le',day.box),part('Sur',slot));
    const when=node('div','quick-when'),said=node('span','','Aujourd’hui, sur Vinted'),change=button('Changer','quiet small',()=>{when.hidden=true;options.hidden=false});when.append(said,change);
    function total(){
      const v=price.value(),x=v===null||!r||r.cost===undefined?null:Math.round((v-r.cost)*100)/100;left.hidden=!r;left.classList.toggle('loss',x!==null&&x<0);
      left.firstChild.textContent=r&&r.cost===undefined?'Coût d’achat inconnu':x<0?'Sous le coût d’achat':'Il te reste';amountText.textContent=x===null?'—':euros(x);
    }
    const ask=()=>Number(input.value.trim()),line=()=>stock().rows.find(x=>x.n===ask());
    function wrong(){
      const n=ask(),x=line();if(!input.value.trim()||!Number.isSafeInteger(n)||n<1)return 'Écris le numéro de l’article.';
      if(!x)return 'Le n° '+n+' n’est pas dans ton tableau.';if(x.twice)return 'Le n° '+n+' est sur deux lignes du tableau. Corrige-le d’abord.';
      if(['encaisser','encaisse','retour'].includes(x.state))return 'Le n° '+n+' est déjà vendu'+(x.soldAt?', le '+shortDate(x.soldAt):'')+'.';
      if(x.lot)return 'Le n° '+n+' fait partie du lot '+x.lot+'.';return sellable(x)?'':'Le n° '+n+' est à vérifier. Ouvre sa fiche dans Articles.';
    }
    function look(){
      const x=line(),no=wrong();r=no?null:x;seen.replaceChildren();
      if(x){
        const text=node('div');text.append(node('strong','',nameOf(x)),node('small',no?'late':'',no||STATES[x.state].label+(x.price===undefined?', sans prix annoncé':', annoncé '+euros(x.price))));seen.append(picture(x),text);
      }else seen.append(node('p','mini',input.value.trim()?no:'Le numéro écrit sur l’étiquette.'));
      if(!typed)price.input.value=r?.price===undefined?'':String(r.price).replace('.',',');
      if(!chosen){putSite();said.textContent='Aujourd’hui, sur '+siteOf(r)}total();
    }
    input.oninput=look;input.onkeydown=e=>{if(e.key==='Enter')input.blur()};
    open('Noter une vente',[fields,seen,when,options,left],'Enregistrer la vente',()=>{
      const no=wrong();if(no)return no;if(price.value()===null)return badPrice;if(day.value()===null)return badDay;
      // The sheet may have been read again since the number was typed.
      if(!record([make('vente',line(),{price:price.value(),day:day.value(),site:site.value()})]))return 'Saisie non gardée.';
    });
    look();input.focus();
  }
  const cashable=r=>r.state==='encaisser'&&!r.lot&&!r.twice&&!r.sync&&r.sale!==undefined;
  function cash(rows){
    const day=dayChoice(),list=node('div','cash-list'),boxes=[],many=rows.length>1;
    const chosen=()=>many?rows.filter((_,i)=>boxes[i].checked):rows;
    const draw=()=>{const c=chosen(),sum=Math.round(c.reduce((s,r)=>s+(r.net??r.sale),0)*100)/100;shown.go.lastChild.textContent=many?c.length?'Encaisser '+c.length+' vente'+(c.length>1?'s':'')+', '+euros(sum):'Choisis les ventes':'Encaissé, '+euros(sum);shown.go.disabled=!c.length};
    if(many)for(const r of rows){
      const label=node('label'),box=node('input'),text=node('span','home-text');box.type='checkbox';box.onchange=draw;boxes.push(box);
      text.append(node('strong','','n° '+r.n+' · '+nameOf(r)),node('small','',r.soldAt?'vendu le '+shortDate(r.soldAt):''));label.append(box,text,node('strong','',euros(r.net??r.sale)));list.append(label);
    }
    const shown=open(many?'Ventes encaissées':'Encaissement du '+rows[0].n,[many&&list,part('Argent reçu le',day.box)],'Encaissé',()=>{
      const d=day.value();if(d===null)return badDay;
      const early=chosen().find(r=>r.soldAt&&d<r.soldAt);if(early)return 'Le n° '+early.n+' a été vendu le '+shortDate(early.soldAt)+', après cette date.';
      if(!record(chosen().map(r=>make('encaissement',r,{day:d}))))return 'Saisie non gardée.';
    });
    draw();
  }
  function publish(r,known=null){
    const places=Object.keys(PLATFORM).filter(k=>!r[k]),day=dayChoice(known),price=r.price===undefined?priceField(undefined,'Prix annoncé en euros',()=>{}):null,where=choice(places.map(k=>[k,PLATFORM[k]]),places[0]);
    open('Mise en ligne du '+r.n,[price&&part('Prix annoncé',price.label),part('En ligne sur',where.box),part('Depuis le',day.box)],'Noter en ligne',()=>{
      if(price&&price.value()===null)return badPrice;if(day.value()===null)return badDay;
      if(!record([make('ligne',r,{where:where.value(),day:day.value(),price:price?price.value():undefined})]))return 'Saisie non gardée.';
    });
  }
  // One tap, like the boxes of the sheet: unticked it is no longer online, ticked again it is a new publication dated today.
  const dated={vinted:'onVinted',ebay:'onEbay'};
  const listed=(r,where,day)=>make(typeof r[dated[where]]==='number'?'republication':'ligne',r,{where,day});
  function setOnline(r,where,on,day=dayOf()){
    if(!on)return record([make('retrait',r,{where:[where]})]);
    if(r.price===undefined&&!r[where]){publish(r,day);return false}
    return record([listed(r,where,day)]);
  }
  function boxes(r){
    if(!allowed(r)||!['preparer','pret','ligne'].includes(r.state))return null;
    const card=node('div','online-boxes'),today=dayOf(),used=stock().rows.some(x=>x.ebay||x.onEbay);
    for(const where of used?['vinted','ebay']:['vinted']){
      const line=node('label','switch'),text=node('span','home-text'),tick=node('input'),on=!!r[where],day=r[dated[where]],known=typeof day==='number';
      tick.type='checkbox';tick.setAttribute('role','switch');tick.checked=on;tick.dataset.online=where;
      text.append(node('strong','','En ligne sur '+PLATFORM[where]),node('small','',on?known?'Publié le '+shortDate(day)+(today>day?', il y a '+(today-day)+' jour'+(today-day>1?'s':''):''):'Date de publication absente':known?'Dernière publication le '+shortDate(day)+'. Recoche après avoir republié.':r.first&&!r.vinted&&!r.ebay?'Plus en ligne. Coche après avoir republié.':'Pas encore publié'));
      tick.onchange=()=>{const wanted=tick.checked;tick.checked=on;setOnline(r,where,wanted)};line.append(text,tick);card.append(line);
    }
    return card;
  }
  function reprice(r){
    const price=priceField(r.price,'Prix annoncé en euros',()=>left.draw()),left=result(r,'Bénéfice prévu',price.value);
    open('Prix du '+r.n,[part('Nouveau prix annoncé',price.label),left.box],'Enregistrer le prix',()=>{
      if(price.value()===null)return badPrice;if(price.value()===r.price)return 'C’est déjà le prix du tableau.';
      if(!record([make('prix',r,{price:price.value()})]))return 'Saisie non gardée.';
    });
    price.input.focus();
  }
  // ---- Republier: asked here, done by the PC, published by the owner ----
  const repostable=r=>allowed(r)&&r.state==='ligne'&&!!r.vinted&&!r.lot&&!!window.lucieDrafts?.paired();
  function repost(r){
    const price=priceField(undefined,'Nouveau prix en euros, facultatif',()=>{}),off=!window.lucieDrafts.reachable();price.input.placeholder='Inchangé';
    open('Republier le '+r.n,[node('p','mini','Le PC crée un brouillon sur Vinted, le vérifie, puis supprime l’ancienne annonce, avec ses vues, ses favoris et ses discussions. Tu publies ensuite le brouillon toi-même.'),part('Prix, si tu veux le changer',price.label),off&&node('p','mini late','Le PC ne répond pas. La demande l’attend pendant 12 heures : ouvre Lucie dans Chrome.')],'Republier',()=>{
      if(price.input.value.trim()&&price.value()===null)return badPrice;if(price.value()!==null&&(price.value()<1||price.value()>1e4))return 'Écris un prix entre 1 et 10 000 euros.';
      window.lucieDrafts.ask(r.n,price.value());
    });
  }
  function repostBox(r){
    const known=window.lucieDrafts?.of(r.n);if(known)return known.card();
    return repostable(r)?button('Republier sur Vinted','soft wide',()=>repost(r),'rot'):null;
  }
  // Published from the phone: dated today in the sheet, with the price only if it was changed when asking.
  const noteRepost=(r,price)=>allowed(r)&&['preparer','pret','ligne'].includes(r.state)?record([make(typeof r.onVinted==='number'?'republication':'ligne',r,{where:'vinted',day:dayOf(),price})]):true;
  function remove(r){
    const on=Object.keys(PLATFORM).filter(k=>r[k]),where=on.length>1?choice([['tous','Les deux'],...on.map(k=>[k,PLATFORM[k]])],'tous'):null,text=node('p','mini','Lucie décoche « En ligne » dans ton tableau. L’annonce elle-même se retire sur '+on.map(k=>PLATFORM[k]).join(' ou ')+'.');
    open('Retirer le '+r.n,[where&&part('Retiré de',where.box),text],'Noter retiré',()=>{
      if(!record([make('retrait',r,{where:!where||where.value()==='tous'?on:[where.value()]})]))return 'Saisie non gardée.';
    });
  }
  const dossiers=createDossiers({kit:{button,open,part,choice,dayChoice,priceField,priceOf,record,badPrice,badDay,panel},sheet,stock,euros,shortDate,nameOf,read,write,photograph,reperes,viewRepere});
  // ---- What each state allows ----
  const allowed=r=>!r.twice&&r.state!=='inconnu'&&r.sync!=='verifier',sellable=r=>allowed(r)&&['preparer','pret','ligne'].includes(r.state)&&!r.lot;
  function mainAction(r){
    if(!allowed(r))return null;
    if(r.state==='pret')return ['Noter en ligne','up',()=>publish(r)];
    if(r.state==='ligne'&&!r.lot)return ['Vendu','check',()=>sell(r)];
    if(cashable(r)||r.state==='encaisser'&&!r.lot&&r.sync&&r.sale!==undefined)return ['Encaissé','euro',()=>cash([r])];
    if(dossiers.lotReady(r))return ['Lot encaissé','euro',()=>dossiers.credit(r)];
    if(r.state==='retour')return dossiers.restockable(r)?['Remettre en stock','rot',()=>dossiers.restock(r)]:['Suivre le retour','rot',()=>dossiers.follow(r)];
    return null;
  }
  function others(r){
    if(!allowed(r))return [];
    const spend={label:'Noter une dépense',icon:'euro',run:()=>dossiers.expense(r)},fill=dossiers.fixable(r)&&{label:'Compléter la fiche',icon:'edit',run:()=>dossiers.complete([r])};
    if(r.state==='retour')return [fill,dossiers.restockable(r)&&{label:'Modifier le retour',icon:'edit',run:()=>dossiers.follow(r)},!r.refundAt&&{label:'Plus de retour, la vente tient',icon:'check',run:()=>dossiers.keepSold(r)},spend].filter(Boolean);
    if(['encaisser','encaisse'].includes(r.state))return [fill,r.sale!==undefined&&!r.refundAt&&{label:r.paidAt?'Noter un retour':'Noter un retour ou une annulation',icon:'rot',run:()=>dossiers.follow(r)},spend].filter(Boolean);
    if(!['preparer','pret','ligne'].includes(r.state))return [];
    return [fill,{label:'Changer le prix',icon:'tag',run:()=>reprice(r)},r.state==='ligne'&&{label:'Republié aujourd’hui',icon:'rot',run:()=>setOnline(r,r.vinted?'vinted':'ebay',true)},(!r.vinted||!r.ebay)&&r.state!=='pret'&&{label:r.state==='ligne'?'En ligne aussi sur '+(r.vinted?'eBay':'Vinted'):'Noter en ligne',icon:'up',run:()=>publish(r)},
      r.state==='ligne'&&{label:'Noter retiré de la vente',icon:'close',run:()=>remove(r)},r.state!=='ligne'&&!r.lot&&{label:'Noter la vente',icon:'check',run:()=>sell(r)},spend].filter(Boolean);
  }
  // ---- Waiting, refused and past gestures, in words ----
  const said=(k,v)=>{v=cellValue(k,v)??(isTick(k)?false:v===null||v===undefined||v===''?null:v);return v===null?'vide':v===true?'oui':v===false?'non':typeof v==='string'?v:['price','sale','cost','wallet','card','refund'].includes(k)?euros(v):shortDate(v)};
  const main={vente:'sale',encaissement:'paidAt',prix:'price',achat:'cost',retour:'back'};
  function summary(o){
    if(o.data||o.of==='achat'){const s=o.kind==='annulation'?'Annulation, '+KINDS[o.of].toLowerCase():KINDS[o.kind];return s+(['depense'].includes(o.of||o.kind)?' '+euros(o.data.amount)+', '+o.data.type.toLowerCase():['lot','credit'].includes(o.of||o.kind)?' '+(o.code||o.data.code||'')+', '+numbersOf(o).join(', '):'')}
    const kind=o.kind==='annulation'?o.of:o.kind,k=main[kind];return (o.kind==='annulation'?'Annulation, '+KINDS[kind].toLowerCase():KINDS[kind])+(k&&o.kind!=='annulation'?' '+said(k,o.set[k]):'')}
  const act=(run)=>()=>{try{run()}catch(error){toast(error.message,true)}};
  function notice(n){
    const ops=queue.pending(sheet()?.id).filter(o=>numbersOf(o).includes(n));if(!ops.length)return null;
    const box=node('div','notice gesture-wait');
    for(const o of ops){
      box.append(node('p','',summary(o)+(o.state==='attente'?busy()?' : envoi au tableau…':' : à synchroniser':' : '+(o.state==='conflit'?'ton tableau a changé entre-temps.':o.message))));
      if(o.state==='conflit'){
        const list=node('ul');for(const d of o.diff||[])list.append(node('li','',COLUMNS[d.k].replace(' (€)','')+' : '+said(d.k,d.sheet)+' dans le tableau, '+(d.mine===undefined?said(d.k,d.seen)+' avant':said(d.k,d.mine)+' dans ta saisie')));box.append(list);
        box.append(button('Garder le tableau','small',act(()=>queue.drop(o.id))));if(o.kind!=='annulation')box.append(button('Mettre ma saisie','small',act(()=>{queue.retry(o.id,true);last=[o.id];sync(true)})));
      }else if(o.state==='refus'&&o.taken){const free=dossiers.nextFree();box.append(button('Abandonner l’achat','small',act(()=>{queue.drop(o.id);reperes.remove(o.n)})));if(!o.sent)box.append(button('Donner le n° '+free,'small',act(()=>{queue.renumber(o.id,free);reperes.move(o.n,free);last=[o.id];sync(true)})))}
      else if(o.state==='refus')box.append(button('Abandonner la saisie','small',act(()=>{queue.drop(o.id);if(o.kind==='achat')reperes.remove(o.n)})),button('Réessayer','small',act(()=>{queue.retry(o.id);last=[o.id];sync(true)})));
      else if(!busy()){box.append(button(G.valid()?'Envoyer':'Reconnecter','small',()=>{last=[o.id];sync(true)}));if(queue.canUndo(o.id))box.append(button('Annuler','small',()=>undo([o.id])))}
    }
    return box;
  }
  let allHistory=false;
  function drawHistory(box){
    const id=sheet()?.id,waiting=queue.pending(id),done=queue.all().filter(o=>o.sheet===id&&o.state==='fait').slice(-15).reverse(),past=allHistory?done:done.slice(0,3);box.hidden=!waiting.length&&!past.length;if(box.hidden)return;
    const list=node('ul','gesture-list');
    for(const o of [...waiting,...past]){
      const li=node('li'),text=node('span','home-text'),late=o.state!=='fait',when=new Date(o.at).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
      const k=main[o.kind],old=o.before&&k&&said(k,o.before[k]);
      text.append(node('strong','',(o.n&&!(o.ns?.length>1)?'n° '+o.n+' · ':'')+summary(o)),node('small',late?'late':'',late?o.state==='attente'?'À synchroniser · '+when:'À vérifier · '+when:when+(old?' · avant : '+old:'')));li.append(text);
      if(late&&o.state!=='attente'&&!o.n){text.append(node('small','',o.message));li.append(button('Abandonner','soft small',act(()=>queue.drop(o.id))),button('Réessayer','soft small',act(()=>{queue.retry(o.id);last=[o.id];sync(true)})))}
      else if(late&&o.state!=='attente')li.append(button('Voir','soft small',()=>window.openStockArticle(o.n)));else if(queue.canUndo(o.id))li.append(button('Annuler','soft small',()=>{if(confirm('Annuler « '+summary(o)+' »'+(o.n&&!(o.ns?.length>1)?' du n° '+o.n:'')+' ?'))undo([o.id])}));
      list.append(li);
    }
    box.replaceChildren(node('h2','','Tes saisies'),list);
    if(done.length>3)box.append(button(allHistory?'Voir moins':'Voir les '+done.length+' dernières','quiet small',()=>{allHistory=!allHistory;drawHistory(box)}));
  }
  window.addEventListener('online',()=>sync());
  // What the PC published: only what the sheet does not say yet.
  const toNote=(r,day)=>allowed(r)&&['preparer','pret','ligne'].includes(r.state)&&!(r.vinted&&r.onVinted>=day);
  return {boxes,repostable,repost,repostBox,noteRepost,sell,toNote,noteOnline:list=>list.length===1?setOnline(list[0].r,'vinted',true,list[0].day):record(list.map(({r,day})=>listed(r,'vinted',day))),sellable,apply:base=>overlay(base,queue.pending(sheet()?.id)),pending:()=>queue.pending(sheet()?.id),busy,sync,mainAction,others,cash,cashable,notice,drawHistory,fixable:dossiers.fixable,complete:dossiers.complete,menu:()=>dossiers.menu({label:'Une vente',icon:'check',run:quick}),drawBuy:dossiers.drawBuy,forget(){hideBar();write(KEY,null);dossiers.forget()}};
}
