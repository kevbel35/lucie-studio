// Every rule about writing to the tracking sheet, and the queue of what the owner noted. No page and no network here: both are given by the caller.
import {COLUMNS,FIRST_ROW,cellValue,isTick,locate,numberOf,onlineSince} from './suivi-data.mjs';
export const SALES="'Ventes'!A8:AI2000";
// The only columns Lucie may fill. The calculated ones (En ligne, Net reçu, Bénéfice, Statut, Contrôle, Tri) can never be named here.
export const WRITABLE=['price','first','vinted','ebay','sold','site','soldAt','sale','paidAt','onVinted','onEbay'];
const WATCH={
  vente:['sold','site','soldAt','sale','paidAt','back','lot'],encaissement:['sold','soldAt','sale','paidAt','back','lot'],
  ligne:['sold','vinted','ebay','price','first','onVinted','onEbay'],retrait:['sold','vinted','ebay'],prix:['sold','price']
};
export const KINDS={vente:'Vente',encaissement:'Encaissement',ligne:'Mise en ligne',retrait:'Retrait',prix:'Prix',annulation:'Annulation'};
const pick=(from,keys)=>Object.fromEntries(keys.map(k=>[k,from[k]??null]));
// ---- What each gesture fills, including what the script of the sheet would have added ----
export const fill={
  vente:(r,{price,day,site})=>({sold:true,site,soldAt:day,sale:price}),
  encaissement:(r,{day})=>({paidAt:day}),
  ligne:(r,{where,day,price})=>({[where]:true,[where==='ebay'?'onEbay':'onVinted']:day,...(r.first?{}:{first:day}),...(price===undefined?{}:{price})}),
  retrait:(r,{where})=>Object.fromEntries(where.map(k=>[k,false])),
  prix:(r,{price})=>({price})
};
export function gesture(kind,r,values,{sheet,name='',now=Date.now(),id=now.toString(36)+Math.random().toString(36).slice(2,8)}){
  const set=fill[kind](r,values);
  return {id,kind,n:r.n,name,sheet,at:now,set,seen:pick(r,[...new Set([...WATCH[kind],...Object.keys(set)])]),state:'attente'};
}
// ---- Comparing ----
// Unreadable text stays visible as text, so that it is never silently replaced.
const read=(k,raw)=>{const v=cellValue(k,raw);return v===null&&!isTick(k)&&String(raw??'').trim()?String(raw).trim():v};
const same=(k,a,b)=>{a=read(k,a);b=read(k,b);return typeof a==='number'&&typeof b==='number'?Math.abs(a-b)<.005:a===b};
function find(sales,at,n){
  const lines=[];sales.slice(1).forEach((line,i)=>{if(numberOf(line,at)===n)lines.push({row:i+FIRST_ROW,line})});
  if(!lines.length)return {refused:'Le n° '+n+' n’est plus dans le tableau.'};
  if(lines.length>1)return {refused:'Le n° '+n+' est sur deux lignes du tableau. Corrige-le d’abord.'};
  const {row,line}=lines[0];return {row,raw:Object.fromEntries(Object.keys(COLUMNS).map(k=>[k,line[at[k]]??'']))};
}
// What the sheet itself forbids, whatever was seen on the phone.
function forbidden(op,raw){
  const v=k=>read(k,raw[k]),back=v('back')&&v('back')!=='Aucun';
  if(op.kind==='annulation')return '';
  if(['vente','encaissement'].includes(op.kind)&&v('lot'))return 'Cet article fait partie du lot '+v('lot')+'. Note-le dans le tableau.';
  if(['vente','encaissement'].includes(op.kind)&&back)return 'Un retour est noté pour cet article. Termine-le dans le tableau.';
  if(op.kind==='vente'&&v('paidAt'))return 'Cette vente est déjà encaissée dans le tableau.';
  if(op.kind==='encaissement'){
    if(!v('sold')||typeof v('sale')!=='number')return 'La vente n’est pas notée dans le tableau.';
    if(typeof v('soldAt')==='number'&&op.set.paidAt<v('soldAt'))return 'L’encaissement est avant la date de vente.';
  }
  if(['ligne','retrait','prix'].includes(op.kind)&&v('sold'))return 'Cet article est noté vendu dans le tableau.';
  return '';
}
export function examine(op,sales,at=locate(sales)){
  const found=find(sales,at,op.n);if(found.refused)return {result:'refus',message:found.refused};
  const {row,raw}=found;
  if(Object.keys(op.set).every(k=>same(k,raw[k],op.set[k])))return {result:'fait',row,raw};
  const message=forbidden(op,raw);if(message)return {result:'refus',message};
  const diff=Object.keys(op.seen).filter(k=>!same(k,raw[k],op.seen[k])).map(k=>({k,sheet:read(k,raw[k]),seen:read(k,op.seen[k]),mine:k in op.set?read(k,op.set[k]):undefined}));
  return diff.length?{result:'conflit',diff,row,raw}:{result:'ecrire',row,raw};
}
export function letters(i){let s='';for(i++;i>0;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s}
export function cells(op,row,at){
  return Object.entries(op.set).map(([k,v])=>{
    if(!WRITABLE.includes(k))throw Error('Colonne interdite : '+k);
    return {range:"'Ventes'!"+letters(at[k])+row,values:[[isTick(k)?!!cellValue(k,v):v??'']]};
  });
}
// ---- The stock with what is still waiting, shown at once ----
function stateOf(r){return r.back&&r.back!=='Aucun'?'retour':r.sold&&r.paidAt?'encaisse':r.sold?'encaisser':r.vinted||r.ebay?'ligne':r.draft?'pret':'preparer'}
export function overlay(stock,ops){
  const waiting=ops.filter(o=>o.state!=='fait'&&o.state!=='abandon');if(!stock||!waiting.length)return stock;
  return {...stock,rows:stock.rows.map(r=>{
    const mine=waiting.filter(o=>o.n===r.n);if(!mine.length||r.twice)return r;
    const next={...r,sync:mine.some(o=>o.state!=='attente')?'verifier':'attente'};
    for(const o of mine)if(o.state==='attente')for(const [k,v] of Object.entries(o.set)){const value=cellValue(k,v);if(value===null)delete next[k];else next[k]=value}
    if(mine.some(o=>o.state==='attente')){
      next.state=stateOf(next);next.online=onlineSince(next);
      if(next.sale===undefined){delete next.net;delete next.profit}
      else if(next.sale!==r.sale){next.net=next.sale;if(next.cost!==undefined)next.profit=Math.round((next.sale-next.cost)*100)/100}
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
  function ready(sheet){const seen=new Set(),list=[];for(const o of pending(sheet)){if(!seen.has(o.n)&&o.state==='attente')list.push(o);seen.add(o.n)}return list}
  async function send(sheet){
    for(let batch=ready(sheet);batch.length;batch=ready(sheet)){
      const sales=(await readSheet(sheet,[SALES]))[0]?.values||[],at=locate(sales),patches=new Map(),data=[],sent=[];
      for(const op of batch){
        // Cancelled on this phone during the reading: nothing to send.
        if(get(op.id)?.state!=='attente')continue;
        const x=examine(op,sales,at);
        if(x.result==='fait')patches.set(op.id,{state:'fait',done:Date.now()});
        else if(x.result==='ecrire'){
          // The former cells are kept before sending: a lost answer can still be undone.
          patches.set(op.id,{sent:true,row:x.row,before:Object.fromEntries(Object.keys(op.set).map(k=>[k,isTick(k)?!!cellValue(k,x.raw[k]):x.raw[k]]))});
          data.push(...cells(op,x.row,at));sent.push(op);
        }else patches.set(op.id,{state:x.result,message:x.message||'',diff:x.diff||null});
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
      const ranges=await readSheet(sheet),after=ranges[0]?.values||[],place=locate(after),results=new Map();
      for(const op of sent)results.set(op.id,examine(op,after,place).result==='fait'?{state:'fait',done:Date.now()}:{state:'refus',message:'Le tableau ne montre pas cette saisie. Vérifie la ligne '+get(op.id).row+' : elle a peut-être bougé pendant l’envoi.'});
      update(results);received(ranges,sheet);
    }
  }
  return {
    all,pending,add,get,busy:()=>!!running,
    flush:sheet=>running||=send(sheet).finally(()=>{running=null;changed()}),
    // « Garder le tableau » or « Mettre ma saisie », once both values were shown.
    drop(id){update(new Map([[id,{state:'abandon'}]]))},
    retry(id,force=false){
      const op=get(id),seen={...op.seen};if(force)for(const d of op.diff||[])seen[d.k]=d.sheet;
      update(new Map([[id,{state:'attente',seen,diff:null,message:''}]]));
    },
    // Only the last gesture of an article can be undone, and never one whose fate is unknown.
    canUndo(id){const op=get(id),last=all().filter(o=>o.n===op?.n&&o.sheet===op.sheet&&o.state!=='abandon').at(-1);return !!op&&last?.id===id&&op.kind!=='annulation'&&(op.state==='fait'?!!op.before:op.state==='attente'&&!op.sent)},
    undo(id){
      if(!this.canUndo(id))throw Error('Cette saisie ne peut plus être annulée ici. Corrige-la dans le tableau.');
      const op=get(id);if(op.state==='attente'){this.drop(id);return null}
      const undo={id:op.id+'-a',kind:'annulation',of:op.kind,n:op.n,name:op.name,sheet:op.sheet,at:Date.now(),set:op.before,seen:{...op.seen,...op.set},state:'attente'};
      add([undo]);return undo;
    }
  };
}
