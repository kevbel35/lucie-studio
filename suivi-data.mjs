// The tracking sheet as the phone sees it. Pure functions: no page, no network. What may be written is decided in suivi-ecriture.mjs.
export const RANGES=["'Ventes'!A8:AI2000","'À republier'!B2:F2","'Bilan mensuel'!A3:K29"];
export const COLUMNS={
  n:'Numéro',draft:'Brouillon prêt',sold:'Vendu',cat:'Catégorie',brand:'Marque',name:'Article / lot',size:'Taille',cond:'État',bought:'Date d’achat',place:'Lieu d’achat',cost:'Coût d’achat (€)',
  pay:'Paiement de l’achat',wallet:'Part solde Vinted (€)',card:'Part carte bancaire (€)',refund:'Montant remboursé (€)',refundAt:'Date de remboursement',
  price:'Prix annoncé (€)',first:'Date de mise en ligne',vinted:'En ligne sur Vinted',ebay:'En ligne sur eBay',site:'Plateforme de vente',soldAt:'Date de vente',sale:'Prix de vente (€)',lot:'N° de lot',
  paidAt:'Date d’encaissement',back:'Retour / annulation',net:'Net reçu (€)',profit:'Bénéfice (€)',status:'Statut',check:'Contrôle',onVinted:'Date publication Vinted',onEbay:'Date publication eBay',notes:'Notes / lien'
};
const DATES=['bought','first','soldAt','paidAt','refundAt','onVinted','onEbay'],MONEY=['cost','wallet','card','price','sale','refund','net','profit'],TICKS=['draft','sold','vinted','ebay'];
// One colour and one word per state, everywhere in the app.
export const STATES={
  preparer:{label:'À préparer',kind:'grey',icon:'cam',from:'Acheté'},pret:{label:'Prêt à publier',kind:'blue',icon:'up',from:'Acheté'},ligne:{label:'En ligne',kind:'',icon:'tag',from:'En ligne'},
  encaisser:{label:'À encaisser',kind:'amber',icon:'euro',from:'Vendu'},encaisse:{label:'Encaissé',kind:'grey',icon:'check',from:'Encaissé'},retour:{label:'Retour',kind:'red',icon:'rot',from:'Vendu'},inconnu:{label:'État à vérifier',kind:'red',icon:'warn',from:'Acheté'}
};
const STATUS={'à préparer':'preparer','à publier':'pret','en ligne':'ligne','à encaisser':'encaisser','encaissée':'encaisse','retour / annulation':'retour'};
const words=s=>String(s??'').trim().replace(/\s+/g,' ');
const title=s=>words(s).replaceAll("'",'’');
export const plain=s=>words(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
export function amount(v){
  if(typeof v==='number')return Number.isFinite(v)?v:null;
  const s=String(v??'').replace(/[€\s\u202f]/g,'').replace(',','.');
  return /^-?\d+(\.\d+)?$/.test(s)?Number(s):null;
}
// Google counts days from 30 December 1899. A date typed as text is read too.
export const dayOf=(d=new Date())=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5+25569;
export const dateOfDay=day=>new Date((day-25569)*864e5);
function day(v){
  if(typeof v==='number')return v>30000?Math.floor(v):null;
  const m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(words(v));
  return m?Date.UTC(+m[3],m[2]-1,+m[1])/864e5+25569:null;
}
const yes=v=>v===true||/^(true|vrai)$/i.test(words(v));
export const isTick=k=>TICKS.includes(k);
// One cell as the app understands it: null when it is empty, not ticked or unreadable.
export function cellValue(k,v){
  const value=DATES.includes(k)?day(v):MONEY.includes(k)?amount(v):TICKS.includes(k)?yes(v):words(v);
  return value===''||value===false?null:value;
}
// Columns are found by their title, never by a remembered position.
export function locate(sales){
  const header=(sales[0]||[]).map(title),at=Object.fromEntries(Object.entries(COLUMNS).map(([k,name])=>[k,header.indexOf(name)])),missing=Object.keys(COLUMNS).filter(k=>at[k]<0);
  if(missing.length)throw Error('Colonne introuvable dans Ventes : '+missing.map(k=>COLUMNS[k]).join(', ')+'. Remets son titre d’origine dans le tableau.');
  return at;
}
export const FIRST_ROW=9;
export const numberOf=(line,at)=>{const n=Number(words(line[at.n]));return Number.isSafeInteger(n)&&n>0?n:null};
// Unreadable text stays visible as text, so that it is never silently replaced.
export const readCell=(k,raw)=>{const v=cellValue(k,raw);return v===null&&!isTick(k)&&String(raw??'').trim()?String(raw).trim():v};
export const same=(k,a,b)=>{a=readCell(k,a);b=readCell(k,b);return typeof a==='number'&&typeof b==='number'?Math.abs(a-b)<.005:a===b};
export const rawOf=(line,at)=>Object.fromEntries(Object.keys(COLUMNS).map(k=>[k,line[at[k]]??'']));
export function findLine(sales,at,n){
  const lines=[];sales.slice(1).forEach((line,i)=>{if(numberOf(line,at)===n)lines.push({row:i+FIRST_ROW,line})});
  if(!lines.length)return {refused:'Le n° '+n+' n’est plus dans le tableau.',absent:true};
  if(lines.length>1)return {refused:'Le n° '+n+' est sur deux lignes du tableau. Corrige-le d’abord.'};
  return {row:lines[0].row,raw:rawOf(lines[0].line,at)};
}
export function letters(i){let s='';for(i++;i>0;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s}
export const cents=v=>Math.round(v*100);
// A total shared to the cent: the shares always add up to it. Without weights, equal shares.
export function share(total,weights){
  const all=cents(total),sum=weights.reduce((s,w)=>s+w,0),exact=weights.map(w=>all*(sum>0?w/sum:1/weights.length)),parts=exact.map(Math.floor);
  const order=exact.map((x,i)=>[x-parts[i],i]).sort((a,b)=>b[0]-a[0]||a[1]-b[1]);
  for(let left=all-parts.reduce((s,x)=>s+x,0),i=0;left>0;left--,i++)parts[order[i][1]]++;
  return parts.map(x=>x/100);
}
export function onlineSince(r){const dates=[r.vinted&&r.onVinted,r.ebay&&r.onEbay].filter(Boolean);return dates.length?Math.min(...dates):r.first}
export function parseStock(valueRanges){
  if(valueRanges?.length!==RANGES.length)throw Error('Lecture du tableau incomplète. Réessaie.');
  const [sales,delays,balance]=valueRanges.map(r=>r.values||[]),at=locate(sales);
  const rows=[],seen=new Map();let top=0;
  sales.slice(1).forEach((line,i)=>{
    const n=numberOf(line,at);if(n>top)top=n;
    if(!n||!words(line[at.name]))return;
    const r={row:i+FIRST_ROW,n};
    for(const k of Object.keys(COLUMNS))if(k!=='n'){const value=cellValue(k,line[at[k]]);if(value!==null)r[k]=value}
    r.state=STATUS[(r.status||'').toLowerCase()]||'inconnu';
    // The two frozen facts the lists need, so that opening the app does no work on the texts.
    r.online=onlineSince(r);
    if(seen.has(n)){r.twice=true;seen.get(n).twice=true}else seen.set(n,r);
    rows.push(r);
  });
  const limit=v=>amount(v)>=1?amount(v):14,line=delays[0]||[];
  return {rows,top,delay:{vinted:limit(line[0]),ebay:limit(line[4])},balance:readBalance(balance)};
}
const MONTHS=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
export const monthName=i=>MONTHS[i];
// One line of « Bilan mensuel », always in this order.
const BALANCE=['Encaissements nets (€)','Marge après frais (€)','Ventes encaissées (€)','Remboursements (€)','Coût vendu net des retours (€)','Marge des ventes (€)','Achats de stock (€)','Vitrine / publicité (€)','Autres frais (€)','Solde de trésorerie (€)'];
// The totals are those of the sheet, never a second calculation.
export function readBalance(values){
  const year=amount(values[0]?.[1]),top=values.findIndex(r=>title(r?.[0])==='Période');
  if(!year||top<0)return null;
  const header=values[top].map(title),at=BALANCE.map(name=>header.indexOf(name));
  if(at[0]<0||at[1]<0)return null;
  const line=r=>at.map(i=>i<0?null:amount(r?.[i])),below=values.slice(top+13),named=name=>below.find(r=>title(r?.[0])===name);
  return {year,months:MONTHS.map((_,i)=>line(values[top+1+i])),quarters:['T1','T2','T3','T4'].map(q=>line(named(q))),total:line(named('Total annuel'))};
}
// ---- The quarterly declaration: only a reminder, asked for by the user ----
// Quarter that has just ended, with its last official day, while there is still something to do about it.
export function quarterDue(date=new Date()){
  const y=date.getFullYear(),q=Math.floor(date.getMonth()/3)||4,year=q===4?y-1:y,end=lastDay(year,q);
  return date<new Date(end.getFullYear(),end.getMonth(),end.getDate()+16)?{year,quarter:q,end}:null;
}
export const lastDay=(year,quarter)=>new Date(year,quarter*3+1,0);
export const quarterName=q=>q===1?'1er trimestre':q+'e trimestre';
export function monthTotals(stock,date=new Date()){
  const b=stock.balance,m=b&&b.year===date.getFullYear()?b.months[date.getMonth()]:null;
  return m&&m[0]!==null?{net:m[0],margin:m[1]}:null;
}
// ---- State, age, search and order ----
export const since=r=>({preparer:r.bought,pret:r.bought,ligne:r.online,encaisser:r.soldAt,encaisse:r.paidAt,retour:r.soldAt})[r.state]??null;
export const age=(r,today=dayOf())=>{const d=since(r);return d===null?null:Math.max(0,today-d)};
export const shownPrice=r=>r.sale??r.price??null;
export const profitOf=r=>r.sale!==undefined?r.profit??null:r.price!==undefined&&r.cost!==undefined?Math.round((r.price-r.cost)*100)/100:null;
export const incomplete=r=>!!r.twice||/^à vérifier/i.test(r.check||'')||r.state==='inconnu';
export const toReview=(r,delay,today=dayOf())=>r.state==='ligne'&&(!!r.vinted&&today-r.onVinted>=delay.vinted||!!r.ebay&&today-r.onEbay>=delay.ebay);
export const LISTS=[['tous','Tous'],['preparer','À préparer'],['pret','Prêts à publier'],['ligne','En ligne'],['encaisser','À encaisser'],['encaisse','Encaissés'],['retour','Retours à suivre'],['revoir','Annonces à revoir'],['completer','Fiches à compléter']];
export const inList=(r,list,delay,today)=>list==='tous'||(list==='revoir'?toReview(r,delay,today):list==='completer'?incomplete(r):r.state===list);
export function counts(stock,today=dayOf()){
  const c=Object.fromEntries(LISTS.map(([k])=>[k,0]));
  for(const r of stock.rows)for(const [k] of LISTS)if(inList(r,k,stock.delay,today))c[k]++;
  return c;
}
const indexed=new WeakMap();
const indexOf=r=>{let i=indexed.get(r);if(!i)indexed.set(r,i=plain([r.brand,r.name,r.size,r.cat,r.place,r.lot].join(' ')).split(/[^a-z0-9]+/).filter(Boolean));return i};
// Every word must be found. « M » or « 42 » is a size or a whole word, never the middle of another one.
export function matches(r,query){
  const asked=plain(query).split(/[^a-z0-9]+/).filter(Boolean);
  return asked.every(w=>/^\d+$/.test(w)&&String(r.n).startsWith(String(Number(w)))||indexOf(r).some(x=>w.length<3?x===w:x.startsWith(w)));
}
export const SORTS=[['recent','Numéro le plus récent'],['ancien','Depuis le plus longtemps dans cet état'],['prix','Prix le plus élevé'],['benefice','Meilleur bénéfice']];
export function pick(stock,{list='tous',query='',sort='',today=dayOf()}={}){
  // What waits is shown oldest first, unless another order was chosen.
  const order=sort||(['encaisser','revoir','retour'].includes(list)?'ancien':'recent'),number=/^\d+$/.test(query.trim())?Number(query):null;
  const key={recent:r=>r.n,ancien:r=>age(r,today)??-1,prix:r=>shownPrice(r)??-1,benefice:r=>profitOf(r)??-1e6}[order];
  return stock.rows.filter(r=>inList(r,list,stock.delay,today)&&(!query.trim()||matches(r,query)))
    .map(r=>[r,key(r)]).sort(([a,x],[b,y])=>(b.n===number)-(a.n===number)||y-x||b.n-a.n).map(([r])=>r);
}
export function tasks(stock,today=dayOf()){
  const of=list=>stock.rows.filter(r=>inList(r,list,stock.delay,today)),due=of('encaisser'),back=of('retour');
  const oldest=Math.max(0,...due.map(r=>age(r,today)??0));
  return {
    encaisser:{count:due.length,total:Math.round(due.reduce((s,r)=>s+(r.net??r.sale??0),0)*100)/100,oldest},
    retour:{count:back.length,numbers:back.map(r=>r.n)},pret:{count:of('pret').length},revoir:{count:of('revoir').length},completer:{count:of('completer').length}
  };
}

// ---- New numbers and records to complete ----
export const topNumber=stock=>Math.max(stock.top||0,0,...stock.rows.map(r=>r.n));
// Always after the last one, so that a missing number is never given to another article.
export function freeNumber(stock,taken=[]){const used=new Set(taken);let n=Math.max(topNumber(stock),...taken.filter(x=>x<=topNumber(stock)+200))+1;while(used.has(n))n++;return n}
export function badNumber(stock,n,taken=[]){
  if(!Number.isSafeInteger(n)||n<1||n>999999)return 'Écris un numéro d’article.';
  if(stock.rows.some(r=>r.n===n)||taken.includes(n))return 'Le n° '+n+' est déjà pris.';
  return n<=topNumber(stock)?'Le n° '+n+' manque dans le tableau. Il ne doit pas être réutilisé.':'';
}
const FIELDS={'catégorie':['cat'],'marque':['brand'],'taille':['size'],'état':['cond'],'date d’achat':['bought'],'coût d’achat':['cost'],'prix annoncé':['price'],'date de mise en ligne':['first'],'prix de vente':['sale'],'plateforme de vente':['site'],'date de vente':['soldAt'],'répartition du paiement':['wallet','card'],'date vinted':['onVinted'],'date ebay':['onEbay']};
// What « Contrôle » asks for: the fields the phone can fill, and what must be looked at in the sheet.
export function missing(r){
  const m=/^à vérifier\s*:\s*(.*)$/i.exec(r.check||''),out={fields:[],other:[]};
  for(const label of m?m[1].split('·').map(title).filter(Boolean):[]){const f=FIELDS[label.toLowerCase()];if(f)out.fields.push({label,keys:f});else out.other.push(label)}
  return out;
}
