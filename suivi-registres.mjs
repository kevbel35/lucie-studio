// The gestures that touch several lines or several tabs: purchases, expenses, parcels of several articles, returns put back in stock.
// Pure rules, taken from the script of the sheet. Each one says « fait », « refus », or gives the cells to write.
import {FIRST_ROW,cellValue,cents,dayOf,findLine,isTick,letters,numberOf,rawOf,readCell,same} from './suivi-data.mjs';
export const TABS={registre:"'Registre lots'!A1:F3000",credits:"'Rapprochement'!A6:J1006",historique:"'Historique transactions'!A5:L505",depenses:"'Dépenses'!A6:H1000"};
const PLACE={sales:['Ventes',8],registre:['Registre lots',1],credits:['Rapprochement',6],historique:['Historique transactions',5],depenses:['Dépenses',6]};
const HEADS={
  registre:['Numéro réservé','Articles','Plateforme','Jour de vente','État'],
  credits:['Date du crédit','Plateforme','Réf. paiement','N° des articles','Crédit (€)','Total ventes','Dates OK','Contrôle','Vérifié le','Notes'],
  historique:['Numéro article','Article','Prix de vente (€)','Date de vente','Date d’encaissement','Montant remboursé (€)','Date de remboursement','Notes / justificatif','Comptabilisation','Coût d’achat (€)','Marge conservée (€)','Contrôle'],
  depenses:['Date','Plateforme','Type','Montant payé (€)','Mode de paiement','Justificatif / notes','N° article','Description']
};
// The lists of the sheet itself.
export const EXPENSES=['Boost','Frais de retour','Emballages','Vitrine','Publicité','Transport','Fournitures','Autre'];
export const EXPENSE_PAY=['Solde Vinted','Carte bancaire','Espèces','PayPal','Virement','Autre'];
export const CATEGORIES=['Haut','Pantalon','Manteau','Chaussure','Vêtement','Autre'];
export const CONDITIONS=['Bon état','Très bon état','Neuf sans étiquette','Neuf avec étiquette','Satisfaisant'];
export const MIXED='Mixte : solde Vinted + carte';
export const PURCHASE_PAY=['Espèces','Carte bancaire','Solde Vinted',MIXED,'PayPal','Virement','Chèque','Autre'];
export const RECEIVED='Retour reçu',CANCELLED='Vente annulée',PLANNED='Retour prévu',NONE='Aucun';

const text=v=>String(v??'').trim(),title=v=>text(v).replaceAll("'",'’'),empty=v=>v===undefined||v===null||v==='',day=v=>cellValue('soldAt',v),money=v=>cellValue('sale',v);
const refuse=message=>({result:'refus',message}),done={result:'fait'};
const words=t=>text(t).split(/\s+/).filter(Boolean).sort().join(' ');
const lotNumber=x=>{const m=/^L(\d+)$/.exec(text(x).toUpperCase());return m?Number(m[1]):0};
export const lotCode=n=>'L'+String(n).padStart(3,'0');
function headsOk(tabs,...names){for(const k of names)if(HEADS[k].some((h,i)=>title(tabs[k][0]?.[i])!==h))throw Error('Les titres de l’onglet '+PLACE[k][0]+' ont changé. Remets-les avant de continuer.')}
const range=(tab,from,row,to)=>"'"+PLACE[tab][0]+"'!"+from+row+(to?':'+to+row:'');
// The line after the last one used, looking only at the columns typed by hand.
function after(tab,name,columns,max){let last=0;tab.forEach((line,i)=>{if(i&&columns.some(c=>!empty(line[c])))last=i});const row=last+1+PLACE[name][1];return row>max?0:row}
const lineAt=(tabs,name,row)=>tabs[name][row-PLACE[name][1]]||[];
const cell=(at,row,k,v)=>({range:range('sales',letters(at[k]),row),values:[[isTick(k)?!!v:v??'']]});
// The cells already chosen in this sending are put in the copy read, so that two gestures never take the same line.
export function apply(tabs,data){
  for(const {range:r,values} of data){
    const m=/^'(.+)'!([A-Z]+)(\d+)/.exec(r),name=Object.keys(PLACE).find(k=>PLACE[k][0]===m[1]),tab=tabs[name];if(!tab)continue;
    let c=0;for(const x of m[2])c=c*26+x.charCodeAt(0)-64;const i=m[3]-PLACE[name][1];while(tab.length<=i)tab.push([]);values[0].forEach((v,j)=>{tab[i][c-1+j]=v});
  }
}
const has=(raw,set)=>Object.entries(set).every(([k,v])=>k==='n'?Number(raw.n)===v:same(k,raw[k],v));
function allLines(op,tabs,at){const out=[];for(const n of op.ns){const f=findLine(tabs.sales,at,n);if(f.refused)return f;out.push({n,...f})}return {lines:out.sort((a,b)=>a.row-b.row)}}
const returning=raw=>!!readCell('back',raw.back)&&readCell('back',raw.back)!==NONE;

// ---- An expense: one line at the end of « Dépenses » ----
const expense=d=>[d.day,d.site,d.type,d.amount,d.pay,d.note||'',d.article||'',d.label];
function sameExpense(line,d){const v=expense(d);return day(line[0])===v[0]&&money(line[3])===v[3]&&[1,2,4,5,6,7].every(i=>text(line[i])===text(v[i]))}
const expenseRows=(op,tabs)=>tabs.depenses.map((l,i)=>i&&sameExpense(l,op.data)?i+PLACE.depenses[1]:0).filter(Boolean);
// ---- A parcel of several articles ----
const registerRow=(tabs,code)=>{const i=tabs.registre.findIndex((l,j)=>j&&Number(l[0])===lotNumber(code));return i<0?null:{row:i+1,line:tabs.registre[i]}};
const lotLines=(tabs,at,code)=>tabs.sales.slice(1).map((l,i)=>({row:i+FIRST_ROW,n:numberOf(l,at),raw:rawOf(l,at)})).filter(x=>lotNumber(x.raw.lot)===lotNumber(code)&&lotNumber(code));
const lotCredit=(tabs,code)=>{const i=tabs.credits.findIndex((l,j)=>j&&(text(l[9]).toUpperCase().split(/[ •]/)[0]===code||text(l[2]).toUpperCase()===code));return i<0?null:{row:i+PLACE.credits[1],line:tabs.credits[i]}};

export const DOSSIERS={
  depense:{
    tabs:['depenses'],where:' de Dépenses',
    examine(op,tabs){
      headsOk(tabs,'depenses');const found=expenseRows(op,tabs);
      if(op.sent&&found.length>op.count)return done;
      const row=after(tabs.depenses,'depenses',[0,1,2,3,4,5,6,7],1000);if(!row)return refuse('L’onglet Dépenses est plein.');
      return {data:[{range:range('depenses','A',row,'H'),values:[expense(op.data)]}],patch:{count:found.length,row}};
    },
    undo(op,tabs){
      headsOk(tabs,'depenses');const found=expenseRows(op,tabs);
      if(!found.length||op.sent&&found.length<op.count)return done;
      const row=found.includes(op.row)?op.row:found.at(-1);
      return {data:[{range:range('depenses','A',row,'H'),values:[Array(8).fill('')]}],patch:{count:found.length,row}};
    }
  },
  achat:{
    tabs:[],where:'',
    examine(op,tabs,at){
      const f=findLine(tabs.sales,at,op.n);
      if(!f.absent){
        if(f.raw&&has(f.raw,op.set))return done;
        return f.raw?{...refuse('Le n° '+op.n+' est déjà pris dans le tableau par « '+(text(f.raw.name)||'un article sans nom')+' ».'),taken:true}:refuse(f.refused);
      }
      const row=after(tabs.sales,'sales',[at.n,at.name],2000),line=row&&lineAt(tabs,'sales',row),raw=line&&rawOf(line,at);
      // The sheet keeps empty lines ready, with their formulas. Without them the article would escape every total.
      const online=line&&line[tabs.sales[0].map(title).indexOf('En ligne')];
      if(!row||online!==false||Object.entries(raw).some(([k,v])=>!isTick(k)&&!empty(v))||raw.sold===true)return refuse('Le tableau n’a plus de ligne vide prête pour un nouvel article. Prépare-en dans Ventes.');
      return {data:Object.entries(op.set).filter(([,v])=>!empty(v)).map(([k,v])=>cell(at,row,k,v)),patch:{row}};
    },
    undo(op,tabs,at){
      const f=findLine(tabs.sales,at,op.n);if(f.absent)return done;if(f.refused)return refuse(f.refused);
      const more=Object.entries(f.raw).some(([k,v])=>!(k in op.set)&&(isTick(k)?v===true:!empty(v)&&!['status','check','net','profit'].includes(k)));
      if(more||!has(f.raw,op.set))return refuse('L’article '+op.n+' a été complété depuis. Corrige-le dans le tableau.');
      return {data:Object.entries(op.set).filter(([,v])=>!empty(v)).map(([k])=>cell(at,f.row,k,'')),patch:{row:f.row}};
    }
  },
  lot:{
    tabs:['registre'],where:' de Ventes',back:op=>Object.fromEntries(op.ns.map(n=>[n,{...op.before[n],lot:''}])),
    examine(op,tabs,at){
      headsOk(tabs,'registre');const f=allLines(op,tabs,at);if(f.refused)return refuse(f.refused);
      const {lines}=f,want=n=>({...op.lines[n],lot:op.code});
      if(op.code&&lines.every(x=>has(x.raw,want(x.n)))&&registerRow(tabs,op.code))return done;
      for(const {n,raw} of lines){
        if(readCell('lot',raw.lot))return refuse('Le n° '+n+' fait déjà partie du lot '+text(raw.lot)+'.');
        if(cellValue('sold',raw.sold)||readCell('sale',raw.sale)!==null||readCell('paidAt',raw.paidAt)!==null)return refuse('Le n° '+n+' est déjà noté vendu dans le tableau.');
        if(returning(raw))return refuse('Un retour est noté pour le n° '+n+'.');
      }
      // The next number after every one ever reserved, as the script counts.
      const num=Math.max(0,...tabs.registre.slice(1).map(l=>Number(l[0])||0),...tabs.sales.slice(1).map(l=>lotNumber(l[at.lot])))+1,code=lotCode(num),row=after(tabs.registre,'registre',[0,1,2,3,4],3000);
      if(!row)return refuse('Le registre des lots est plein.');
      const data=lines.flatMap(x=>Object.entries({...op.lines[x.n],lot:code}).map(([k,v])=>cell(at,x.row,k,v)));
      data.push({range:range('registre','A',row,'E'),values:[[num,lines.map(x=>x.n).join(' '),op.data.site,op.data.day,'Ouvert']]});
      return {data,patch:{code,row:lines[0].row,before:Object.fromEntries(lines.map(x=>[x.n,Object.fromEntries(Object.keys(op.lines[x.n]).map(k=>[k,x.raw[k]]))]))}};
    },
    undo(op,tabs,at){
      headsOk(tabs,'registre');const f=allLines(op,tabs,at);if(f.refused)return refuse(f.refused);const reg=registerRow(tabs,op.code);
      if(f.lines.every(x=>!readCell('lot',x.raw.lot)&&!cellValue('sold',x.raw.sold))&&text(reg?.line[4])!=='Ouvert')return done;
      if(!reg||text(reg.line[4])!=='Ouvert'||lotLines(tabs,at,op.code).length!==op.ns.length||f.lines.some(x=>!has(x.raw,{...op.lines0[x.n],lot:op.code})||readCell('paidAt',x.raw.paidAt)!==null||returning(x.raw)))return refuse('Le lot '+op.code+' a changé depuis. Corrige-le dans le tableau.');
      // The number stays reserved, as when the lot is removed in the sheet.
      return {data:[...f.lines.flatMap(x=>Object.entries({...op.before[x.n],lot:''}).map(([k,v])=>cell(at,x.row,k,isTick(k)?cellValue(k,v):v))),{range:range('registre','B',reg.row),values:[['']]},{range:range('registre','E',reg.row),values:[['Retiré']]}],patch:{row:f.lines[0].row}};
    }
  },
  credit:{
    tabs:['registre','credits'],where:' de Ventes',back:op=>Object.fromEntries(op.ns.map(n=>[n,{paidAt:''}])),
    examine(op,tabs,at){
      headsOk(tabs,'registre','credits');const {code,day:paid}=op.data,lines=lotLines(tabs,at,code),credit=lotCredit(tabs,code),reg=registerRow(tabs,code);
      if(lines.length<2)return refuse('Le lot '+code+' a moins de deux articles dans le tableau.');
      if(words(lines.map(x=>x.n).join(' '))!==words(op.ns.join(' ')))return refuse('Les articles du lot '+code+' ont changé dans le tableau.');
      if(credit&&day(credit.line[0])===paid&&day(credit.line[8])&&text(reg?.line[4])==='Encaissé'&&lines.every(x=>same('paidAt',x.raw.paidAt,paid)))return done;
      if(credit)return refuse('Le lot '+code+' est déjà dans Rapprochement, ligne '+credit.row+'.');
      const site=text(lines[0].raw.site),sold=day(lines[0].raw.soldAt);let total=0;
      for(const {n,raw} of lines){
        if(findLine(tabs.sales,at,n).refused)return refuse(findLine(tabs.sales,at,n).refused);
        if(!cellValue('sold',raw.sold)||!(money(raw.sale)>0)||!day(raw.soldAt))return refuse('La vente du n° '+n+' est incomplète dans le tableau.');
        if(text(raw.site)!==site||day(raw.soldAt)!==sold)return refuse('Les articles du lot n’ont pas la même date ou la même plateforme.');
        if(returning(raw)||readCell('refund',raw.refund)||readCell('refundAt',raw.refundAt))return refuse('Un retour est noté pour le n° '+n+'. Règle-le d’abord.');
        if(readCell('paidAt',raw.paidAt)!==null&&!same('paidAt',raw.paidAt,paid))return refuse('Le n° '+n+' est déjà encaissé à une autre date.');
        const pair=tabs.credits.findIndex((l,i)=>i&&text(l[3]).split(/\s+/).includes(String(n))&&(!day(l[8])||!day(l[0])||day(l[0])>=sold));
        if(pair>0)return refuse('Le n° '+n+' est déjà dans Rapprochement, ligne '+(pair+PLACE.credits[1])+'.');
        total+=cents(money(raw.sale));
      }
      if(paid<sold)return refuse('L’encaissement est avant la date de vente.');
      if(!['Vinted','eBay'].includes(site))return refuse('Un lot se vend sur Vinted ou eBay.');
      if(!reg||text(reg.line[4])!=='Ouvert'||words(reg.line[1])!==words(op.ns.join(' '))||text(reg.line[2])!==site||day(reg.line[3])!==sold)return refuse('Le lot '+code+' ne correspond pas au registre des lots. Vérifie-le dans le tableau.');
      const row=after(tabs.credits,'credits',[0,1,2,3,4,8,9],1006);if(!row)return refuse('L’onglet Rapprochement est plein.');
      return {data:[...lines.map(x=>cell(at,x.row,'paidAt',paid)),{range:range('credits','A',row,'E'),values:[[paid,site,'',lines.map(x=>x.n).join(' '),total/100]]},{range:range('credits','I',row,'J'),values:[[op.data.today,code+' • '+lines.length+' articles']]},{range:range('registre','E',reg.row),values:[['Encaissé']]}],patch:{row:lines[0].row}};
    },
    undo(op,tabs,at){
      headsOk(tabs,'registre','credits');const {code,day:paid}=op.data,lines=lotLines(tabs,at,code),credit=lotCredit(tabs,code),reg=registerRow(tabs,code);
      if(!credit&&lines.every(x=>readCell('paidAt',x.raw.paidAt)===null))return done;
      if(!credit||!reg||text(reg.line[4])!=='Encaissé'||words(credit.line[3])!==words(op.ns.join(' '))||lines.some(x=>!same('paidAt',x.raw.paidAt,paid)||returning(x.raw)||readCell('refund',x.raw.refund)))return refuse('Le lot '+code+' a changé depuis. Corrige-le dans le tableau.');
      return {data:[...lines.map(x=>cell(at,x.row,'paidAt','')),{range:range('credits','A',credit.row,'E'),values:[Array(5).fill('')]},{range:range('credits','I',credit.row,'J'),values:[['','']]},{range:range('registre','E',reg.row),values:[['Ouvert']]}],patch:{row:lines[0].row}};
    }
  },
  // The former sale goes to « Historique transactions », then the article is for sale again with its number. This one cannot be undone.
  stock:{
    tabs:['historique','registre'],where:' de Ventes',
    examine(op,tabs,at){
      headsOk(tabs,'historique','registre');const f=findLine(tabs.sales,at,op.n);if(f.refused)return refuse(f.refused);
      const {row,raw}=f,s=op.data,archived=tabs.historique.findIndex((l,i)=>i&&Number(l[0])===op.n&&same('sale',l[2],s.sale)&&day(l[3])===s.soldAt);
      if(archived>0&&!cellValue('sold',raw.sold)&&readCell('sale',raw.sale)===null)return done;
      if(!['sold','sale','soldAt','paidAt','back','refund','refundAt','lot'].every(k=>same(k,raw[k],s[k])))return refuse('La vente du n° '+op.n+' a changé dans le tableau. Reprends depuis sa fiche.');
      if(archived>0)return refuse('Cette vente est déjà dans Historique transactions, ligne '+(archived+PLACE.historique[1])+'.');
      const wrong=notRestockable(Object.fromEntries(Object.keys(raw).map(k=>[k,cellValue(k,raw[k])??undefined])));if(wrong)return refuse(wrong);
      const data=[],code=text(raw.lot);
      if(code){
        const reg=registerRow(tabs,code);if(!reg)return refuse('Le lot '+code+' n’est pas dans le registre des lots.');
        if(text(reg.line[4])==='Ouvert'&&lotLines(tabs,at,code).some(x=>x.n!==op.n&&readCell('paidAt',x.raw.paidAt)===null&&!returning(x.raw)))return refuse('Encaisse d’abord les autres articles du lot '+code+', ou retire celui-ci du lot dans le tableau.');
        data.push({range:range('registre','E',reg.row),values:[['Archivé']]});
      }
      const free=tabs.historique.findIndex((l,i)=>i&&l.every(empty)),line=(free<0?tabs.historique.length:free)+PLACE.historique[1];if(line>505)return refuse('Historique transactions est plein.');
      const note=[raw.paidAt!==''?'Remboursement intégral':'Sans encaissement',text(raw.site),text(raw.back),code&&'Lot '+code,text(raw.notes)].filter(Boolean).join(' • ');
      data.push({range:range('historique','A',line,'H'),values:[[op.n,text(raw.name),money(raw.sale),day(raw.soldAt),day(raw.paidAt)??'',money(raw.refund)??'',day(raw.refundAt)??'',note]]},{range:range('historique','J',line),values:[[money(raw.cost)]]});
      // The sheet counts a sale never paid only when it is told so, as its script does.
      if(readCell('paidAt',raw.paidAt)===null)data.push({range:range('historique','I',line),values:[['Non encaissée']]});
      return {data:[...data,...Object.entries(op.lines[op.n]).map(([k,v])=>cell(at,row,k,v))],patch:{row}};
    }
  }
};
// Why an article cannot go back in stock yet, or nothing.
export function notRestockable(r){
  if(!r.sold||!(r.sale>0)||!r.soldAt)return 'La vente n’est pas complète dans le tableau.';
  if(typeof r.cost!=='number'||r.cost<0)return 'Le coût d’achat manque.';
  if((r.paidAt||r.refund||r.refundAt)&&(cents(r.refund||0)!==cents(r.sale)||!r.refundAt))return 'Note d’abord le remboursement complet et sa date.';
  if(r.paidAt&&r.paidAt<r.soldAt||r.refundAt&&r.refundAt<(r.paidAt||r.soldAt))return 'Les dates de vente, d’encaissement et de remboursement se contredisent.';
  return ![RECEIVED,CANCELLED].includes(r.back)?'Note d’abord que l’article est revenu, ou que la vente est annulée.':'';
}
// ---- Building the gestures ----
const fresh=(kind,sheet,more,now=Date.now())=>({id:now.toString(36)+Math.random().toString(36).slice(2,8),kind,sheet,at:now,state:'attente',...more});
export const newExpense=(data,sheet)=>fresh('depense',sheet,{n:null,name:data.type,data:{site:'Vinted',...data,label:data.label||(data.type==='Boost'&&data.article?'Boost — article '+data.article:data.type==='Frais de retour'&&data.article?'Retour de l’article '+data.article:data.type+(data.article?' — article '+data.article:''))}});
export const newPurchase=(set,sheet)=>fresh('achat',sheet,{n:set.n,name:set.name,set});
export const newParcel=(rows,parts,{day:sold,site},sheet)=>fresh('lot',sheet,{n:rows[0].n,ns:rows.map(r=>r.n),name:rows.length+' articles',data:{day:sold,site},lines:Object.fromEntries(rows.map((r,i)=>[r.n,{sold:true,site,soldAt:sold,sale:parts[i]}]))});
export const newCredit=(rows,code,paid,sheet)=>fresh('credit',sheet,{n:rows[0].n,ns:rows.map(r=>r.n),name:code,data:{code,day:paid,today:dayOf()},lines:Object.fromEntries(rows.map(r=>[r.n,{paidAt:paid}]))});
export const newRestock=(r,keep,sheet)=>fresh('stock',sheet,{n:r.n,ns:[r.n],name:r.name,data:Object.fromEntries(['sold','sale','soldAt','paidAt','back','refund','refundAt','lot'].map(k=>[k,r[k]??''])),
  lines:{[r.n]:{sold:false,site:'',soldAt:'',sale:'',lot:'',paidAt:'',back:NONE,refund:'',refundAt:'',...(keep?{}:{vinted:false,ebay:false,onVinted:'',onEbay:''})}}});
