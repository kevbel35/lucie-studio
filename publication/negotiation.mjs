// Règles de prix de la messagerie : calcul fixe, sans IA, sans accès à Vinted ni au tableau. Tous les calculs sont en centimes.
export const PRICE_DEFAULTS={
 margin:3,
 // Baisse maximale en euros selon le prix affiché. La dernière tranche vaut aussi au-dessus.
 tiers:[{upTo:10,drop:2},{upTo:20,drop:4},{upTo:40,drop:8},{upTo:100,drop:15},{upTo:200,drop:25}],
 // Part de la baisse possible accordée à chaque contre-offre, avant le dernier prix.
 steps:[.5,.8],
 favouritePercent:10,
 sheetMinutes:60
};
const cents=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?Math.round(value*100):null;
const euros=value=>value/100;
const manual=reason=>({action:'manual',reason});

// Dizaine de centimes sous 15 €, demi-euro sous 25 €, euro au-dessus.
function rounded(value){const unit=value<1500?10:value<2500?50:100;return Math.round(value/unit)*unit;}

// Minimum de l’article : le plus élevé entre le choix de Kevin, le coût + marge et la baisse maximale de la tranche.
export function floorPrice({price,cost,manualFloor},settings=PRICE_DEFAULTS){
 const shown=cents(price),bought=cents(cost),margin=cents(settings.margin);
 if(!shown)return {ok:false,reason:'Prix affiché absent ou illisible.'};
 if(bought===null)return {ok:false,reason:'Coût d’achat absent ou illisible.'};
 if(margin===null||!settings.tiers?.length)return {ok:false,reason:'Réglages de prix incomplets.'};
 const own=manualFloor==null?0:cents(manualFloor);if(own===null)return {ok:false,reason:'Prix minimum saisi illisible.'};
 const tier=settings.tiers.find(t=>shown<=cents(t.upTo))||settings.tiers.at(-1),drop=cents(tier.drop);
 if(drop===null)return {ok:false,reason:'Réglages de prix incomplets.'};
 const floor=Math.max(own,bought+margin,shown-Math.min(drop,Math.floor(shown/2)));
 if(floor>shown)return {ok:false,reason:'Le prix affiché est déjà sous ton minimum.'};
 return {ok:true,floor:euros(floor)};
}

// Réponse à une offre reçue. `proposed` : prix déjà proposés à cet acheteur, favoris compris. `accepted` : prix déjà accepté.
export function answerOffer({price,cost,manualFloor,offer,proposed=[],accepted=null},settings=PRICE_DEFAULTS){
 const amount=cents(offer),shown=cents(price);
 if(!amount)return manual('Montant de l’offre illisible.');
 if(accepted!=null){const agreed=cents(accepted);if(!agreed)return manual('Prix déjà accepté illisible.');return {action:amount===agreed?'accept':'remind',price:euros(agreed)};}
 const minimum=floorPrice({price,cost,manualFloor},settings);if(!minimum.ok)return manual(minimum.reason);
 if(amount>shown)return manual('L’offre dépasse le prix affiché.');
 const past=proposed.map(cents);if(past.some(p=>!p))return manual('Un prix déjà proposé est illisible.');
 const floor=cents(minimum.floor),last=past.length?Math.min(...past):null;
 // Le minimum a monté depuis la dernière proposition : ni reprise de parole, ni vente à perte décidées seules.
 if(last!==null&&last<floor)return manual('Un prix plus bas que ton minimum actuel a déjà été proposé.');
 // Un prix déjà proposé reste valable : si l’acheteur offre plus, on lui rappelle ce prix au lieu d’en profiter.
 if(last!==null&&amount>last)return {action:'remind',price:euros(last)};
 if(amount>=floor)return {action:'accept',price:euros(amount)};
 if(last===floor)return {action:'refuse',price:euros(floor)};
 const ceiling=last??shown;
 for(const step of settings.steps){const target=Math.max(floor,rounded(shown-(shown-floor)*step));if(target<ceiling&&target>floor)return {action:'counter',price:euros(target)};}
 return floor<ceiling?{action:'final',price:euros(floor)}:{action:'refuse',price:euros(floor)};
}

// Offre à préparer pour un favori. Elle attend toujours la validation de Kevin.
export function favouriteOffer({price,cost,manualFloor},settings=PRICE_DEFAULTS){
 const minimum=floorPrice({price,cost,manualFloor},settings);if(!minimum.ok)return manual(minimum.reason);
 const percent=settings.favouritePercent;if(!(percent>=5&&percent<=20))return manual('La remise aux favoris doit être entre 5 et 20 %.');
 const shown=cents(price),offer=Math.max(cents(minimum.floor),rounded(shown*(100-percent)/100));
 if(offer>=shown)return manual('Aucune baisse possible sans passer sous ton minimum.');
 return {action:'propose',price:euros(offer),profit:euros(offer-cents(cost))};
}

// Lot : la somme des minimums est le minimum du lot. Un seul article douteux bloque tout.
export function bundleOffer(items,settings=PRICE_DEFAULTS){
 if(!Array.isArray(items)||items.length<2)return manual('Un lot contient au moins deux articles.');
 let total=0,floor=0,cost=0;
 for(const item of items){const minimum=floorPrice(item,settings);if(!minimum.ok)return manual(`Article #${item.number??'?'} : ${minimum.reason}`);total+=cents(item.price);floor+=cents(minimum.floor);cost+=cents(item.cost);}
 const percent=settings.favouritePercent;if(!(percent>=5&&percent<=20))return manual('La remise aux favoris doit être entre 5 et 20 %.');
 const offer=Math.max(floor,rounded(total*(100-percent)/100));
 if(offer>=total)return manual('Aucune baisse possible sans passer sous ton minimum.');
 return {action:'propose',price:euros(offer),total:euros(total),profit:euros(offer-cost)};
}

// Dernier contrôle avec le suivi. `row` vient de parseRows (today.mjs), `sheetAt` est l’heure de lecture.
export function articleGate(row,{sheetAt,now=Date.now()},settings=PRICE_DEFAULTS){
 if(!row)return {state:'blocked',reason:'Article absent du suivi.'};
 if(row.reason)return {state:'blocked',reason:`Article bloqué : ${row.reason}.`};
 if(row.sold)return {state:'blocked',reason:'Article vendu.'};
 const age=now-sheetAt;
 if(!Number.isFinite(age)||age<0||age>settings.sheetMinutes*6e4)return {state:'blocked',reason:'Suivi trop ancien : reconnecte Google.'};
 if(!row.vinted)return {state:'manual',reason:'Article non coché « En ligne sur Vinted » dans le suivi.'};
 if(row.ebay)return {state:'manual',reason:'Article aussi en ligne sur eBay.'};
 if(row.check)return {state:'manual',reason:`Ton suivi signale « ${row.check} ».`};
 return {state:'ok'};
}
