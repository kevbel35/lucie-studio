// Every rule about writing to the tracking sheet, and the queue of what the owner noted. No page and no network here: both are given by the caller.
import {RANGES,cellValue,findLine,isTick,letters,locate,onlineSince,readCell as read,same} from './suivi-data.mjs';
import {DOSSIERS,TABS,apply} from './suivi-registres.mjs';
export {letters};
export const SALES="'Ventes'!A8:AI2000";
// The only columns Lucie may fill. The calculated ones (En ligne, Net reçu, Bénéfice, Statut, Contrôle, Tri) can never be named here.
export const WRITABLE=['price','first','vinted','ebay','sold','site','soldAt','sale','paidAt','onVinted','onEbay'];
// Three gestures write other columns, and only those.
const ALLOWED={
  fiche:['cat','brand','size','cond','bought','cost','wallet','card','price','first','sale','site','soldAt','onVinted','onEbay'],
  retour:['back','refund','refundAt'],achat:['n','cat','brand','name','size','cond','bought','place','cost','pay','wallet','card']
};
export const writable=kind=>ALLOWED[kind]||WRITABLE;
const WATCH={
  vente:['sold','site','soldAt','sale','paidAt','back','lot'],encaissement:['sold','soldAt','sale','paidAt','back','lot'],
  ligne:['sold','vinted','ebay','price','first','onVinted','onEbay'],retrait:['sold','vinted','ebay'],prix:['sold','price'],
  retour:['sold','soldAt','sale','paidAt','back','refund','refundAt'],fiche:[]
};
WATCH.republication=WATCH.ligne;
export const KINDS={vente:'Vente',encaissement:'Encaissement',ligne:'Mise en ligne',republication:'Republication',retrait:'Retrait',prix:'Prix',annulation:'Annulation',fiche:'Fiche',retour:'Retour',achat:'Achat',depense:'Dépense',lot:'Vente en lot',credit:'Encaissement du lot',stock:'Remise en stock'};
const pick=(from,keys)=>Object.fromEntries(keys.map(k=>[k,from[k]??null]));
// ---- What each gesture fills, including what the script of the sheet would have added ----
export const fill={
  vente:(r,{price,day,site})=>({sold:true,site,soldAt:day,sale:price}),
  encaissement:(r,{day})=>({paidAt:day}),
  ligne:(r,{where,day,price})=>({[where]:true,[where==='ebay'?'onEbay':'onVinted']:day,...(r.first?{}:{first:day}),...(price===undefined?{}:{price})}),
  retrait:(r,{where})=>Object.fromEntries(where.map(k=>[k,false])),
  prix:(r,{price})=>({price}),fiche:(r,values)=>values,
  retour:(r,{back,refund,day})=>({back,...(refund===undefined?{}:{refund,refundAt:day})})
};
// Ticked again, like in the sheet: the publication date becomes the day of the tick, the very first date stays.
fill.republication=fill.ligne;
export function gesture(kind,r,values,{sheet,name='',now=Date.now(),id=now.toString(36)+Math.random().toString(36).slice(2,8)}){
  const set=fill[kind](r,values);
  return {id,kind,n:r.n,name,sheet,at:now,set,seen:pick(r,[...new Set([...WATCH[kind],...Object.keys(set)])]),state:'attente'};
}
// What the sheet itself forbids, whatever was seen on the phone.
function forbidden(op,raw){
  const v=k=>read(k,raw[k]),back=v('back')&&v('back')!=='Aucun';
  if(op.kind==='annulation')return '';
  if(['vente','encaissement'].includes(op.kind)&&v('lot'))return 'Cet article fait partie du lot '+v('lot')+'. Encaisse le lot entier.';
  if(['vente','encaissement'].includes(op.kind)&&back)return 'Un retour est noté pour cet article. Termine-le d’abord.';
  if(op.kind==='vente'&&v('paidAt'))return 'Cette vente est déjà encaissée dans le tableau.';
  if(op.kind==='encaissement'){
    if(!v('sold')||typeof v('sale')!=='number')return 'La vente n’est pas notée dans le tableau.';
    if(typeof v('soldAt')==='number'&&op.set.paidAt<v('soldAt'))return 'L’encaissement est avant la date de vente.';
  }
  if(op.kind==='retour'){
    if(!v('sold')||typeof v('sale')!=='number')return 'La vente n’est pas notée dans le tableau.';
    if('refund' in op.set){
      if(typeof v('paidAt')!=='number')return 'Cette vente n’est pas encaissée : il n’y a rien à rembourser.';
      if(op.set.refund>v('sale')+.005)return 'Le remboursement dépasse le prix de vente.';
      if(op.set.refundAt<v('paidAt'))return 'Le remboursement est avant l’encaissement.';
    }
  }
  if(['ligne','republication','retrait','prix'].includes(op.kind)&&v('sold'))return 'Cet article est noté vendu dans le tableau.';
  return '';
}
export function examine(op,sales,at=locate(sales)){
  const found=findLine(sales,at,op.n);if(found.refused)return {result:'refus',message:found.refused};
  const {row,raw}=found;
  if(Object.keys(op.set).every(k=>same(k,raw[k],op.set[k])))return {result:'fait',row,raw};
  const message=forbidden(op,raw);if(message)return {result:'refus',message};
  const diff=Object.keys(op.seen).filter(k=>!same(k,raw[k],op.seen[k])).map(k=>({k,sheet:read(k,raw[k]),seen:read(k,op.seen[k]),mine:k in op.set?read(k,op.set[k]):undefined}));
  return diff.length?{result:'conflit',diff,row,raw}:{result:'ecrire',row,raw};
}
export function cells(op,row,at){
  const allowed=writable(op.kind==='annulation'?op.of:op.kind);
  return Object.entries(op.set).map(([k,v])=>{
    if(!allowed.includes(k))throw Error('Colonne interdite : '+k);
    return {range:"'Ventes'!"+letters(at[k])+row,values:[[isTick(k)?!!cellValue(k,v):v??'']]};
  });
}
// The same cells as one request that Google applies entirely or not at all. An emptied cell is sent without a value: sent as an empty text,
// it kept an invisible text that formulas count as more than zero, and lost its date or money format.
export const titlesOf=data=>[...new Set(data.map(d=>/^'(.+)'!/.exec(d.range)[1]))];
export function cellRequests(data,ids){
  return data.flatMap(({range,values})=>{
    const [,tab,from,row]=/^'(.+)'!([A-Z]+)(\d+)/.exec(range),first=[...from].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1,sheetId=ids[tab];
    if(sheetId===undefined)throw Error('Onglet introuvable dans le tableau : '+tab+'.');
    return values[0].flatMap((v,i)=>v===null||v===undefined?[]:[{updateCells:{start:{sheetId,rowIndex:row-1,columnIndex:first+i},fields:'userEnteredValue',
      rows:[{values:[v===''?{}:{userEnteredValue:{[typeof v==='number'?'numberValue':typeof v==='boolean'?'boolValue':'stringValue']:v}}]}]}}]);
  });
}
// ---- The stock with what is still waiting, shown at once ----
function stateOf(r){return r.back&&r.back!=='Aucun'?'retour':r.sold&&r.paidAt?'encaisse':r.sold?'encaisser':r.vinted||r.ebay?'ligne':r.draft?'pret':'preparer'}
// The articles a gesture touches. An expense touches none.
export const numbersOf=o=>o.ns||(o.n?[o.n]:[]);
const setFor=(o,n)=>o.lines?o.lines[n]||{}:o.set;
export function overlay(stock,ops){
  const waiting=ops.filter(o=>o.state!=='fait'&&o.state!=='abandon');if(!stock||!waiting.length)return stock;
  // An article just bought is already there, before the sheet has its line.
  const known=new Set(stock.rows.map(r=>r.n)),bought=waiting.filter(o=>o.kind==='achat'&&!known.has(o.n)).map(o=>({row:0,n:o.n,state:'preparer',...(o.state==='attente'?{}:{name:o.name,cost:o.set.cost})}));
  return {...stock,rows:[...stock.rows,...bought].map(r=>{
    const mine=waiting.filter(o=>numbersOf(o).includes(r.n));if(!mine.length||r.twice)return r;
    const next={...r,sync:mine.some(o=>o.state!=='attente')?'verifier':'attente'};
    for(const o of mine)if(o.state==='attente'){
      for(const [k,v] of Object.entries(setFor(o,r.n)||{})){if(k==='n')continue;const value=cellValue(k,v);if(value===null)delete next[k];else next[k]=value}
      if(o.kind==='fiche'&&next.check){const left=next.check.replace(/^[^:]*:/,'').split('·').map(x=>x.trim()).filter(x=>x&&!o.fixed?.includes(x));next.check=left.length?'À vérifier : '+left.join(' · '):'Complet'}
    }
    if(mine.some(o=>o.state==='attente')){
      next.state=stateOf(next);next.online=onlineSince(next);
      if(next.sale===undefined){delete next.net;delete next.profit}
      else if(next.sale!==r.sale||next.refund!==r.refund){next.net=Math.round((next.sale-(next.refundAt?next.refund||0:0))*100)/100;if(next.cost!==undefined)next.profit=Math.round((next.net-next.cost)*100)/100}
    }
    return next;
  })};
}
// ---- The queue: kept on the phone before anything is sent, in order, never sent twice ----
const KEEP=100;
export function createQueue({load,save,readSheet,writeSheet,received=()=>{},changed=()=>{}}){
  let running=null;
  const all=()=>{const list=load();return Array.isArray(list)?list:[]};
  function store(list){
    const over=list.filter(o=>closed(o)).length-KEEP;let drop=Math.max(0,over);
    if(!save(list.filter(o=>!(closed(o)&&drop-->0))))throw Error('Plus de place sur cet iPhone : la saisie n’est pas enregistrée.');
    changed();
  }
  const closed=o=>o.state==='fait'||o.state==='abandon';
  const update=patches=>store(all().map(o=>patches.has(o.id)?{...o,...patches.get(o.id)}:o));
  const get=id=>all().find(o=>o.id===id);
  const pending=sheet=>all().filter(o=>!closed(o)&&(!sheet||o.sheet===sheet));
  const add=ops=>store([...all(),...ops]);
  // The oldest gesture of each article: the next one waits for its result.
  function ready(sheet){const seen=new Set(),list=[];for(const o of pending(sheet)){const mine=numbersOf(o);if(o.state==='attente'&&!mine.some(n=>seen.has(n)))list.push(o);for(const n of mine)seen.add(n)}return list}
  // Which other tabs these gestures need. Most need none.
  const tabsOf=ops=>[...new Set(ops.flatMap(o=>DOSSIERS[o.of||o.kind]?.tabs||[]))];
  const gather=(ranges,names,from)=>({sales:ranges[0]?.values||[],...Object.fromEntries(names.map((k,i)=>[k,ranges[from+i]?.values||[]]))});
  const judge=(op,tabs,at)=>{const d=DOSSIERS[op.of||op.kind];return d?(op.of?d.undo:d.examine)(op,tabs,at):examine(op,tabs.sales,at)};
  async function send(sheet){
    for(let batch=ready(sheet);batch.length;batch=ready(sheet)){
      const names=tabsOf(batch),tabs=gather(await readSheet(sheet,[SALES,...names.map(k=>TABS[k])]),names,1),at=locate(tabs.sales),patches=new Map(),data=[],sent=[];
      for(const op of batch){
        // Cancelled on this phone during the reading: nothing to send.
        if(!pending(sheet).some(o=>o.id===op.id&&o.state==='attente'))continue;
        const x=judge(op,tabs,at);
        if(x.result==='fait')patches.set(op.id,{state:'fait',done:Date.now()});
        else if(x.data){
          // The next gesture of this batch must see these lines as taken.
          patches.set(op.id,{sent:true,...x.patch});data.push(...x.data);apply(tabs,x.data);sent.push(op);
        }
        else if(x.result==='ecrire'){
          // The former cells are kept before sending: a lost answer can still be undone.
          patches.set(op.id,{sent:true,row:x.row,before:Object.fromEntries(Object.keys(op.set).map(k=>[k,isTick(k)?!!cellValue(k,x.raw[k]):x.raw[k]]))});
          data.push(...cells(op,x.row,at));sent.push(op);
        }else patches.set(op.id,{state:x.result,message:x.message||'',diff:x.diff||null,...(x.taken?{taken:true}:{})});
      }
      if(!sent.length){
        // Already in the sheet, from an answer lost earlier: the copy of the phone must follow it.
        const fresh=[...patches.values()].some(p=>p.state==='fait')?await readSheet(sheet):null;
        update(patches);if(fresh)received(fresh,sheet);continue;
      }
      update(patches);
      try{await writeSheet(sheet,data)}catch(error){
        if(error.refused)update(new Map(sent.map(o=>[o.id,{state:'refus',message:error.message,sent:false}])));
        throw error;
      }
      // « Enregistré » only once the sheet, read again, holds the values.
      const ranges=names.length?await readSheet(sheet,[...RANGES,...names.map(k=>TABS[k])]):await readSheet(sheet),after=gather(ranges,names,RANGES.length),place=locate(after.sales),results=new Map();
      for(const op of sent)results.set(op.id,judge(get(op.id),after,place).result==='fait'?{state:'fait',done:Date.now()}:{state:'refus',message:'Le tableau ne montre pas cette saisie. Vérifie la ligne '+get(op.id).row+(DOSSIERS[op.of||op.kind]?.where||'')+' : elle a peut-être bougé pendant l’envoi.'});
      update(results);received(ranges.slice(0,RANGES.length),sheet);
    }
  }
  return {
    all,pending,add,get,busy:()=>!!running,
    flush:sheet=>running||=send(sheet).finally(()=>{running=null;changed()}),
    // « Garder le tableau » or « Mettre ma saisie », once both values were shown.
    drop(id){update(new Map([[id,{state:'abandon'}]]))},
    retry(id,force=false){
      const op=get(id);if(op.taken)throw Error('Ce numéro est pris. Choisis-en un autre.');const seen={...op.seen};if(force)for(const d of op.diff||[])seen[d.k]=d.sheet;
      update(new Map([[id,{state:'attente',seen,diff:null,message:''}]]));
    },
    // A purchase whose number was taken meanwhile gets another one.
    renumber(id,n){const op=get(id);if(op?.kind!=='achat'||op.state!=='refus'||op.sent)return;update(new Map([[id,{n,set:{...op.set,n},state:'attente',message:'',taken:false}]]))},
    // A gesture and its cancellation, both done, no longer count. Only the last gesture of an article can be undone, and never one whose fate is unknown.
    canUndo(id){const op=get(id),mine=op?numbersOf(op):[],list=all(),gone=new Set(list.filter(o=>o.kind==='annulation'&&o.state==='fait').flatMap(o=>[o.id,o.id.slice(0,-2)])),last=list.filter(o=>o.state!=='abandon'&&!gone.has(o.id)&&(o.id===id||o.id===id+'-a'||o.sheet===op?.sheet&&numbersOf(o).some(n=>mine.includes(n)))).at(-1);return !!op&&last?.id===id&&op.kind!=='annulation'&&(op.state==='fait'?DOSSIERS[op.kind]?!!DOSSIERS[op.kind].undo:!!op.before:op.state==='attente'&&!op.sent)},
    undo(id){
      if(!this.canUndo(id))throw Error('Cette saisie ne peut plus être annulée ici. Corrige-la dans le tableau.');
      const op=get(id);if(op.state==='attente'){this.drop(id);return null}
      const undo=DOSSIERS[op.kind]?{...op,id:op.id+'-a',kind:'annulation',of:op.kind,at:Date.now(),state:'attente',sent:false,done:null,lines0:op.lines,lines:DOSSIERS[op.kind].back?.(op)}:{id:op.id+'-a',kind:'annulation',of:op.kind,n:op.n,name:op.name,sheet:op.sheet,at:Date.now(),set:op.before,seen:{...op.seen,...op.set},state:'attente'};
      // A cancellation given up earlier leaves its place: two with one identifier would never be sent.
      store([...all().filter(o=>o.id!==undo.id),undo]);return undo;
    }
  };
}
