// Annonces en ligne ↔ articles du suivi. Lucie ne relie seule que sans aucun doute ; sinon Kevin choisit.
import {amount} from './inbox.mjs';
const plain=text=>String(text??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’'`]/g,'').replace(/&/g,' et ');
const tokens=text=>plain(text).replace(/(\d)\s*[x/]\s*(?=l?\d)/g,'$1 ').match(/[a-z]+|\d+/g)||[];
const solid=text=>plain(text).replace(/[^a-z0-9]/g,'');
export const sameTitle=text=>tokens(text).join(' ');
const EMPTY=new Set('de du des la le les un une a au aux en et avec sans pour l d s m xl xs xxl xxs taille homme femme enfant mixte numero n tres bon etat neuf neuve marque vintage modele'.split(' '));
// Mots écrits autrement dans le suivi.
const SAME={blazzer:'blazer',mailo:'maillot',chaussure:'chaussures',jeans:'jean',figurines:'figurine',crocs:'croc',fit:'fit'};
const words=text=>new Set(tokens(text).map(w=>SAME[w]||w).filter(w=>w.length>1&&!/^\d+$/.test(w)&&!EMPTY.has(w)));
const numbers=text=>new Set(tokens(text).filter(w=>/^\d+$/.test(w)));
const letters=text=>new Set(plain(text).match(/\b(xxs|xs|s|m|l|xl|xxl)\b/g)||[]);
const shared=(a,b)=>[...a].filter(x=>b.has(x)).length;

// Taille : 1 si elle concorde, -1 si elle contredit, 0 si on ne peut pas comparer.
export function sizeFit(listing,row){
 const text=`${listing.title} ${listing.size}`,own=numbers(row.size),mark=letters(row.size);
 if(own.size)return shared(own,numbers(text))===own.size?1:shared(own,numbers(text))?0:-1;
 if(mark.size){const seen=letters(text);return seen.size?shared(mark,seen)?1:-1:0;}
 return 0;
}
// Un article sans marque lisible, ou d’une autre marque, n’est jamais relié seul.
function compare(listing,row){
 const brand=solid(row.brand),where=solid(`${listing.title} ${listing.brand}`),known=brand.length>1&&(where.includes(brand)||tokens(row.brand).filter(w=>w.length>3).some(w=>where.includes(w)));
 const text=words(listing.title),brandWords=words(`${row.brand} ${listing.brand}`),mine=[...words(row.item)].filter(w=>!brandWords.has(w)),common=mine.filter(w=>text.has(w)).length;
 const model=shared(new Set([...numbers(row.item)].filter(n=>n.length>1)),numbers(listing.title)),size=sizeFit(listing,row);
 const near=row.price&&listing.price?Math.max(row.price,listing.price)/Math.min(row.price,listing.price):1;
 return {number:row.number,known,size,common,near,score:(known?3:0)+common+2*model+2*size+(near<=1.1?1:near>2?-2:0)};
}

// Libellé d’une carte : « Titre, marque: X, état: Y, taille: Z, 90,00 € ».
export function readListings({total,items}){
 const listings=items.filter(x=>!/^(brouillon|vendu)/i.test(x.status)).map(({item,label,price})=>{
  const cut=label.search(/, (marque|état|taille): /i),field=name=>label.match(new RegExp(`, ${name}: (.*?)(?=, (?:marque|état|taille): |, \\d[\\d\\s]*(?:,\\d+)?\\s?€|$)`,'i'))?.[1].trim()||'';
  return {item,title:(cut<0?label.replace(/, \d[\d\s]*(,\d+)?\s?€.*$/,''):label.slice(0,cut)).trim(),brand:field('marque'),size:field('taille'),price:amount(price)||amount(label.match(/\d[\d\s]*(?:,\d+)?\s?€/g)?.at(-1)||'')||null};
 }).filter(l=>l.title);
 return {listings,complete:items.length===total&&listings.length===total};
}

// `known` : titre déjà confirmé (ancienne annonce reliée, fiche Lucie) → numéros. `links` : numéro d’annonce → numéro d’article.
// Rend `linked` (sans doute), `doubts` (à vérifier), `missing` (cochés en ligne, absents de Vinted).
export function matchOnline({listings,rows,links={},known=[],refused={},complete=true}){
 const live=rows.filter(r=>!r.sold&&!r.reason),byNumber=new Map(rows.map(r=>[r.number,r])),linked=[],doubts=[],taken=new Map();
 for(const l of listings){const number=links[l.item];if(!number)continue;if(taken.has(number))doubts.push({item:l.item,title:l.title,why:`Deux annonces en ligne sont reliées au ${number}. Retire l’ancienne de Vinted.`,number});taken.set(number,l.item);}
 const free=live.filter(r=>!taken.has(r.number)),held=live.filter(r=>taken.has(r.number)),open=listings.filter(l=>!links[l.item]);
 const titles=new Map();for(const {title,number} of known){const t=sameTitle(title);if(t)(titles.get(t)||titles.set(t,new Set()).get(t)).add(number);}
 const scores=new Map(open.map(l=>[l.item,free.map(r=>compare(l,r)).sort((a,b)=>b.score-a.score||Number(a.number)-Number(b.number))]));
 const twice=new Map();for(const l of listings){const t=sameTitle(l.title);twice.set(t,(twice.get(t)||0)+1);}
 for(const l of open){
  const ranked=scores.get(l.item),best=ranked[0],row=best&&byNumber.get(best.number),sure=ranked.filter(c=>c.known),close=(sure.length?sure:ranked.filter(c=>c.score>=3)).slice(0,5).map(c=>c.number);
  const doubt=why=>doubts.push({item:l.item,title:l.title,why,best:close});
  const same=[...(titles.get(sameTitle(l.title))||[])].filter(n=>free.some(r=>r.number===n));
  // Republiée avant le retrait de l’ancienne annonce : son article est déjà pris, un voisin ne doit pas la recevoir.
  const older=held.map(r=>({...compare(l,r),same:!!titles.get(sameTitle(l.title))?.has(r.number)})).filter(c=>c.known&&c.score>=5&&c.score>(best?.known?best.score:0)||c.same).sort((a,b)=>b.same-a.same||b.score-a.score)[0];
  if(older){close.unshift(older.number);close.splice(5);}
  if(twice.get(sameTitle(l.title))>1){doubt('Deux annonces en ligne portent ce titre.');continue;}
  if(refused[l.item]&&(refused[l.item]===same[0]||refused[l.item]===best?.number)){doubt('Tu as annulé le lien proposé : choisis l’article.');continue;}
  if(older){doubt(`Ressemble au ${older.number}, déjà relié à une autre annonce en ligne.`);continue;}
  if(same.length===1&&byNumber.get(same[0]).vinted&&ranked.find(c=>c.number===same[0]).size>=0){linked.push({item:l.item,title:l.title,number:same[0]});continue;}
  if(best?.known&&best.size<0){doubt('La taille ne correspond pas au suivi.');continue;}
  if(best?.known&&best.near>2){doubt('Le prix est très différent de ton suivi.');continue;}
  if(!best||!best.known||best.score<5||!best.common&&best.size<1){doubt('Aucun article du suivi ne correspond clairement.');continue;}
  const rival=ranked[1],others=open.filter(o=>o!==l).map(o=>scores.get(o.item).find(c=>c.number===best.number)).filter(c=>c.known);
  if(rival?.known&&best.score-rival.score<2||others.some(c=>best.score-c.score<2)){doubt('Plusieurs articles ou annonces se ressemblent.');continue;}
  if(!row.vinted){doubt(`Le ${row.number} semble correspondre, mais il n’est pas coché en ligne dans ton suivi.`);continue;}
  linked.push({item:l.item,title:l.title,number:best.number});
 }
 for(const [number,item] of taken){const r=byNumber.get(number),l=listings.find(x=>x.item===item);if(r?.sold)doubts.push({item,title:l.title,why:`Le ${number} est noté vendu dans ton suivi, mais encore en ligne.`,number});else if(r&&!r.vinted)doubts.push({item,title:l.title,why:`Le ${number} est en ligne, mais pas coché dans ton suivi.`,number});}
 // Une liste incomplète ne prouve aucune absence. Un article peut aussi être dans les annonces à vérifier.
 const found=new Set([...taken.keys(),...linked.map(l=>l.number)]),maybe=new Set(doubts.flatMap(d=>d.best||[]));
 const missing=complete?live.filter(r=>r.vinted&&!found.has(r.number)&&!maybe.has(r.number)).map(r=>r.number):[];
 return {linked,doubts,missing};
}
