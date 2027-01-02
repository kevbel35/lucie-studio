// The « Comptes » screen: month, quarter, year, what sells, what sleeps, and the file. Loaded only when it is opened. It never writes in the sheet.
import {age,lastDay,monthName,quarterDue,quarterName,shownPrice,tasks} from './suivi-data.mjs';
import {DETAILS,ENOUGH,GROUPS,KINDS,bounds,compare,csv,earnings,fileName,lineBefore,lineOf,movements,parseDetails,parseYear,quarterOf,sleeping,yearTabs} from './comptes-data.mjs';
const $=id=>document.getElementById(id),UI=LucieUI,node=UI.node,capital=s=>s[0].toUpperCase()+s.slice(1);
export function createAccounts({G,sheet,base,waiting,euros,plural,clock,nameOf,read,write,key,remind,reading,reload,back,openArticle,openList}){
  const box=$('accountsPanel');let details=read(key),asked=0,loading=false,problem='',by='cat',view='mois',month=null,year=null,wanted=null;const unfolded=new Set();
  if(details?.sheet!==sheet()?.id||!Array.isArray(details?.expenses))details=null;
  const button=(text,kind,run,icon)=>{const b=node('button',kind);b.type='button';b.dataset.key=kind+text;if(icon)b.append(UI.icon(icon));if(text)b.append(node('span','',text));b.onclick=run;return b};
  const signed=v=>v===null||v===undefined?'—':euros(v,true).replace('-','− '),less=v=>v===null||v===undefined?'—':v?signed(-v):euros(0,true);
  const card=(kind,...parts)=>{const c=node('div','card '+kind);c.append(...parts.filter(Boolean));return c};
  // One closed line per subject: its title, and what matters most in it. It stays open when the screen is drawn again.
  function fold(kind,title,value='',late=false){
    const box=node('details','card more '+kind),head=node('summary'),body=node('div','fold-body');box.open=unfolded.has(kind);head.dataset.key='pli-'+kind;
    head.append(node('h2','',title),node('strong',late?'late':'',value));box.append(head,body);box.ontoggle=()=>{if(box.open)unfolded.add(kind);else unfolded.delete(kind)};
    return {box,body,say(text,bad){const v=head.lastChild;v.textContent=text;v.className=bad?'late':''}};
  }
  // The lines behind the totals are read when this screen needs them, once per reading of the sheet.
  async function load(){
    const id=sheet()?.id,at=base()?.at;if(!id||loading||!G.valid()||asked===at||details&&details.at>=at)return;
    loading=true;asked=at;problem='';
    try{const data=await G.readRanges(id,DETAILS);if(id!==sheet()?.id)return;const next={...parseDetails(data.valueRanges),sheet:id,at:Date.now()},before=await yearBefore(id);if(id!==sheet()?.id)return;details={...next,before};write(key,details)}
    catch(error){problem=error.message}
    finally{loading=false;draw()}
  }
  // The year before, when the sheet keeps it in its own tabs. A sheet without them is not an error.
  async function yearBefore(id){
    const last=base()?.balance?.year-1;if(!last)return null;
    try{return parseYear((await G.readRanges(id,yearTabs(last))).valueRanges,last)}
    catch(error){if(error.missing)return null;throw error}
  }
  const earlier=()=>details?.before?.balance.year===base()?.balance?.year-1?details.before:null;
  // The year on screen: the one of the sheet, unless the year before was asked for and is there.
  const shown=()=>{const last=earlier();return last&&last.balance.year===year?last:{balance:base()?.balance,declared:details?.declared}};
  function firstMonth(b,now=new Date()){
    if(b.year===now.getFullYear())return now.getMonth();
    const used=b.months.findLastIndex(m=>m.some(v=>v));return used<0?11:used;
  }
  function choose(next,at=month){view=next;month=at;wanted=null;year=shown().balance?.year??null;draw()}

  // ---- One chart: received and margin, month by month. A tap on a month chooses it ----
  function chart(b){
    const now=new Date(),used=b.months.map((m,i)=>m.some(v=>v)?i:-1).filter(i=>i>=0),last=Math.max(month,...used,b.year===now.getFullYear()?now.getMonth():0),first=Math.min(month,last?last-1:0,...used);
    const months=Array.from({length:last-first+1},(_,i)=>first+i),values=months.map(i=>[b.months[i][0]??0,b.months[i][1]??0]),top=Math.max(1,...values.flat()),low=Math.min(0,...values.flat()),px=96/(top-low);
    const few=months.length<5&&top<9999.5,legend=node('div','chart-legend'),bars=node('div','chart-bars'+(few?' few':'')),zero=-low*px+(low<0&&few?20:0);
    for(const [i,name] of [[0,'Encaissé'],[1,'Marge après frais']]){const l=node('span','');l.append(node('i','bar'+i),name+', en €');legend.append(l)}
    months.forEach((m,at)=>{
      const label=monthName(m),b1=node('button','chart-month'),[net,margin]=values[at],plot=node('span','plot'),on=view==='annee'||(view==='mois'?m===month:quarterOf(m)===quarterOf(month));
      b1.type='button';b1.dataset.key='m'+m;b1.setAttribute('aria-pressed',String(on));b1.setAttribute('aria-label',capital(label)+' : '+euros(net)+' encaissés, '+euros(margin)+' de marge après frais');b1.onclick=()=>choose(view==='annee'?'mois':view,m);
      plot.style.height=96+(few?20:0)+(low<0&&few?20:0)+'px';
      values[at].forEach((v,i)=>{
        const height=Math.max(v?2:0,Math.abs(v)*px),bar=node('span','bar bar'+i+(v<0?' under':''));bar.style.height=height+'px';bar.style.bottom=(v<0?zero-height:zero)+'px';plot.append(bar);
        if(few){const t=node('span','bar-value value'+i,Math.round(v).toLocaleString('fr-FR').replace('-','−'));t.style.bottom=(v<0?zero-height-18:zero+height+3)+'px';plot.append(t)}
      });
      const base=node('span','plot-axis');base.style.bottom=zero+'px';plot.append(base);
      b1.append(plot,node('small','',months.length<5?capital(label):months.length<8?label.slice(0,label.startsWith('jui')?4:3):label[0].toUpperCase()));bars.append(b1);
    });
    return card('chart',legend,bars);
  }

  // ---- The figures of the period, exactly those of the sheet ----
  function figures(b){
    const line=lineOf(b,{view,month}),list=node('dl','facts');
    const put=(name,value,kind='')=>{const p=node('div','pair '+kind);p.append(node('dt','',name),node('dd','',value));list.append(p)};
    if(!line||line.length<10)return [];
    const {box,body}=fold('money','Le détail');
    const [net,margin,sales,refunds,cost,,purchases,ads,other,cash]=line,charges=ads===null||other===null?null:ads+other;
    if(refunds){put('Ventes encaissées',signed(sales));put('Remboursements',less(refunds))}
    put(refunds?'Encaissé, net':'Encaissé',signed(net),'main');put('Coût des articles vendus',less(cost));put('Frais',less(charges));put('Marge après frais',signed(margin),'main'+(margin<0?' warn':''));
    put('Achats de stock',signed(purchases));put('Trésorerie',signed(cash),cash<0?'warn':'');
    body.append(list);return [box];
  }
  // The two figures looked at every time, in large.
  function summary(b){
    const line=lineOf(b,{view,month}),before=lineBefore(b,{view,month}),box=node('div','accounts-top');
    const name=view==='mois'?'en '+monthName(month):view==='trimestre'?'au '+quarterName(quarterOf(month)):'en '+b.year,beforeName=view==='mois'?'en '+monthName(month-1):'au '+quarterName(quarterOf(month)-1);
    if(!line||line.length<10){box.append(node('p','notice','Totaux absents. Relis le tableau.'));return box}
    const [net,margin,,refunds]=line,put=(kind,label,value,old)=>{const p=node('div',kind);p.append(node('span','',label),node('strong',value<0?'late':'',signed(value)));if(old!==null&&old!==undefined)p.append(node('small','',signed(old)+' '+beforeName));box.append(p)};
    put('top-main','Encaissé '+(refunds?'net ':'')+name,net,before?.[0]);put('top-side','Marge après frais',margin,before?.[1]);return box;
  }

  // ---- The declaration ----
  function declaration(b){
    const quarter=quarterOf(month),title=quarterName(quarter),due=quarterDue(),{box:out,body:box,say:head}=fold('declare','Déclaration · '+title);
    if(!details){box.append(node('p','mini',problem||(loading?'Lecture du tableau…':'Reconnecte Google pour lire le montant à déclarer.')));if(problem)head('À vérifier',true);return out}
    const d=shown().declared;if(d.year!==b.year){head('À vérifier',true);box.append(node('p','mini','L’onglet Déclarations trimestrielles est réglé sur '+(d.year||'une autre année')+'. Mets la même année que dans Bilan mensuel.'));return out}
    const [gross,refunds,left]=d.quarters[quarter-1],end=lastDay(b.year,quarter),over=new Date()>=new Date(b.year,quarter*3,1),current=due?.year===b.year&&due.quarter===quarter,id=b.year+'-'+quarter,choice=read(remind)||{on:false,done:[]},made=choice.done?.includes(id);
    head((left===null?'—':euros(left,true))+(refunds||d.priceless?' ⚠':''),!!(refunds||d.priceless));box.append(node('p','declare-state',capital(title)+(made?', déclaré':over?', à déclarer':', en cours')));
    const say=(text,kind='mini')=>box.append(node('p',kind,text));
    if(refunds)say(euros(gross,true)+' encaissés, '+euros(refunds,true)+' remboursés. Vérifie la déclaration d’origine auprès de l’Urssaf avant de recopier ce montant.','mini late');
    const later=tasks(base()).encaisser;if(!over||current)if(later.count)say(plural(later.count,'vente')+(later.count>1?' pas encore encaissées n’y sont pas (':' pas encore encaissée n’y est pas (')+euros(later.total)+').');
    if(d.priceless)say(plural(d.priceless,'encaissement')+' sans prix de vente dans le tableau : le montant est incomplet.','mini late');
    if(!made)say('Au plus tard le '+end.toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'})+', si tu déclares par trimestre. Lucie ne déclare rien à ta place.');
    const row=node('div','row even'),save=next=>{if(!write(remind,next))toast('Réglage non enregistré sur cet iPhone.',true);window.homeHint?.();draw()};
    if(left!==null)row.append(button('Copier le montant','btn soft',()=>copy(left.toLocaleString('fr-FR',{useGrouping:false,minimumFractionDigits:Number.isInteger(left)?0:2,maximumFractionDigits:2})).catch(e=>toast(e.message,true)),'copy'));
    if(over)row.append(button(made?'Pas encore déclaré':'C’est déclaré','btn',()=>save({...choice,done:made?choice.done.filter(x=>x!==id):[...(choice.done||[]).slice(-11),id]}),made?'rot':'check'));
    const label=node('label','switch'),tick=node('input');tick.type='checkbox';tick.setAttribute('role','switch');tick.checked=!!choice.on;tick.dataset.key='rappel';tick.onchange=()=>save({...choice,on:tick.checked});label.append(node('span','','Me le rappeler sur l’Accueil à la fin de chaque trimestre'),tick);
    box.append(row,label);return out;
  }

  // ---- The file, with its totals compared to those of the sheet ----
  const periodName=year=>view==='annee'?'l’année '+year:view==='trimestre'?'le '+quarterName(quarterOf(month)):monthName(month)+' '+year;
  function file(b){
    const {box:out,body:box,say:head}=fold('export','Fichier pour tableur');
    if(!details){box.append(node('p','mini',problem||(loading?'Lecture du tableau…':'Reconnecte Google pour préparer le fichier.')));return out}
    const period={year:b.year,view,month},lines=movements(base().rows,details,bounds(period)),checks=compare(lines,lineOf(b,period)),list=node('dl','facts'),fresh=details.at>=base().at;
    for(const c of checks)if(c.count||!c.ok){
      const p=node('div','pair'+(c.ok||!fresh?'':' warn')),dd=node('dd','',euros(c.total,true));if(fresh&&!c.ok)dd.append(node('small','','Le tableau dit '+(c.expected===null?'autre chose':euros(c.expected,true))));
      p.append(node('dt','',plural(c.count,KINDS[c.kind].toLowerCase(),c.kind==='achat'?'achats de stock':undefined)),dd);list.append(p);
    }
    box.append(list);
    if(lines.length&&fresh){const good=checks.every(c=>c.ok);if(!good)head('À vérifier',true);const p=node('p','mini check'+(good?'':' late'));p.append(UI.icon(good?'check':'warn',16),node('span','',good?'Mêmes totaux que ton tableau':'Une ligne a une date ou un montant que le tableau lit autrement'));box.append(p)}
    if(!lines.length)box.append(node('p','mini','Rien à exporter pour '+periodName(b.year)+'.'));
    else box.append(button('Exporter '+periodName(b.year),'btn soft wide',()=>send(lines,fileName(period)),'up'));
    return out;
  }
  async function send(lines,name){
    const out=new File([csv(lines)],name,{type:'text/csv'});
    if(!navigator.canShare?.({files:[out]})){download(out,name);return}
    try{await navigator.share({files:[out]})}catch(error){if(error.name!=='AbortError')download(out,name)}
  }

  // ---- What earns ----
  function earns(){
    const e=earnings(base().rows,by),{box:out,body:box}=fold('earn','Ce qui rapporte',e.shown[0]?capital(e.shown[0].name):''),tabs=node('div','chips even'),name=GROUPS.find(([k])=>k===by)[1];
    for(const [k,label] of GROUPS){const t=button(label,'',()=>{by=k;draw()});t.setAttribute('aria-pressed',String(k===by));tabs.append(t)}
    box.append(tabs);
    for(const g of e.shown.slice(0,8)){
      const l=node('div','rank'),t=node('div','home-text');t.append(node('strong','',capital(g.name)),node('small','',plural(g.count,'vente')+(g.days===null?'':', '+(g.days?'en '+plural(g.days,'jour')+' environ':'le jour même'))));
      const v=node('span','rank-value'+(g.average<0?' late':''));v.append(node('strong','',signed(g.average)),node('small','','par vente'));l.append(t,v);box.append(l);
    }
    const what={cat:'catégorie',brand:'marque',place:'lieu'}[by];
    if(e.few)box.append(node('p','mini',(e.shown.length?plural(e.few,'autre '+what,by==='place'?'autres lieux':'autres '+what+'s')+' à moins de ':'Aucun'+(by==='place'?'':'e')+' '+what+' n’a encore ')+ENOUGH+' ventes, c’est trop peu pour conclure.'));
    box.append(node('p','mini',e.count?plural(e.count,'article vendu','articles vendus')+', encaissés ou non, sans les retours : '+euros(e.total,true)+' de bénéfice.':'Aucune vente pour le moment.'));
    tabs.setAttribute('aria-label',name);return out;
  }

  // ---- What sleeps ----
  function sleeps(){
    const s=sleeping(base().rows,base().delay),{box:out,body:box}=fold('sleep','Ce qui dort',s.old.count?s.old.count+' à revoir':''),list=node('dl','facts'),put=(name,x)=>{const p=node('div','pair');p.append(node('dt','',name),node('dd','',plural(x.count,'article')+', '+euros(x.cost,true)));list.append(p)};
    put('Stock à vendre',s.stock);put('Pas encore en ligne',s.never);put('En ligne, à revoir',s.old);box.append(list,node('p','mini','Les montants sont ce que ces articles t’ont coûté.'));
    if(s.old.count){
      box.append(node('h3','','En ligne depuis le plus longtemps'));
      for(const r of s.old.rows.slice(0,5)){
        const b=node('button','rank'),t=node('div','home-text'),d=age(r),price=shownPrice(r);b.type='button';b.dataset.key='a'+r.n;b.onclick=()=>openArticle(r);
        t.append(node('strong','',nameOf(r)),node('small','',plural(d??0,'jour')+(price===null?'':' · '+euros(price))));b.append(UI.numberTag(r.n),t,UI.icon('next',18));box.append(b);
      }
      if(s.old.count>5)box.append(button('Voir les '+s.old.count+' annonces','btn soft wide',()=>openList('revoir'),'list'));
    }
    return out;
  }

  function draw(){
    if(box.hidden)return;
    const b=shown().balance,focus=box.contains(document.activeElement)?document.activeElement.dataset.key:null,head=node('div','view-head'),go=button('','icon-btn',back,'back');go.setAttribute('aria-label','Retour à l’accueil');head.append(go,node('h1','','Comptes'));
    const parts=[head];
    if(!b)parts.push(node('p','notice',base()?'L’onglet Bilan mensuel du tableau n’est pas lisible. Remets ses titres et son année.':'Choisis d’abord ton tableau dans Réglages.'));
    else{
      // The reminder asks for one quarter: it is shown as soon as its year has been read.
      if(wanted&&b.year===wanted.year){month=wanted.quarter*3-1;wanted=null}
      month??=firstMonth(b);const last=earlier()?.balance.year;
      if(last){const years=node('div','segments years');years.setAttribute('role','group');years.setAttribute('aria-label','Année des comptes');for(const y of [last,last+1]){const t=button(String(y),'',()=>{year=y;month=wanted=null;draw()});t.setAttribute('aria-pressed',String(y===b.year));years.append(t)}parts.push(years)}
      const tabs=node('div','segments');for(const [k,label] of [['mois',capital(monthName(month))],['trimestre','Trimestre'],['annee','Année']]){const t=button(label,'',()=>choose(k));t.setAttribute('aria-pressed',String(k===view));tabs.append(t)}
      parts.push(tabs);const now=new Date().getFullYear(),set=base().balance.year;if(set!==now)parts.push(node('p','notice','Le bilan du tableau est réglé sur '+set+'. Pour voir '+now+', change l’année dans Bilan mensuel.'));
      if(wanted&&!loading&&details?.at>=base().at)parts.push(node('p','notice','Le '+quarterName(wanted.quarter)+' '+wanted.year+' n’est pas lisible. Remets un moment '+wanted.year+' dans Bilan mensuel, ou ajoute les onglets Bilan '+wanted.year+' et Déclarations '+wanted.year+'.'));
      parts.push(summary(b),chart(b));if(waiting())parts.push(node('p','notice',plural(waiting(),'saisie')+' pas encore dans le tableau : les totaux ne '+(waiting()>1?'les':'la')+' comptent pas.'));
      parts.push(...figures(b));if(view!=='annee')parts.push(declaration(b));parts.push(file(b),earns(),sleeps(),node('p','mini','Avant cotisations et impôt. Chiffres de ton tableau.'));
      const sync=node('button','home-sync');sync.type='button';sync.dataset.key='sync';sync.append(node('span','',reading()||loading?'Lecture du tableau…':problem||'Tableau lu '+clock(base().at)),node('strong','',G.valid()?'Relire':'Reconnecter'));sync.onclick=()=>{asked=0;reload()};parts.push(sync);
    }
    box.replaceChildren(...parts);if(focus)[...box.querySelectorAll('[data-key]')].find(e=>e.dataset.key===focus)?.focus({preventScroll:true});
    load();
  }
  return {draw,open(due){view=due?'trimestre':'mois';month=null;wanted=due||null;year=due?.year??null;unfolded.clear();if(due)unfolded.add('declare');draw()}};
}
