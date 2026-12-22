// Messages qui accompagnent une offre, communs à l’appli iPhone et à l’extension : les copies doivent rester identiques.
// Jamais le titre de l’annonce ni le nom de l’acheteur. Le relais ne transporte que le type et le jour.
export const NO_MESSAGE='aucun';
export const MESSAGE_TYPES=[
 {id:'rapide',label:'Envoi rapide',day:true,text:(hello,day)=>`${hello} 😊 Merci pour votre favori ! Je dépose des colis ${day}, votre article pourra partir avec 📦 Envoi rapide et soigné ✨`},
 {id:'simple',label:'Simple',text:hello=>`${hello} 😊 Merci pour votre favori ! Je vous fais une petite offre, n’hésitez pas si vous avez une question ✨`},
 {id:'lot',label:'Proposer un lot',text:hello=>`${hello} 😊 Merci pour votre favori ! Si un autre article de mon dressing vous plaît, je peux vous faire un prix et tout envoyer ensemble 📦`},
 {id:NO_MESSAGE,label:'Offre seule, sans message',text:()=>''}
];
const DAYS=['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'],AHEAD=6;
const at=(now,days)=>{const d=new Date(now);return new Date(d.getFullYear(),d.getMonth(),d.getDate()+days);};
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
// Jours de dépôt proposés, d’aujourd’hui à dans six jours. Au-delà, le nom du jour serait ambigu.
export const depositDays=(now=Date.now())=>Array.from({length:AHEAD+1},(_,i)=>{const d=at(now,i),name=DAYS[d.getDay()];return {day:iso(d),said:['aujourd’hui','demain'][i]||name,label:`${i<2?['Aujourd’hui','Demain'][i]+', ':''}${name} ${d.getDate()}`};});
export const messageType=id=>MESSAGE_TYPES.find(t=>t.id===id)||null;
// Texte au moment de l’envoi : la date est gardée, le mot « demain » et la salutation sont recalculés.
export function messageText({type,day}={},now=Date.now()){
 const kind=messageType(type);if(!kind)return {ok:false,reason:'Choisis le type de message.'};
 const said=kind.day?depositDays(now).find(d=>d.day===day)?.said:'';
 if(kind.day&&!said)return {ok:false,reason:'Choisis ton prochain jour de dépôt des colis.'};
 return {ok:true,text:kind.text(new Date(now).getHours()>=18?'Bonsoir':'Bonjour',said)};
}
