// The accounts: what the sheet says, the lines behind each total, what sells and what sleeps. Pure functions: no page, no network.
import {amount,cellValue,cents,dateOfDay,dayOf,plain,readBalance,toReview} from './suivi-data.mjs';
import {TABS} from './suivi-registres.mjs';
export const DETAILS=["'Déclarations trimestrielles'!A3:G13",TABS.depenses,TABS.historique];
const text=v=>String(v??'').trim(),title=v=>text(v).replace(/\s+/g,' ').replaceAll("'",'’'),day=v=>cellValue('soldAt',v);
function places(values,names,tab){
  const header=(values[0]||[]).map(title),at=names.map(name=>header.indexOf(name)),lost=names.filter((_,i)=>at[i]<0);
  if(lost.length)throw Error('Colonne introuvable dans '+tab+' : '+lost.join(', ')+'.');
  return at;
}
function readDeclared(quarters){
  const top=quarters.findIndex(r=>title(r?.[0])==='Trimestre'),q=places(quarters.slice(Math.max(0,top)),['CA encaissé (€)','Remboursements liés (€)','Solde après remboursements (€)'],'Déclarations trimestrielles');
  const row=name=>quarters.find(r=>title(r?.[0])===name)||[];
  return {year:amount(quarters[0]?.[1]),quarters:['T1','T2','T3','T4'].map(name=>q.map(i=>amount(row(name)[i]))),priceless:amount(row('Encaissements sans prix de vente')[3])||0};
}
// A finished year keeps its own two tabs, « Bilan 2026 » and « Déclarations 2026 », so that it stays readable once the sheet has moved on.
export const yearTabs=year=>[`'Bilan ${year}'!A3:K29`,`'Déclarations ${year}'!A3:G13`];
export function parseYear(valueRanges,year){
  const [totals,quarters]=(valueRanges||[]).map(r=>r.values||[]),balance=totals?readBalance(totals):null;
  if(!balance||!quarters)return null;
  const declared=readDeclared(quarters);
  return balance.year===year&&declared.year===year?{balance,declared}:null;
}
export function parseDetails(valueRanges){
  if(valueRanges?.length!==DETAILS.length)throw Error('Lecture des comptes incomplète. Réessaie.');
  const [quarters,spent,past]=valueRanges.map(r=>r.values||[]),declared=readDeclared(quarters);
  const e=places(spent,['Date','Plateforme','Type','Montant payé (€)','Mode de paiement','N° article','Description'],'Dépenses');
  const h=places(past,['Numéro article','Article','Prix de vente (€)','Date d’encaissement','Montant remboursé (€)','Date de remboursement','Comptabilisation'],'Historique transactions');
  return {
    declared,
    expenses:spent.slice(1).filter(l=>day(l[e[0]])!==null&&amount(l[e[3]])!==null).map(l=>({day:day(l[e[0]]),site:text(l[e[1]]),type:text(l[e[2]]),amount:amount(l[e[3]]),pay:text(l[e[4]]),n:text(l[e[5]]),label:text(l[e[6]])})),
    past:past.slice(1).filter(l=>text(l[h[6]])==='Archivée').map(l=>({n:text(l[h[0]]),label:text(l[h[1]]),sale:amount(l[h[2]]),paidAt:day(l[h[3]]),refund:amount(l[h[4]]),refundAt:day(l[h[5]])}))
  };
}

// ---- A period: a month, a quarter or the whole year ----
export const quarterOf=month=>Math.floor(month/3)+1;
export function bounds({year,view,month}){
  const from=view==='annee'?0:view==='trimestre'?quarterOf(month)*3-3:month,length=view==='annee'?12:view==='trimestre'?3:1;
  return [dayOf(new Date(year,from,1)),dayOf(new Date(year,from+length,1))-1];
}
export const lineOf=(balance,{view,month})=>view==='annee'?balance.total:view==='trimestre'?balance.quarters?.[quarterOf(month)-1]:balance.months[month];
export function lineBefore(balance,{view,month}){
  const line=view==='mois'&&month>0?balance.months[month-1]:view==='trimestre'&&month>2?balance.quarters?.[quarterOf(month)-2]:null;
  return line&&line.some(v=>v)?line:null;
}

// ---- The lines behind the totals, dated the way the formulas of the sheet date them ----
export const KINDS={recette:'Recette',remboursement:'Remboursement',achat:'Achat de stock',depense:'Dépense'};
export function movements(rows,details,[from,to]){
  const out=[],add=(kind,day,value,more)=>{if(typeof day==='number'&&typeof value==='number'&&value&&day>=from&&day<=to)out.push({kind,day,amount:value,n:'',label:'',site:'',pay:'',note:'',...more})};
  for(const r of rows){
    const label=[r.brand,r.name].filter(Boolean).join(' · ');
    add('recette',r.paidAt,r.sale,{n:r.n,label,site:r.site||'',note:r.lot||''});add('remboursement',r.refundAt,r.refund,{n:r.n,label,site:r.site||'',note:r.back||''});add('achat',r.bought,r.cost,{n:r.n,label,site:r.place||'',pay:r.pay||''});
  }
  for(const p of details.past){const more={n:p.n,label:p.label,note:'Vente archivée'};add('recette',p.paidAt,p.sale,more);add('remboursement',p.refundAt,p.refund,more)}
  for(const e of details.expenses)add('depense',e.day,e.amount,{n:e.n,label:e.label||e.type,site:e.site,pay:e.pay,note:e.type});
  const order=Object.keys(KINDS);
  return out.sort((a,b)=>a.day-b.day||order.indexOf(a.kind)-order.indexOf(b.kind)||a.n-b.n);
}
const plus=(a,b)=>a===null||b===null||a===undefined||b===undefined?null:a+b;
// Each kind of line must add up to the total of the sheet, to the cent.
export function compare(lines,balanceLine){
  const [,,sales,refunds,,,purchases,ads,other]=balanceLine||[],sheet={recette:sales,remboursement:refunds,achat:purchases,depense:plus(ads,other)};
  return Object.keys(KINDS).map(kind=>{
    const own=lines.filter(l=>l.kind===kind),total=own.reduce((s,l)=>s+cents(l.amount),0)/100,expected=sheet[kind]??null;
    return {kind,count:own.length,total,expected,ok:expected!==null&&cents(expected)===cents(total)};
  });
}

// ---- The file: opens in Numbers, Excel or Google Sheets ----
// A text that starts like a formula must stay a text in the spreadsheet.
const field=v=>{let s=String(v??'').replace(/\s+/g,' ').trim();if(/^[=+\-@]/.test(s))s="'"+s;return /[;"]/.test(s)?'"'+s.replaceAll('"','""')+'"':s};
const money=v=>v.toFixed(2).replace('.',',');
export function csv(lines){
  const out=lines.map(l=>[dateOfDay(l.day).toLocaleDateString('fr-FR',{timeZone:'UTC'}),KINDS[l.kind],l.n,l.label,l.site,l.pay,l.note].map(field).concat(l.kind==='recette'?[money(l.amount),'']:['',money(l.amount)]).join(';'));
  return '\ufeff'+['Date;Type;N° article;Libellé;Plateforme ou lieu;Paiement;Précision;Entrée (€);Sortie (€)',...out].join('\r\n')+'\r\n';
}
export const fileName=({year,view,month})=>'Lucie-comptes-'+year+(view==='annee'?'':view==='trimestre'?'-T'+quarterOf(month):'-'+String(month+1).padStart(2,'0'))+'.csv';

// ---- What earns, what sleeps ----
export const ENOUGH=5;
const middle=list=>{const s=[...list].sort((a,b)=>a-b),m=s.length>>1;return s.length?s.length%2?s[m]:(s[m-1]+s[m])/2:null};
export const GROUPS=[['cat','Catégorie','Sans catégorie'],['brand','Marque','Sans marque'],['place','Lieu d’achat','Sans lieu']];
export function earnings(rows,by){
  const sold=rows.filter(r=>(r.state==='encaisser'||r.state==='encaisse')&&typeof r.profit==='number'),groups=new Map(),none=GROUPS.find(([k])=>k===by)[2];
  for(const r of sold){const key=plain(r[by]);if(!groups.has(key))groups.set(key,{name:r[by]||none,rows:[]});groups.get(key).rows.push(r)}
  const all=[...groups.values()],shown=all.filter(g=>g.rows.length>=ENOUGH).map(g=>{
    const total=g.rows.reduce((s,r)=>s+cents(r.profit),0)/100,waits=g.rows.filter(r=>typeof r.soldAt==='number'&&typeof r.online==='number'&&r.soldAt>=r.online).map(r=>r.soldAt-r.online);
    return {name:g.name,count:g.rows.length,total,average:total/g.rows.length,days:waits.length>=ENOUGH?Math.round(middle(waits)):null};
  }).sort((a,b)=>b.average-a.average||b.count-a.count);
  return {count:sold.length,total:sold.reduce((s,r)=>s+cents(r.profit),0)/100,shown,few:all.length-shown.length};
}
export function sleeping(rows,delay,today=dayOf()){
  const cost=list=>list.reduce((s,r)=>s+cents(typeof r.cost==='number'?r.cost:0),0)/100,sum=list=>({count:list.length,cost:cost(list)});
  const old=rows.filter(r=>toReview(r,delay,today)).sort((a,b)=>(a.online??0)-(b.online??0)||a.n-b.n);
  return {stock:sum(rows.filter(r=>['preparer','pret','ligne'].includes(r.state))),never:sum(rows.filter(r=>r.state==='preparer'||r.state==='pret')),old:{...sum(old),rows:old}};
}
