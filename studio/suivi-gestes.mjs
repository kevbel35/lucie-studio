// The panels that note a sale, a payment, a listing or a price, and what waits to be written.
import {COLUMNS,amount,cellValue,dateOfDay,dayOf,isTick} from './suivi-data.mjs';
import {KINDS,gesture,overlay,createQueue} from './suivi-ecriture.mjs';
const UI=LucieUI,node=UI.node,KEY='lucieGestes',PLATFORM={vinted:'Vinted',ebay:'eBay'};
export const priceOf=text=>{const v=amount(text);return v!==null&&v>0&&v<1e5&&Math.abs(v*100-Math.round(v*100))<1e-6?v:null};
export function createGestures({G,sheet,stock,euros,shortDate,nameOf,received,changed,read,write}){
  const queue=createQueue({
    load:()=>read(KEY),save:list=>write(KEY,list),received,changed,
    readSheet:async(id,ranges)=>(await G.readRanges(id,ranges)).valueRanges,writeSheet:(id,data)=>G.writeSheet(id,data)
  });
  const button=(text,kind,run,icon)=>{const b=node('button','btn '+kind);b.type='button';if(icon)b.append(UI.icon(icon));b.append(node('span','',text));b.onclick=run;return b};
  // ---- The bar that says what happened, with « Annuler » ----
  const bar=node('div'),barText=node('span');bar.id='gestureBar';bar.hidden=true;bar.setAttribute('role','status');document.body.append(bar);
  let barTimer,last=[],sending=0;const busy=()=>sending>0;
  function hideBar(){clearTimeout(barTimer);bar.hidden=true;last=[]}
  function tell(ids){
    const ops=ids.map(id=>queue.get(id)).filter(Boolean);if(!ops.length)return hideBar();
    const one=ops[0],what=ops.length>1?ops.length+' '+(one.kind==='annulation'?'annulations':KINDS[one.kind].toLowerCase()+'s'):(one.kind==='annulation'?'Annulation':KINDS[one.kind])+' du '+one.n;
    const wrong=ops.filter(o=>o.state==='conflit'||o.state==='refus'),waiting=ops.some(o=>o.state==='attente'),moving=waiting&&busy();
    barText.textContent=wrong.length?what+' : à vérifier':moving?what+' : envoi au tableau…':waiting?what+' : gardé ici, à synchroniser':what+(ops.length>1?' enregistré':' : enregistré')+(['vente','ligne','annulation'].includes(one.kind)?'e':'')+(ops.length>1?'s':'');
    bar.className=wrong.length?'trouble':'';bar.replaceChildren(barText);
    if(wrong.length)bar.append(button('Voir','small',()=>{hideBar();window.openStockArticle(wrong[0].n)}));
    else{
      if(waiting&&!moving&&!G.valid())bar.append(button('Reconnecter','small',()=>sync(true)));
      if(!moving&&ops.every(o=>queue.canUndo(o.id)))bar.append(button('Annuler','small',()=>undo(ids)));
    }
    bar.hidden=false;clearTimeout(barTimer);if(!moving)barTimer=setTimeout(hideBar,wrong.length||waiting?15000:10000);
  }
  function undo(ids){
    try{const made=ids.map(id=>queue.undo(id)).filter(Boolean).map(o=>o.id);if(!made.length){hideBar();toast('Saisie annulée, le tableau n’a pas changé.');return}last=made;sync()}
    catch(error){toast(error.message,true)}
  }
  // Two windows of Lucie never send at the same time.
  const alone=run=>navigator.locks?navigator.locks.request('lucie-gestes',run):run();
  async function sync(ask=false){
    const id=sheet()?.id;if(!id||!queue.pending(id).length)return;
    try{
      if(!G.valid()){if(!ask)return;await G.connect()}
      sending++;tell(last);
      try{await alone(()=>queue.flush(id))}finally{sending--}
    }catch(error){if(ask||!error.session&&!error.network)toast(error.message,true)}
    changed();tell(last);
  }
  function record(ops){
    try{queue.add(ops)}catch(error){toast(error.message,true);return false}
    last=ops.map(o=>o.id);tell(last);sync();return true;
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
    if(!panel.open)panel.showModal();return {note,go};
  }
  const part=(title,...content)=>{const box=node('div','gesture-part');box.append(node('h3','',title),...content);return box};
  function choice(options,value,change){
    const box=node('div','chips even'),draw=()=>{for(const b of box.children)b.setAttribute('aria-pressed',String(b.value===value))};
    for(const [key,label] of options){const b=node('button','',label);b.type='button';b.value=key;b.onclick=()=>{value=key;draw();change?.(key)};box.append(b)}
    draw();return {box,value:()=>value};
  }
  function dayChoice(){
    const other=node('input');other.type='date';other.hidden=true;other.setAttribute('aria-label','Autre date');other.max=iso(dayOf());
    const picked=choice([['0','Aujourd’hui'],['1','Hier'],['other','Autre date']],'0',key=>{other.hidden=key!=='other';if(!other.hidden){other.focus();try{other.showPicker?.()}catch{}}});
    const box=node('div');box.append(picked.box,other);
    // The day is read when saving: a panel left open past midnight stays right.
    return {box,value(){const today=dayOf();if(picked.value()!=='other')return today-Number(picked.value());const m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(other.value),day=m&&dayOf(new Date(+m[1],m[2]-1,+m[3]));return day&&day<=today?day:null}};
  }
  const iso=day=>dateOfDay(day).toISOString().slice(0,10);
  function priceField(value,name,change){
    const label=node('label','price-field'),input=node('input');input.type='text';input.inputMode='decimal';input.autocomplete='off';input.enterKeyHint='done';input.setAttribute('aria-label',name);input.value=value===undefined?'':String(value).replace('.',',');
    input.oninput=change;input.onfocus=()=>input.select();input.onkeydown=e=>{if(e.key==='Enter')input.blur()};label.append(input,node('span','','€'));return {label,input,value:()=>priceOf(input.value)};
  }
  function result(r,name,price){
    const box=node('p','gesture-result'),amountText=node('strong');box.append(node('span','',name),amountText);
    const draw=()=>{const v=price(),left=v===null||r.cost===undefined?null:Math.round((v-r.cost)*100)/100;box.classList.toggle('loss',left!==null&&left<0);box.firstChild.textContent=r.cost===undefined?'Coût d’achat inconnu':left<0?'Sous le coût d’achat':name;amountText.textContent=left===null?'—':euros(left,true)};
    draw();return {box,draw};
  }
  const badPrice='Écris un prix en euros, par exemple 12,50.',badDay='Choisis une date, aujourd’hui au plus tard.';
  function sell(r){
    const price=priceField(r.price,'Prix de vente en euros',()=>left.draw()),left=result(r,'Il te reste',price.value),day=dayChoice();
    const sites=[...new Set(['Vinted','eBay',...stock().rows.map(x=>x.site).filter(Boolean)])].slice(0,4),site=choice(sites.map(s=>[s,s]),r.ebay&&!r.vinted?'eBay':'Vinted');
    open('Vente du '+r.n,[part('Prix payé par l’acheteur, hors frais',price.label),part('Vendu le',day.box),part('Sur',site.box),left.box],'Enregistrer la vente',()=>{
      if(price.value()===null)return badPrice;if(day.value()===null)return badDay;
      if(!record([make('vente',r,{price:price.value(),day:day.value(),site:site.value()})]))return 'Saisie non gardée.';
    });
    if(r.price===undefined)price.input.focus();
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
  function publish(r){
    const places=Object.keys(PLATFORM).filter(k=>!r[k]),day=dayChoice(),price=r.price===undefined?priceField(undefined,'Prix annoncé en euros',()=>{}):null,where=choice(places.map(k=>[k,PLATFORM[k]]),places[0]);
    open('Mise en ligne du '+r.n,[price&&part('Prix annoncé',price.label),part('En ligne sur',where.box),part('Depuis le',day.box)],'Noter en ligne',()=>{
      if(price&&price.value()===null)return badPrice;if(day.value()===null)return badDay;
      if(!record([make('ligne',r,{where:where.value(),day:day.value(),price:price?price.value():undefined})]))return 'Saisie non gardée.';
    });
  }
  function reprice(r){
    const price=priceField(r.price,'Prix annoncé en euros',()=>left.draw()),left=result(r,'Bénéfice prévu',price.value);
    open('Prix du '+r.n,[part('Nouveau prix annoncé',price.label),left.box],'Enregistrer le prix',()=>{
      if(price.value()===null)return badPrice;if(price.value()===r.price)return 'C’est déjà le prix du tableau.';
      if(!record([make('prix',r,{price:price.value()})]))return 'Saisie non gardée.';
    });
    price.input.focus();
  }
  function remove(r){
    const on=Object.keys(PLATFORM).filter(k=>r[k]),where=on.length>1?choice([['tous','Les deux'],...on.map(k=>[k,PLATFORM[k]])],'tous'):null,text=node('p','mini','Lucie décoche « En ligne » dans ton tableau. L’annonce elle-même se retire sur '+on.map(k=>PLATFORM[k]).join(' ou ')+'.');
    open('Retirer le '+r.n,[where&&part('Retiré de',where.box),text],'Noter retiré',()=>{
      if(!record([make('retrait',r,{where:!where||where.value()==='tous'?on:[where.value()]})]))return 'Saisie non gardée.';
    });
  }
  // ---- What each state allows ----
  const allowed=r=>!r.twice&&r.state!=='inconnu'&&r.sync!=='verifier';
  function mainAction(r){
    if(!allowed(r))return null;
    if(r.state==='pret')return ['Noter en ligne','up',()=>publish(r)];
    if(r.state==='ligne'&&!r.lot)return ['Vendu','check',()=>sell(r)];
    if(cashable(r)||r.state==='encaisser'&&!r.lot&&r.sync&&r.sale!==undefined)return ['Encaissé','euro',()=>cash([r])];
    return null;
  }
  function others(r){
    if(!allowed(r)||!['preparer','pret','ligne'].includes(r.state))return [];
    return [{label:'Changer le prix',icon:'tag',run:()=>reprice(r)},(!r.vinted||!r.ebay)&&r.state!=='pret'&&{label:r.state==='ligne'?'En ligne aussi sur '+(r.vinted?'eBay':'Vinted'):'Noter en ligne',icon:'up',run:()=>publish(r)},
      r.state==='ligne'&&{label:'Noter retiré de la vente',icon:'close',run:()=>remove(r)},r.state!=='ligne'&&!r.lot&&{label:'Noter la vente',icon:'check',run:()=>sell(r)}].filter(Boolean);
  }
  // ---- Waiting, refused and past gestures, in words ----
  const said=(k,v)=>{v=cellValue(k,v)??(isTick(k)?false:v===null||v===undefined||v===''?null:v);return v===null?'vide':v===true?'oui':v===false?'non':typeof v==='string'?v:['price','sale'].includes(k)?euros(v,true):shortDate(v)};
  const main={vente:'sale',encaissement:'paidAt',prix:'price'};
  function summary(o){const kind=o.kind==='annulation'?o.of:o.kind,k=main[kind];return (o.kind==='annulation'?'Annulation, '+KINDS[kind].toLowerCase():KINDS[kind])+(k&&o.kind!=='annulation'?' '+said(k,o.set[k]):'')}
  const act=(run)=>()=>{try{run()}catch(error){toast(error.message,true)}};
  function notice(n){
    const ops=queue.pending(sheet()?.id).filter(o=>o.n===n);if(!ops.length)return null;
    const box=node('div','notice gesture-wait');
    for(const o of ops){
      box.append(node('p','',summary(o)+(o.state==='attente'?busy()?' : envoi au tableau…':' : à synchroniser':' : '+(o.state==='conflit'?'ton tableau a changé entre-temps.':o.message))));
      if(o.state==='conflit'){
        const list=node('ul');for(const d of o.diff)list.append(node('li','',COLUMNS[d.k].replace(' (€)','')+' : '+said(d.k,d.sheet)+' dans le tableau, '+(d.mine===undefined?said(d.k,d.seen)+' avant':said(d.k,d.mine)+' dans ta saisie')));box.append(list);
        box.append(button('Garder le tableau','small',act(()=>queue.drop(o.id))));if(o.kind!=='annulation')box.append(button('Mettre ma saisie','small',act(()=>{queue.retry(o.id,true);last=[o.id];sync(true)})));
      }else if(o.state==='refus')box.append(button('Abandonner la saisie','small',act(()=>queue.drop(o.id))),button('Réessayer','small',act(()=>{queue.retry(o.id);last=[o.id];sync(true)})));
      else if(!busy()){box.append(button(G.valid()?'Envoyer':'Reconnecter','small',()=>{last=[o.id];sync(true)}));if(queue.canUndo(o.id))box.append(button('Annuler','small',()=>undo([o.id])))}
    }
    return box;
  }
  function drawHistory(box){
    const id=sheet()?.id,waiting=queue.pending(id),past=queue.all().filter(o=>o.sheet===id&&o.state==='fait').slice(-15).reverse();box.hidden=!waiting.length&&!past.length;if(box.hidden)return;
    const list=node('ul','gesture-list');
    for(const o of [...waiting,...past]){
      const li=node('li'),text=node('span','home-text'),late=o.state!=='fait',when=new Date(o.at).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
      const k=main[o.kind],old=o.before&&k&&said(k,o.before[k]);
      text.append(node('strong','','n° '+o.n+' · '+summary(o)),node('small',late?'late':'',late?o.state==='attente'?'À synchroniser · '+when:'À vérifier · '+when:when+(old?' · avant : '+old:'')));li.append(text);
      if(late&&o.state!=='attente')li.append(button('Voir','soft small',()=>window.openStockArticle(o.n)));else if(queue.canUndo(o.id))li.append(button('Annuler','soft small',()=>{if(confirm('Annuler « '+summary(o)+' » du n° '+o.n+' ?'))undo([o.id])}));
      list.append(li);
    }
    box.replaceChildren(node('h2','','Tes saisies'),list);
  }
  window.addEventListener('online',()=>sync());
  return {apply:base=>overlay(base,queue.pending(sheet()?.id)),pending:()=>queue.pending(sheet()?.id),busy,sync,mainAction,others,cash,cashable,notice,drawHistory,forget(){hideBar();write(KEY,null)}};
}
