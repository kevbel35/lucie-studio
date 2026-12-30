import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRows,buildTasks,splitTasks,priceAdvice,relistCheck,readToday,serialOf,dateText,euros,DEFAULTS} from '../today.mjs';
const T=serialOf(new Date(2026,11,21)),archiveHeader=['Numéro','Article / lot','Finalisée'];
const H=['Numéro','Marque','Article / lot','Coût d’achat (€)','Brouillon prêt','Prix annoncé (€)','Date de mise en ligne','En ligne sur Vinted','En ligne sur eBay','Vendu','Date de vente','Prix de vente (€)','Date d’encaissement','Retour / annulation','Montant remboursé (€)','Date de remboursement','Contrôle','Date publication Vinted'];
const base={'Marque':'Schott','Article / lot':'parka','Coût d’achat (€)':4,'Brouillon prêt':true,'Prix annoncé (€)':20,'En ligne sur Vinted':false,'En ligne sur eBay':false,'Vendu':false,'Contrôle':'Complet'};
const line=(n,extra={})=>{const r={...base,'Numéro':n,...extra};return H.map(h=>r[h]??'');};
const online=(n,days,extra={})=>line(n,{'En ligne sur Vinted':true,'Date publication Vinted':T-days,...extra});
const sold=(n,days,extra={})=>line(n,{'Vendu':true,'Prix de vente (€)':15,'Date de vente':T-days,'En ligne sur Vinted':true,'Date publication Vinted':T-90,...extra});
const parse=(lines,archive=[])=>parseRows([H,...lines],[archiveHeader,...archive]);
const tasks=(lines,options={},archive)=>buildTasks(parse(lines,archive),{today:T,settings:DEFAULTS,...options});
const brief=list=>list.map(t=>t.group+' '+t.number);

test('à faire : dates du tableau, numériques ou en texte',()=>{
 assert.equal(T,46377);assert.equal(dateText(T),'21/12/2026');
 assert.deepEqual(parse([line(1,{'Date publication Vinted':'21/12/2026'}),line(2,{'Date publication Vinted':'31/02/2026'}),line(3,{'Date de mise en ligne':T+.5})]).map(r=>r.online),[T,null,T]);
});
test('à faire : chaque groupe, par urgence, avec sa raison',()=>{
 const list=tasks([online(1,30),online(2,45),online(3,29),line(4),line(5,{'Brouillon prêt':false}),sold(6,14),sold(7,13),sold(8,40,{'Date d’encaissement':T-1}),sold(9,5,{'Retour / annulation':'Retour en cours'}),line(10,{'Date d’encaissement':T}),line(11,{'En ligne sur eBay':true})]);
 assert.deepEqual(brief(list),['return 9','fix 10','cash 6','publish 4','unsold 2','unsold 1']);
 assert.match(list[0].text,/^Retour en cours, vendu le 16\/12\/2026\.$/);assert.match(list[2].text,/après 14 jours/);assert.match(list[4].text,/En ligne depuis 45 jours \(06\/11\/2026\)/);
 assert.equal(list[0].line,17);
 assert.deepEqual(list.map(t=>t.short),['Retour en cours · vendu le 16/12','Non vendu mais encore rempli (date d’encaissement)','Vendu depuis 14 jours','Jamais mis en ligne','45 jours · conseillé 18\u00a0€','30 jours · conseillé 18\u00a0€']);
});
test('à faire : vendu, bloqué, en retour, finalisé ou en double n’est jamais proposé à la remise en ligne',()=>{
 const list=tasks([sold(1,90),online(2,90,{'Retour / annulation':'Retour prévu'}),online(3,90,{'Retour / annulation':'Retour reçu'}),online(4,90,{'Prix de vente (€)':12}),online(5,90),online(6,90),online(6,90),online(7,90,{'Vendu':''}),line(8,{'Vendu':'peut-être'})],{},[[5,'',true]]);
 assert.deepEqual(list.filter(t=>t.prepare),[]);assert.deepEqual(brief(list),['return 2','fix 3','fix 4','fix 5','fix 6','fix 7','fix 8','cash 1']);
});
test('à faire : une date illisible est signalée au lieu d’être ignorée',()=>{
 const list=tasks([online(1,0,{'Date publication Vinted':'?'}),online(2,-3),sold(3,0,{'Date de vente':''}),sold(4,-2)]);
 assert.deepEqual(brief(list),['fix 1','fix 2','fix 3','fix 4']);
});
test('à faire : une ligne vide préremplie avec un numéro ne donne rien',()=>assert.deepEqual(tasks([H.map((h,i)=>i?'':12)]),[]));
test('montants : même écriture que dans l’appli',()=>assert.deepEqual([12,9.5,1234.5].map(n=>euros(n).replace(/\s/g,' ')),['12 €','9,50 €','1 234,50 €']));
test('prix conseillé : baisse, minimum et données manquantes',()=>{
 const at=(price,cost,days=30,settings=DEFAULTS)=>priceAdvice({price,cost},days,settings);
 assert.equal(at(29,4).price,26);assert.equal(at(29,4,60).price,23);assert.equal(at(5,1).price,4);assert.equal(at(20,16).price,19);
 assert.equal(at(20,17).price,undefined);assert.match(at(20,17).text,/déjà ton minimum/);assert.match(at(5,9).text,/Garde 5\s€/);
 assert.equal(at(10,6.8).price,9.8);assert.equal(at(8,0,30,{...DEFAULTS,margin:0}).price,7);
 assert.match(at(null,4).text,/illisible/);assert.match(at(20,null).text,/Coût d’achat absent/);
 for(let price=1;price<60;price+=.5)for(let cost=0;cost<30;cost+=.5)for(const days of [30,60]){const p=at(price,cost,days).price;if(p!==undefined)assert.ok(p<price&&p>=cost+DEFAULTS.margin,`${price} ${cost} ${p}`);}
});
test('à faire : fait, reporté et retour automatique quand le suivi change',()=>{
 const list=tasks([online(1,40),online(2,40)]),marks={[list[0].key]:{state:'done'},[list[1].key]:{state:'later',until:T+7}};
 assert.equal(splitTasks(list,marks,T).visible.length,0);assert.deepEqual(brief(splitTasks(list,marks,T+7).visible),['unsold 2']);
 assert.equal(splitTasks(tasks([online(1,35)]),marks,T).visible.length,1);
});
test('historique local : publication non reportée dans le suivi',()=>{
 const history=[{article:'1',at:new Date(2026,11,20,12).toISOString()},{article:'0002',at:new Date(2026,11,19,12).toISOString()},{article:'x',at:'?'}];
 const list=tasks([online(1,40),line(2)],{history});assert.deepEqual(brief(list),['fix 2']);assert.match(list[0].text,/Publié dans Lucie le 19\/12\/2026/);
});
test('nouvelle annonce : rappel de la date, délai et ancienne annonce',()=>{
 const check=(l,history=[])=>relistCheck(l&&parse([l])[0],'1',{today:T,settings:DEFAULTS,history});
 assert.deepEqual(check(line(1)),{warnings:[]});assert.deepEqual(check(null),{warnings:[]});assert.equal(check(sold(1,3)).blocked,'vendu');
 const recent=check(online(1,5)).warnings;assert.equal(recent.length,3);assert.match(recent[1],/récent/);assert.match(recent[2],/une seule annonce/);
 assert.equal(check(online(1,40)).warnings.length,2);assert.equal(check(line(1,{'Date publication Vinted':T-40})).warnings.length,1);
 assert.equal(check(null,[{article:'1',at:new Date(2026,11,20).toISOString()}]).warnings.length,3);
});
test('lecture : GET seulement, délai du tableau facultatif, colonne manquante bloquante',async()=>{
 const session={token:'t',expiresAt:Date.now()+1e5};let delay=()=>({ok:true,json:async()=>({valueRanges:[{values:[['Vinted',14]]}]})});
 const fetcher=async(url,o)=>{assert.equal(o.method,undefined);assert.ok(String(url).startsWith('https://sheets.googleapis.com/'));return new URL(url).searchParams.getAll('ranges').length===1?delay():{ok:true,json:async()=>({valueRanges:[{values:[H,line(1)]},{values:[archiveHeader]}]})};};
 assert.equal((await readToday(session,fetcher)).sheetDays,14);delay=()=>({ok:false,status:400});const r=await readToday(session,fetcher);assert.equal(r.sheetDays,null);assert.equal(r.rows.length,1);
 assert.throws(()=>parseRows([H.filter(h=>h!=='Coût d’achat (€)')],[archiveHeader]),/Coût d’achat/);
 await assert.rejects(readToday(null,fetcher),/Reconnecte/);
});
