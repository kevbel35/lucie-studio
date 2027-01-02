import test from 'node:test';
import assert from 'node:assert/strict';
import {MESSAGE_TYPES,chosenDay,depositDays,messageText,nextDeposit,queuedNote} from '../offer-messages.mjs';
const at=(day,hour)=>new Date(2026,11,day,hour).getTime();
test('messages : le modèle de Kevin, avec la bonne salutation',()=>{
 const said=(m,day,hour)=>messageText({type:'rapide',...m},at(day,hour)).text;
 assert.equal(said({},22,19),'Bonsoir 😊 Merci pour votre favori ! Je dépose des colis demain, votre article pourra partir avec 📦 Envoi rapide et soigné ✨');
 assert.match(said({},22,9),/^Bonjour .*colis aujourd’hui,/);
 assert.equal(messageText({type:'inconnu'}).ok,false);assert.equal(messageText({type:'aucun'}).text,'');for(const t of MESSAGE_TYPES)assert.match(t.id,/^[a-z]{2,20}$/);
});
test('messages : aujourd’hui avant midi, demain ensuite, sans dimanche ni Noël',()=>{
 for(const [day,hour,word] of [[22,11,'aujourd’hui'],[22,12,'demain'],[24,11,'aujourd’hui'],[24,15,'samedi'],[25,9,'demain'],[26,15,'lundi'],[27,9,'demain'],[31,20,'samedi']])assert.equal(nextDeposit(at(day,hour)),word,day+' '+hour);
});
test('messages : un choix à la main l’emporte, pour la journée seulement',()=>{
 const pick={type:'rapide',day:'2026-12-25',on:'2026-12-24'};assert.match(messageText(pick,at(24,9)).text,/colis demain,/);
 assert.equal(chosenDay(pick,at(25,9)),'');assert.equal(chosenDay({day:'2026-12-20'},at(24,9)),'');assert.equal(chosenDay({day:'2026-12-24'},at(24,20)),'2026-12-24');
 assert.deepEqual(depositDays(at(22,15)).map(d=>d.label),['Automatique (demain)','Aujourd’hui','Demain']);
});
test('file d’envoi : l’heure prévue, jamais après la fermeture ni le lendemain',()=>{
 const now=at(22,21);assert.equal(queuedNote(now+1000,now),'Programmée : départ dans un instant.');assert.equal(queuedNote(now+5*6e4,now),'Programmée vers 21 h 05.');
 assert.match(queuedNote(at(22,22),now),/trop tard/);assert.match(queuedNote(at(23,9),now),/trop tard/);
});
