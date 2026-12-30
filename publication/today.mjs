// « À faire aujourd’hui » : calculé depuis le suivi, en lecture seule. Aucune action sur Vinted ni sur le tableau.
import {SHEET_ID,request,columns,normalizeNumber,stockReasons} from './stock.mjs';
const RANGES=["'Ventes'!A8:AI2000","'Archive finalisation'!A1:C2000"],DELAY_RANGE="'À republier'!A2:B2",SALES_TAB=708878175,FIRST_ROW=9;
const COLUMNS=['Numéro','Marque','Article / lot','Coût d’achat (€)','Brouillon prêt','Prix annoncé (€)','Date de mise en ligne','En ligne sur Vinted','En ligne sur eBay','Vendu','Date de vente','Date d’encaissement','Contrôle','Date publication Vinted'];
export const DEFAULTS={relistDays:30,margin:3,cashDays:14};
export const GROUPS=[['return','Retours à suivre'],['fix','Lignes à corriger dans le suivi'],['cash','À encaisser'],['publish','Prêts à publier'],['unsold','Annonces à revoir']];

const isTrue=v=>v===true||/^(true|vrai)$/i.test(String(v??'').trim());
const blank=v=>v==null||String(v).trim()==='';
// La raison tient sur une ligne dans la liste ; le détail s’ouvre en touchant l’article.
const dayMonth=serial=>dateText(serial).slice(0,5);
const capital=text=>text[0].toUpperCase()+text.slice(1);
const plural=(n,word)=>`${n} ${word}${n>1?'s':''}`;
// Les dates sont comptées en jours depuis le 30/12/1899, comme dans Google Sheets.
export const serialOf=date=>Math.round(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/864e5)+25569;
// Les formats sont gardés : les recréer à chaque ligne ralentit l’ouverture du panneau.
const DATE=new Intl.DateTimeFormat('fr-FR',{timeZone:'UTC'});
export const dateText=serial=>DATE.format(new Date((serial-25569)*864e5));
function serial(value){
 if(typeof value==='number')return value>=36526&&value<73051?Math.floor(value):null;
 const m=/^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(String(value??''));if(!m)return null;
 const time=Date.UTC(+m[3],m[2]-1,+m[1]),d=new Date(time);return d.getUTCMonth()===m[2]-1&&d.getUTCDate()===+m[1]?time/864e5+25569:null;
}
function amount(value){
 if(typeof value==='number')return Number.isFinite(value)&&value>=0?value:null;
 const s=String(value??'').replace(/[\s\u00a0\u202f€]/g,'').replace(',','.');return /^\d+(\.\d+)?$/.test(s)?Number(s):null;
}
// Même écriture que dans l’appli : « 12 € » s’il est rond, « 9,50 € » sinon.
const MONEY=[0,2].map(digits=>new Intl.NumberFormat('fr-FR',{minimumFractionDigits:digits,maximumFractionDigits:digits}));
export const euros=value=>{const n=Math.round(value*100)/100;return MONEY[Number.isInteger(n)?0:1].format(n)+'\u00a0€';};

// Une ligne simplifiée par article. Les numéros en double ne donnent qu’une ligne, déjà signalée comme incohérente.
export function parseRows(values,archive){
 const header=(values?.[0]||[]).map(h=>typeof h==='string'?h.trim().replaceAll("'",'’'):h),ix=columns([header],COLUMNS,'Ventes'),reasons=stockReasons(values,archive),rows=[],seen=new Set(),size=header.indexOf('Taille');
 values.slice(1).forEach((r,i)=>{
  const [number,brand,item,cost,draft,price,listed,vinted,ebay,sold,saleDate,paid,check,published]=ix.map(c=>r[c]),n=normalizeNumber(number);if(!n||seen.has(n))return;seen.add(n);
  const control=String(check??'').trim();if(![brand,item,sold].some(v=>!blank(v)))return;
  rows.push({number:n,line:FIRST_ROW+i,name:[brand,item].map(v=>String(v??'').trim()).filter(Boolean).join(' — '),brand:String(brand??'').trim(),item:String(item??'').trim(),size:size<0?'':String(r[size]??'').trim(),reason:reasons.get(n),cost:amount(cost),price:amount(price),draft:isTrue(draft),vinted:isTrue(vinted),ebay:isTrue(ebay),sold:isTrue(sold),online:serial(published)??serial(listed),saleDate:serial(saleDate),paid:!blank(paid),check:/^à vérifier/i.test(control)?control:''});
 });
 return rows;
}

// Baisse de 10 %, puis 20 % après deux délais, à l’euro inférieur et jamais sous coût d’achat + marge minimum.
export function priceAdvice(row,days,settings){
 if(row.price===null||row.price===0)return {text:'Prix annoncé illisible : aucun prix conseillé.'};
 if(row.cost===null)return {text:'Coût d’achat absent : aucun prix conseillé.'};
 const floor=Math.ceil((row.cost+settings.margin)*100-1e-6)/100,cut=days>=2*settings.relistDays?.8:.9,target=Math.max(Math.min(Math.floor(row.price*cut+1e-9),row.price-1),floor);
 if(target>=row.price)return {text:`Garde ${euros(row.price)} : c’est déjà ton minimum (achat ${euros(row.cost)} + marge ${euros(settings.margin)}).`};
 return {price:target,text:`Prix conseillé : ${euros(target)} au lieu de ${euros(row.price)}. Il te resterait ${euros(target-row.cost)}.`};
}

// Dernière publication confirmée dans Lucie, par numéro.
export function lastPublications(history=[]){
 const map=new Map();for(const h of history){const n=normalizeNumber(h?.article),at=new Date(h?.at);if(!n||Number.isNaN(at.getTime()))continue;const s=serialOf(at);if(!(map.get(n)>=s))map.set(n,s);}return map;
}
const latest=(row,published)=>Math.max(row.online??0,published.get(row.number)??0)||null;

export function buildTasks(rows,{today,settings=DEFAULTS,history=[]}){
 const tasks=[],published=lastPublications(history);
 const add=(group,row,mark,weight,text,short,extra={})=>tasks.push({key:[group,row.number,mark].join('|'),group,number:row.number,name:row.name,line:row.line,weight,text,short,...extra});
 for(const row of rows){
  const {reason}=row,note=row.check?` Ton suivi signale « ${row.check} ».`:'';
  if(reason.startsWith('retour non terminé')){add('return',row,reason,row.saleDate?today-row.saleDate:0,reason.replace(/^retour non terminé : /,'')+(row.saleDate?`, vendu le ${dateText(row.saleDate)}.`:'.'),reason.replace(/^retour non terminé : /,'')+(row.saleDate?` · vendu le ${dayMonth(row.saleDate)}`:''));continue;}
  if(reason&&reason!=='vendu'){add('fix',row,reason,0,capital(reason)+'.',capital(reason.replace(/^ligne incohérente : /i,'')));continue;}
  if(row.sold){
   if(row.paid)continue;
   if(row.saleDate===null||row.saleDate>today){add('fix',row,'date de vente',0,'Vendu, mais la date de vente est absente, illisible ou dans le futur.','Date de vente à corriger');continue;}
   const days=today-row.saleDate;if(days>=settings.cashDays)add('cash',row,row.saleDate,days,`Vendu le ${dateText(row.saleDate)}, pas encore encaissé après ${plural(days,'jour')}.`,`Vendu depuis ${plural(days,'jour')}`);
   continue;
  }
  const local=published.get(row.number);
  if(row.vinted){
   const since=latest(row,published);
   if(since===null||since>today){add('fix',row,'date en ligne',0,'En ligne sur Vinted, mais la date de publication est absente, illisible ou dans le futur.','Date de publication à corriger');continue;}
   const days=today-since;if(days>=settings.relistDays){const advice=priceAdvice(row,days,settings);add('unsold',row,since,days,`En ligne depuis ${plural(days,'jour')} (${dateText(since)}). ${advice.text}${note}`,plural(days,'jour')+(advice.price===undefined?'':` · conseillé ${euros(advice.price)}`),{prepare:true});}
  }else if(row.draft&&!row.ebay){
   if(local&&local>=(row.online??0)){add('fix',row,'publié '+local,0,`Publié dans Lucie le ${dateText(local)}, mais pas coché « En ligne sur Vinted » dans ton suivi.`,'À cocher en ligne dans ton suivi');continue;}
   add('publish',row,row.online??'nouveau',row.price===null?-1:row.online??0,(row.online?`Retiré de Vinted, dernière mise en ligne le ${dateText(row.online)}.`:'Brouillon prêt, jamais mis en ligne.')+(row.price===null?' Il manque le prix annoncé.':'')+note,row.price===null?'Il manque le prix':row.online?`Retiré, en ligne le ${dayMonth(row.online)}`:'Jamais mis en ligne',{prepare:true});
  }
 }
 const order=GROUPS.map(g=>g[0]);
 return tasks.sort((a,b)=>order.indexOf(a.group)-order.indexOf(b.group)||b.weight-a.weight||Number(a.number)-Number(b.number));
}

// Une ligne masquée revient d’elle-même si le suivi change (sa clé change) ou à la fin du report.
export function splitTasks(tasks,marks={},today){const hidden=t=>{const m=marks[t.key];return Boolean(m)&&(m.state==='done'||m.until>today);};return {visible:tasks.filter(t=>!hidden(t)),hidden:tasks.filter(hidden)};}

// Avant une nouvelle annonce : refus si l’article n’est plus vendable, sinon ce que Kevin doit confirmer.
export function relistCheck(row,number,{today,settings=DEFAULTS,history=[]}){
 if(row?.reason)return {blocked:row.reason,warnings:[]};
 const warnings=[],since=latest(row||{number},lastPublications(history)),days=since===null?null:today-since;
 if(since!==null)warnings.push(`Dernière mise en ligne : ${dateText(since)}, il y a ${plural(Math.max(0,days),'jour')}.`);
 if(days!==null&&days<settings.relistDays)warnings.push(`C’est récent : ton délai est de ${settings.relistDays} jours. Vinted interdit les remises en ligne répétées.`);
 if(row?.vinted||(!row&&since!==null)||(row&&since!==null&&since>(row.online??0)))warnings.push('L’article paraît encore en ligne. Vinted accepte une seule annonce par article : supprime l’ancienne avant de continuer.');
 return {warnings};
}

export async function readToday(session,fetcher=fetch){
 const url=ranges=>`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values:batchGet?`+new URLSearchParams([...ranges.map(r=>['ranges',r]),['valueRenderOption','UNFORMATTED_VALUE']]);
 const data=await request(session,url(RANGES),fetcher);if(data.valueRanges?.length!==RANGES.length)throw Error('Lecture du suivi incomplète.');
 const rows=parseRows(data.valueRanges[0].values,data.valueRanges[1].values);
 // Le délai choisi dans l’onglet « À republier » sert de réglage par défaut ; son absence ne bloque rien.
 let sheetDays=null;try{const [label,days]=(await request(session,url([DELAY_RANGE]),fetcher)).valueRanges[0].values[0];if(label==='Vinted'&&Number.isInteger(days)&&days>0&&days<=365)sheetDays=days;}catch{}
 return {rows,sheetDays};
}
export const rowLink=line=>`https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=${SALES_TAB}&range=A${line}`;
