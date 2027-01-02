// Messages qui accompagnent une offre, communs à l’appli iPhone et à l’extension : les copies doivent rester identiques.
// Jamais le titre de l’annonce ni le nom de l’acheteur. Le relais ne transporte que le type et le jour.
// Heures d’envoi et durée d’un accord : mêmes valeurs que le journal des envois, qui décide seul.
export const SEND_HOURS={start:8,end:22,approval:4,gap:5};
export const sendingNow=(now=Date.now())=>{const h=new Date(now).getHours();return h>=SEND_HOURS.start&&h<SEND_HOURS.end;};
export const HOURS_NOTE=`Lucie envoie les offres entre ${SEND_HOURS.start} h et ${SEND_HOURS.end} h. Valide-les à partir de ${SEND_HOURS.start} h : un accord ne tient que ${SEND_HOURS.approval} heures.`;
// Offre validée qui attend son tour. L’iPhone la reconnaît à son premier mot, sans nouveau champ dans le relais.
export const QUEUED='Programmée';
export const queuedNote=(at,now=Date.now())=>!sendingNow(at)||dateOf(at)!==dateOf(now)?`${QUEUED}, mais trop tard pour aujourd’hui : à valider à nouveau demain.`:at-now<6e4?`${QUEUED} : départ dans un instant.`:`${QUEUED} vers ${new Date(at).getHours()} h ${String(new Date(at).getMinutes()).padStart(2,'0')}.`;
export const NO_MESSAGE='aucun';
export const MESSAGE_TYPES=[
 {id:'rapide',label:'Envoi rapide',day:true,text:(hello,day)=>`${hello} 😊 Merci pour votre favori ! Je dépose des colis ${day}, votre article pourra partir avec 📦 Envoi rapide et soigné ✨`},
 {id:'simple',label:'Simple',text:hello=>`${hello} 😊 Merci pour votre favori ! Je vous fais une petite offre, n’hésitez pas si vous avez une question ✨`},
 {id:'lot',label:'Proposer un lot',text:hello=>`${hello} 😊 Merci pour votre favori ! Si un autre article de mon dressing vous plaît, je peux vous faire un prix et tout envoyer ensemble 📦`},
 {id:NO_MESSAGE,label:'Offre seule, sans message',text:()=>''}
];
const DAYS=['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'],NOON=12;
// Fériés à date fixe : comme le dimanche, le choix automatique les saute.
const CLOSED=new Set(['01-01','05-01','05-08','07-14','08-15','11-01','11-11','12-25']);
const at=(now,days)=>{const d=new Date(now);return new Date(d.getFullYear(),d.getMonth(),d.getDate()+days);};
export const dateOf=(now=Date.now(),days=0)=>{const d=at(now,days);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const said=(now,i)=>['aujourd’hui','demain'][i]||DAYS[at(now,i).getDay()];
// Kevin dépose chaque jour : aujourd’hui avant midi, demain ensuite.
export function nextDeposit(now=Date.now()){
 let i=new Date(now).getHours()<NOON?0:1;while(at(now,i).getDay()===0||CLOSED.has(dateOf(now,i).slice(5)))i++;
 return said(now,i);
}
export const depositDays=(now=Date.now())=>[{day:'',label:`Automatique (${nextDeposit(now)})`},{day:dateOf(now),label:'Aujourd’hui'},{day:dateOf(now,1),label:'Demain'}];
export const messageType=id=>MESSAGE_TYPES.find(t=>t.id===id)||null;
// Un jour choisi à la main (`on` : date de ce choix) ne vaut que ce jour-là ; ensuite, retour à l’automatique.
export const chosenDay=({day,on}={},now=Date.now())=>day&&(!on||on===dateOf(now))&&[0,1].some(i=>dateOf(now,i)===day)?day:'';
// Texte au moment de l’envoi : la salutation et le mot « demain » sont toujours recalculés.
export function messageText(message={},now=Date.now()){
 const kind=messageType(message.type);if(!kind)return {ok:false,reason:'Choisis le type de message.'};
 const day=chosenDay(message,now),word=day?said(now,day===dateOf(now)?0:1):nextDeposit(now);
 return {ok:true,text:kind.text(new Date(now).getHours()>=18?'Bonsoir':'Bonjour',word)};
}
