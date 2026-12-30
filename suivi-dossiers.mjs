// The panels for expenses, parcels, returns and records to complete, and the screen for purchases in series.
import {MIXED,CATEGORIES,CONDITIONS,EXPENSES,EXPENSE_PAY,PURCHASE_PAY,PLANNED,RECEIVED,CANCELLED,NONE,newExpense,newPurchase,newParcel,newCredit,newRestock,notRestockable} from './suivi-registres.mjs';
import {amount,cents,dayOf,share,freeNumber,badNumber,topNumber,missing} from './suivi-data.mjs';
import {gesture} from './suivi-ecriture.mjs';
const UI=LucieUI,node=UI.node,$=id=>document.getElementById(id),DRAFT='lucieAchats';
export function createDossiers({kit,sheet,stock,euros,shortDate,nameOf,read,write,photograph,reperes,viewRepere}){
  const {button,open,part,choice,dayChoice,priceField,priceOf,record,badPrice,badDay,panel}=kit,id=()=>sheet().id;
  const rowOf=n=>stock().rows.find(r=>r.n===n),several=(n,one)=>n+' '+one+(n>1?'s':'');
  function field(name,value='',more={}){
    const label=node('label','small-field'),input=node('input');Object.assign(input,{type:'text',autocomplete:'off',value,...more});label.append(node('span','',name),input);return {label,input,value:()=>input.value.trim().replace(/\s+/g,' ')};
  }
  function select(name,options,value){
    const label=node('label','small-field'),input=node('select');for(const o of options){const el=node('option','',o||'À préciser');el.value=o;input.append(el)}input.value=value??options[0];label.append(node('span','',name),input);return {label,input,value:()=>input.value};
  }
  const line=(...fields)=>{const box=node('div','field-line');box.append(...fields.map(f=>f.label));return box};
  const costOf=text=>{const v=amount(text);return v!==null&&v>=0&&v<1e5&&Math.abs(v*100-Math.round(v*100))<1e-6?v:null};
  // What was used most lately in the sheet comes first.
  const used=(key,of=()=>true)=>{const seen=new Map();for(const r of stock().rows)if(r[key]&&of(r))seen.set(r[key],(seen.get(r[key])||0)+1);return [...seen].sort((a,b)=>b[1]-a[1]).map(([v])=>v)};
  const places=()=>[...new Set([...stock().rows].sort((a,b)=>(b.bought||0)-(a.bought||0)||b.n-a.n).map(r=>r.place).filter(Boolean))];

  // ---- An expense ----
  function expense(r){
    const price=priceField(undefined,'Montant de la dépense en euros'),types=choice(EXPENSES.map(t=>[t,t]),r?.state==='retour'?'Frais de retour':'Boost'),day=dayChoice(),pay=select('Payé par',EXPENSE_PAY),site=select('Plateforme',['Vinted','eBay','Autre']),about=field('Article concerné',r?String(r.n):'',{inputMode:'numeric',placeholder:'Facultatif'}),note=field('Note','',{placeholder:'Facultatif'});
    types.box.className='chips';
    open(r?'Dépense pour le '+r.n:'Nouvelle dépense',[price.label,part('Type',types.box),part('Payée le',day.box),line(pay,site),line(about,note)],'Enregistrer la dépense',()=>{
      if(price.value()===null)return badPrice;if(day.value()===null)return badDay;
      const n=about.value()?Number(about.value()):'';if(n!==''&&!rowOf(n))return 'Le n° '+about.value()+' n’est pas dans le tableau.';
      if(!record([newExpense({amount:price.value(),type:types.value(),day:day.value(),pay:pay.value(),site:site.value(),article:n,note:note.value()},id())]))return 'Saisie non gardée.';
    });
    price.input.focus();
  }

  // ---- Several articles in one parcel ----
  const sellable=r=>r&&!r.twice&&!r.sync&&!r.lot&&['preparer','pret','ligne'].includes(r.state);
  function parcel(first){
    let rows=first?[first]:[];
    const total=priceField(undefined,'Prix total payé en euros',()=>draw()),day=dayChoice(),site=choice([['Vinted','Vinted'],['eBay','eBay']],first?.ebay&&!first.vinted?'eBay':'Vinted'),number=field('Ajouter un article','',{inputMode:'numeric',placeholder:'Son numéro'}),list=node('div','cash-list'),how=choice([['prix','Selon les prix annoncés'],['egal','Parts égales']],'prix',()=>draw());
    const priced=()=>rows.length&&rows.every(r=>r.price>0),parts=()=>total.value()===null||!rows.length?null:share(total.value(),rows.map(r=>priced()&&how.value()==='prix'?r.price:1));
    const add=button('Ajouter','small soft',()=>{
      const n=Number(number.value()),r=rowOf(n),wrong=!r?'Le n° '+(number.value()||'…')+' n’est pas dans le tableau.':rows.includes(r)?'Le n° '+n+' est déjà dans ce colis.':!sellable(r)?'Le n° '+n+' est déjà vendu ou une saisie l’attend encore.':'';
      if(wrong){shown.warn(wrong);return}rows.push(r);number.input.value='';shown.warn('');draw();number.input.focus();
    });
    number.input.onkeydown=e=>{if(e.key==='Enter')add.click()};const adder=line(number);adder.append(add);
    const split=part('Partager le prix',how.box);
    function draw(){
      const p=parts();split.hidden=!priced()||rows.length<2;
      list.replaceChildren(...rows.map((r,i)=>{
        const el=node('div','cash-line'),text=node('span','home-text'),out=button('','icon-btn',()=>{rows=rows.filter(x=>x!==r);draw()},'close');out.className='icon-btn';out.setAttribute('aria-label','Retirer le '+r.n);
        text.append(node('strong','','n° '+r.n+' · '+nameOf(r)),node('small','',r.price?'annoncé '+euros(r.price):'sans prix annoncé'));el.append(text,node('strong','',p?euros(p[i]):'—'),out);return el;
      }));
      shown.go.lastChild.textContent=rows.length>1?'Vendre ces '+rows.length+' articles':'Ajoute au moins deux articles';shown.go.disabled=rows.length<2;
    }
    const shown=open('Vente de plusieurs articles',[list,adder,part('Prix total payé, hors frais',total.label),split,part('Vendus le',day.box),part('Sur',site.box)],'Vendre',()=>{
      const p=parts();if(rows.length<2)return 'Ajoute au moins deux articles.';if(!p)return badPrice;if(day.value()===null)return badDay;if(p.some(x=>x<=0))return 'Le prix est trop petit pour ces articles.';
      if(!record([newParcel(rows,p,{day:day.value(),site:site.value()},id())]))return 'Saisie non gardée.';
    });
    draw();
  }
  const mates=r=>stock().rows.filter(x=>x.lot&&x.lot===r.lot);
  const lotReady=r=>r.state==='encaisser'&&!!r.lot&&mates(r).length>1&&mates(r).every(x=>x.state==='encaisser'&&!x.sync&&x.sale!==undefined);
  function credit(r){
    const rows=mates(r),day=dayChoice(),list=node('div','cash-list'),sum=rows.reduce((s,x)=>s+cents(x.sale),0)/100;
    for(const x of rows){const el=node('div','cash-line'),text=node('span','home-text');text.append(node('strong','','n° '+x.n+' · '+nameOf(x)));el.append(text,node('strong','',euros(x.sale)));list.append(el)}
    open('Encaissement du lot '+r.lot,[list,part('Argent reçu le',day.box)],'Encaissé, '+euros(sum),()=>{
      const d=day.value();if(d===null)return badDay;if(d<r.soldAt)return 'Le lot a été vendu le '+shortDate(r.soldAt)+', après cette date.';
      if(!record([newCredit(rows,r.lot,d,id())]))return 'Saisie non gardée.';
    });
  }

  // ---- A return, step by step ----
  function follow(r){
    const paid=!!r.paidAt,now=r.back&&r.back!==NONE?r.back:'',refunded=!!r.refundAt;
    const steps=[[PLANNED,'Prévu'],[RECEIVED,'Reçu'],...(paid&&!refunded?[['rembourse','Remboursé']]:[]),...(paid?[]:[[CANCELLED,'Vente annulée']])],next=!now?PLANNED:now===RECEIVED&&paid&&!refunded?'rembourse':now===RECEIVED?RECEIVED:RECEIVED;
    const step=choice(steps,next,()=>draw()),price=priceField(r.sale,'Montant remboursé en euros',()=>draw()),day=dayChoice(),money=node('div','gesture-part'),text=node('p','mini');money.append(node('h3','','Remboursé à l’acheteur'),price.label,node('h3','','Remboursé le'),day.box);
    const partial=()=>price.value()!==null&&price.value()<r.sale;
    function draw(){
      const s=step.value();money.hidden=s!=='rembourse';
      text.textContent=s===PLANNED?'L’argent de cette vente n’est plus attendu tant que le retour est ouvert.':s===RECEIVED?paid&&!refunded?'Il restera à noter le remboursement.':'Tu pourras ensuite remettre l’article en stock.':s===CANCELLED?'La vente ne sera jamais payée. Tu pourras ensuite remettre l’article en stock.':partial()?'L’acheteur garde l’article. La vente reste comptée pour '+euros(r.sale-price.value())+'.':'La vente ne comptera plus dans tes gains.';
    }
    open('Retour du '+r.n,[part('Où en est-il ?',step.box),money,text],'Enregistrer',()=>{
      const s=step.value();if(s!=='rembourse'){if(s===now)return 'C’est déjà l’étape notée dans le tableau.';return save(r,{back:s})}
      if(price.value()===null)return badPrice;if(price.value()>r.sale)return 'Le remboursement dépasse le prix de vente, '+euros(r.sale)+'.';if(day.value()===null)return badDay;if(day.value()<r.paidAt)return 'L’argent est arrivé le '+shortDate(r.paidAt)+', après cette date.';
      return save(r,{back:partial()?NONE:now||PLANNED,refund:price.value(),day:day.value()});
    });
    draw();
  }
  const save=(r,values)=>record([gesture('retour',r,values,{sheet:id(),name:nameOf(r)})])?'':'Saisie non gardée.';
  function restock(r){
    const online=r.vinted||r.ebay,again=choice([['non','Non, à refaire'],['oui','Oui, déjà en ligne']],'non'),facts=node('p','mini',(r.paidAt?'Tu as reçu puis remboursé '+euros(r.sale)+'.':'Tu n’as jamais reçu les '+euros(r.sale)+' de cette vente.')+' La vente sera rangée dans Historique transactions et l’article gardera le n°\u00a0'+r.n+'.');
    open('Remettre le '+r.n+' en stock',[facts,online&&part('L’annonce est-elle déjà republiée ?',again.box),node('p','mini','Vérifie que tu as bien l’article. Ce rangement ne s’annule pas depuis Lucie.')],'Remettre en stock',()=>{
      const wrong=notRestockable(r);if(wrong)return wrong;if(!record([newRestock(r,again.value()==='oui',id())]))return 'Saisie non gardée.';
    });
  }

  // ---- Records to complete, one after the other, with only what is missing ----
  const fixable=r=>!r.twice&&!r.sync&&missing(r).fields.length>0;
  function editor(r,{label,keys}){
    const k=keys[0];
    if(k==='wallet'){const f=priceField(r.wallet,'Part payée avec le solde Vinted');return {box:part('Payé avec le solde Vinted, sur '+euros(r.cost??0),f.label),get(){const v=costOf(f.input.value);return v===null||r.cost===undefined||v>r.cost?null:{wallet:v,card:Math.round((r.cost-v)*100)/100}}}}
    if(['bought','first','soldAt','onVinted','onEbay'].includes(k)){const d=dayChoice();return {box:part(label,d.box),get:()=>d.value()===null?null:{[k]:d.value()}}}
    if(['cost','price','sale'].includes(k)){const f=priceField(undefined,label+' en euros');return {box:part(label,f.label),get(){const v=k==='cost'?costOf(f.input.value):priceOf(f.input.value);return v===null?null:{[k]:v}}}}
    if(['cat','cond','site'].includes(k)){const c=choice((k==='cat'?CATEGORIES:k==='cond'?CONDITIONS:['Vinted','eBay','Autre']).map(x=>[x,x]),'');c.box.className='chips';return {box:part(label,c.box),get:()=>c.value()?{[k]:c.value()}:null}}
    // Sizes and brands: those already used for the same kind of article are one tap away.
    const f=field(label,'',{enterKeyHint:'done'}),near=used(k,x=>k!=='size'||x.cat===r.cat).slice(0,6),chips=node('div','chips');
    for(const v of near){const b=node('button','',v);b.type='button';b.onclick=()=>{f.input.value=v;f.input.dispatchEvent(new Event('input'))};chips.append(b)}
    const box=node('div','gesture-part');box.append(f.label,chips);return {box,get:()=>f.value()?{[k]:f.value()}:null};
  }
  function complete(rows){
    const r=rows[0],rest=rows.slice(1),todo=missing(r),forms=todo.fields.map(f=>({label:f.label,...editor(r,f)}));let go=false;
    const skip=rest.length?button('Passer au suivant, encore '+rest.length,'quiet',()=>{go=true;panel.close()}):null;
    const follow=()=>{if(go)complete(rest.map(x=>rowOf(x.n)).filter(x=>x&&fixable(x)).length?rest.map(x=>rowOf(x.n)).filter(x=>x&&fixable(x)):[])};
    open('Fiche du '+r.n,[node('p','gesture-name',nameOf(r)),...forms.map(f=>f.box),todo.other.length&&node('p','mini','À corriger dans le tableau : '+todo.other.join(', ').toLowerCase()+'.')],rest.length?'Enregistrer et suivant':'Enregistrer la fiche',()=>{
      const filled=forms.map(f=>[f.label,f.get()]).filter(([,v])=>v);if(!filled.length)return 'Remplis au moins une information, ou passe à la suivante.';
      if(!record([{...gesture('fiche',r,Object.assign({},...filled.map(([,v])=>v)),{sheet:id(),name:nameOf(r)}),fixed:filled.map(([l])=>l)}]))return 'Saisie non gardée.';go=true;
    });
    if(skip)panel.append(skip);
    panel.addEventListener('close',()=>{if(rest.length)follow()},{once:true});
  }

  // ---- Purchases in series: a real screen, kept on the phone until it is saved ----
  const empty=()=>({day:null,place:'',pay:PURCHASE_PAY[0],total:null,wallet:null,items:[],form:{}});
  let draft=read(DRAFT);if(!Array.isArray(draft?.items))draft=null;
  const keepDraft=()=>{if(!write(DRAFT,draft))toast('Plus de place : ces achats ne sont pas gardés si tu fermes Lucie.',true)};
  const phone=()=>window.phoneNumbers?.()||{photos:[],last:0},taken=()=>[...phone().photos,phone().last,...draft.items.map(x=>x.n)];
  // Photographed already, but unknown to the sheet: the most likely numbers of what is being noted.
  const waiting=()=>phone().photos.filter(n=>n>topNumber(stock())&&!rowOf(n)&&!draft.items.some(x=>x.n===n)).sort((a,b)=>a-b);
  function costs(){
    const known=draft.items.filter(x=>x.cost!==null),blank=draft.items.length-known.length,sum=known.reduce((s,x)=>s+cents(x.cost),0)/100;
    if(!blank)return draft.total!==null&&cents(draft.total)!==cents(sum)?{wrong:'Les articles font '+euros(sum)+', pas '+euros(draft.total)+'.'}:{list:draft.items.map(x=>x.cost),sum};
    if(draft.total===null)return {wrong:'Il manque le prix de '+several(blank,'article')+', ou le prix payé pour le tout.',sum};
    if(draft.total<sum)return {wrong:'Le prix du tout, '+euros(draft.total)+', est sous celui des articles.'};
    const parts=share((cents(draft.total)-cents(sum))/100,Array(blank).fill(1));return {list:draft.items.map(x=>x.cost===null?parts.shift():x.cost),sum:draft.total};
  }
  function common(first=false){
    const day=dayChoice(draft.day),names=places(),place=field('Lieu',draft.place||(first?names[0]||'':''),{placeholder:'Brocante, Emmaüs…'}),chips=node('div','chips'),pay=select('Payé par',PURCHASE_PAY,draft.pay),total=field('Prix pour le tout, en €',draft.total===null?'':String(draft.total).replace('.',','),{inputMode:'decimal',placeholder:'Facultatif'}),wallet=field('Dont solde Vinted, en €',draft.wallet===null?'':String(draft.wallet).replace('.',','),{inputMode:'decimal'});
    for(const v of names.slice(0,5)){const b=node('button','',v);b.type='button';b.onclick=()=>{place.input.value=v};chips.append(b)}
    const part2=line(wallet),mixed=()=>{part2.hidden=pay.value()!==MIXED};pay.input.onchange=mixed;mixed();
    open('Achat du jour',[part('Acheté le',day.box),(()=>{const box=node('div','gesture-part');box.append(place.label,chips);return box})(),line(pay,total),part2,node('p','mini','Avec un prix pour le tout, Lucie le partage au centime entre les articles sans prix.')],first?'Commencer':'Enregistrer',()=>{
      const d=day.value(),t=total.value()?costOf(total.value()):null,w=wallet.value()?costOf(wallet.value()):null;if(d===null)return badDay;if(!place.value())return 'Écris où tu as acheté.';if(total.value()&&t===null)return badPrice;if(pay.value()===MIXED&&w===null)return 'Écris la part payée avec le solde Vinted.';
      Object.assign(draft,{day:d,place:place.value(),pay:pay.value(),total:t,wallet:pay.value()===MIXED?w:null});keepDraft();drawBuy();
    });
  }
  function openBuy(){const first=!draft;if(first)draft=empty();studioNavigate('buy');drawBuy();if(!draft.day)common(true)}
  let form=null;
  // The small photo of the article being noted. Only its identifier is in the draft.
  const photoNow=()=>reperes.has(draft?.form.photo)?draft.form.photo:null;
  const takePhoto=()=>reperes.shoot(file=>{const old=photoNow();draft.form={...draft.form,photo:reperes.add(file)};keepDraft();drawBuy();reperes.discard(old)});
  function shotOf(id,className){const box=node('span','buy-shot '+className),im=node('img');im.alt='';box.append(im);reperes.urlOf(id).then(url=>{if(url)im.src=url});return box}
  function photoButton(){
    const id=photoNow();if(!id)return button('Photo repère','soft small',takePhoto,'cam');
    const b=node('button','buy-photo');b.type='button';b.setAttribute('aria-label','Voir ou reprendre la photo repère');b.append(node('span','','Photo prise'),shotOf(id,''));
    b.onclick=()=>viewRepere({title:'Photo repère',id,again:takePhoto,remove:()=>{delete draft.form.photo;keepDraft();drawBuy();reperes.discard(id)}});return b;
  }
  function takeForm(){
    // What is typed is kept as it is typed, so that a call or a crash loses nothing.
    const f={n:Number(form.n.value()),cat:form.cat.value(),name:form.name.value(),cost:form.cost.value()?costOf(form.cost.value()):null,brand:form.brand.value(),size:form.size.value(),cond:form.cond.value(),...(photoNow()?{photo:photoNow()}:{})};
    const wrong=badNumber(stock(),f.n,draft.items.map(x=>x.n))||(!f.cat?'Choisis une catégorie.':!f.name?'Écris le nom de l’article.':form.cost.value()&&f.cost===null?'Écris un coût en euros, par exemple 2,50.':'');
    return wrong?{wrong}:{item:f};
  }
  function addItem(){
    const got=takeForm();if(got.wrong){form.note.textContent=got.wrong;form.note.hidden=false;return false}
    // The next one is often of the same kind, never of the same name or price.
    draft.items.push(got.item);draft.form={cat:got.item.cat,cond:got.item.cond};keepDraft();drawBuy();return true;
  }
  const bought=x=>[x.cat,x.brand,x.size].filter(Boolean).join(', ');
  function drawBuy(){
    const box=$('buyPanel');if(box.hidden||!draft||!stock())return;
    const head=node('div','view-head'),back=button('','icon-btn',()=>studioNavigate('home'),'back');back.className='icon-btn';back.setAttribute('aria-label','Retour');head.append(back,node('h1','','Achats du jour'));
    const top=button('','card home-link',()=>common());top.className='card home-link';top.replaceChildren(Object.assign(node('span','home-icon'),{}),(()=>{const t=node('span','home-text');t.append(node('strong','',draft.place||'Où et quand ?'),node('small','',draft.day?(draft.day===dayOf()?'Aujourd’hui':'Le '+shortDate(draft.day))+', '+draft.pay.toLowerCase().replace('vinted','Vinted')+(draft.total!==null?', '+euros(draft.total)+' pour le tout':''):'À remplir une seule fois'));return t})(),UI.icon('edit',20));top.firstChild.append(UI.icon('box'));top.setAttribute('aria-label','Changer la date, le lieu ou le paiement');
    const sum=costs(),list=node('div','card buy-list');list.hidden=!draft.items.length;
    if(draft.items.length){
      list.append(node('h2','',draft.items.length>1?draft.items.length+' articles notés':'1 article noté'));
      draft.items.forEach((x,i)=>{
        const el=node('div','cash-line'),text=node('span','home-text'),more=button('','icon-btn',()=>UI.sheet('Article '+x.n,[{label:'Corriger',icon:'edit',run:()=>{const lost=photoNow();draft.items.splice(i,1);reperes.discard(lost);draft.form={...x,cost:x.cost===null?'':String(x.cost).replace('.',',')};keepDraft();drawBuy()}},{label:'Retirer de la liste',icon:'trash',danger:true,run:()=>{draft.items.splice(i,1);keepDraft();drawBuy();reperes.discard(x.photo)}}]),'more');
        more.className='icon-btn';more.setAttribute('aria-label','Modifier le '+x.n);text.append(node('strong','',x.name),node('small','',bought(x)));el.append(...(reperes.has(x.photo)?[shotOf(x.photo,'')]:[]),UI.numberTag(x.n),text,node('strong','',sum.list?euros(sum.list[i]):x.cost===null?'—':euros(x.cost)),more);list.append(el);
      });
    }
    const f=draft.form,ahead=waiting(),free=f.n||freeNumber(stock(),taken());
    form={n:field('Numéro',String(free),{inputMode:'numeric'}),cat:choice(CATEGORIES.map(c=>[c,c]),f.cat||'',()=>typed()),name:field('Nom',f.name||'',{placeholder:'Veste en jean',autocapitalize:'sentences'}),cost:field('Coût, en €',f.cost||'',{inputMode:'decimal',placeholder:draft.total!==null?'Partagé':''}),brand:field('Marque',f.brand||'',{placeholder:'Facultatif'}),size:field('Taille',f.size||'',{placeholder:'Facultatif'}),cond:select('État',['',...CONDITIONS],f.cond||''),note:node('p','gesture-note')};
    form.note.hidden=true;form.note.setAttribute('role','alert');form.cat.box.className='chips scroll';
    const typed=()=>{form.note.hidden=true;const n=Number(form.n.value());draft.form={n:n&&n!==free?n:f.n,cat:form.cat.value(),name:form.name.input.value,cost:form.cost.input.value,brand:form.brand.input.value,size:form.size.input.value,cond:form.cond.value(),photo:photoNow()||undefined};keepDraft()};
    const card=node('div','card buy-form'),title=node('div','buy-title');title.append(node('h2','','Article suivant'),photoButton());for(const x of [form.n,form.name,form.cost,form.brand,form.size])x.input.addEventListener('input',typed);form.cond.input.onchange=typed;
    form.cost.input.enterKeyHint='done';form.cost.input.onkeydown=e=>{if(e.key==='Enter')add.click()};
    const add=button('Noter et passer au suivant','soft full',()=>{if(addItem())form.name.input.focus()},'plus');
    const near=node('div','chips');near.hidden=!ahead.length;if(ahead.length){near.append(node('span','mini','Déjà photographié :'));for(const n of ahead.slice(0,4)){const b=node('button','',String(n));b.type='button';b.setAttribute('aria-label','Prendre le numéro '+n);b.onclick=()=>{form.n.input.value=n;typed()};near.append(b)}}
    form.n.label.classList.add('narrow');form.cost.label.classList.add('narrow');form.size.label.classList.add('narrow');
    card.append(title,near,form.cat.box,line(form.n,form.name),line(form.brand,form.size),line(form.cost,form.cond),form.note,add);
    const bar=node('div','action-bar'),go=button(draft.items.length?'Enregistrer '+several(draft.items.length,'article')+(sum.sum!==undefined?', '+euros(sum.sum):''):'Enregistrer','primary',saveBuy,'check');go.id='buySave';go.disabled=!draft.items.length;bar.append(go);
    box.replaceChildren(head,top,list,card,bar);
  }
  function saveBuy(){
    // An article typed but not added yet is part of the purchase.
    if((form.name.value()||photoNow())&&!addItem()){toast('Termine ou efface l’article suivant avant d’enregistrer.',true);return}
    const sum=costs();if(!draft.day||!draft.place){common();return}if(sum.wrong){toast(sum.wrong,true);return}
    const clash=draft.items.map(x=>badNumber(stock(),x.n)).find(Boolean);if(clash){toast(clash+' Corrige-le dans la liste.',true);return}
    if(draft.wallet!==null&&draft.wallet>sum.sum){toast('La part du solde Vinted dépasse le total.',true);return}
    const wallets=draft.wallet===null?null:share(draft.wallet,sum.list);
    const ops=draft.items.map((x,i)=>newPurchase(Object.fromEntries(Object.entries({n:x.n,cat:x.cat,brand:x.brand,name:x.name,size:x.size,cond:x.cond,bought:draft.day,place:draft.place,cost:sum.list[i],pay:draft.pay,...(wallets?{wallet:wallets[i],card:Math.round((sum.list[i]-wallets[i])*100)/100}:{})}).filter(([,v])=>v!=='')),id()));
    if(!record(ops))return;
    for(const x of draft.items)if(x.photo)reperes.assign(x.photo,x.n);
    draft=null;write(DRAFT,null);studioNavigate('home');
    UI.sheet(several(ops.length,'achat')+' noté'+(ops.length>1?'s':''),[{label:'Photographier le '+ops[0].n,icon:'cam',run:()=>photograph(ops[0].n)},{label:'Voir dans les articles',icon:'box',run:()=>window.openStockArticle(ops[0].n)}]);
  }
  function menu(first){UI.sheet('Noter',[first,{label:draft?.items.length?'Reprendre les achats, '+several(draft.items.length,'article'):'Des achats',icon:'box',run:openBuy},{label:'Une vente de plusieurs articles',icon:'tag',run:()=>parcel()},{label:'Une dépense',icon:'euro',run:()=>expense()}])}
  return {expense,parcel,sellable,lotReady,credit,follow,keepSold:r=>{const wrong=save(r,{back:NONE});if(wrong)toast(wrong,true)},restock,restockable:r=>!notRestockable(r),fixable,complete,menu,drawBuy,nextFree:()=>freeNumber(stock(),[...phone().photos,phone().last]),forget(){draft=null;write(DRAFT,null)}};
}
