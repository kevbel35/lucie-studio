import test from 'node:test';
import assert from 'node:assert/strict';
import {MESSAGE_TYPES,depositDays,messageText} from '../offer-messages.mjs';
const at=(day,hour)=>new Date(2026,11,day,hour).getTime();
test('messages : le modèle de Kevin, avec la bonne salutation et le vrai jour',()=>{
 const said=(day,hour,date)=>messageText({type:'rapide',day:date},at(day,hour)).text;
 assert.equal(said(22,19,'2026-12-23'),'Bonsoir 😊 Merci pour votre favori ! Je dépose des colis demain, votre article pourra partir avec 📦 Envoi rapide et soigné ✨');
 assert.match(said(23,9,'2026-12-23'),/^Bonjour .*colis aujourd’hui,/);assert.match(said(22,17,'2026-12-24'),/^Bonjour .*colis jeudi,/);
 for(const day of [null,undefined,'','2026-12-21','2026-12-29'])assert.match(messageText({type:'rapide',day},at(22,10)).reason,/jour de dépôt/);
 assert.equal(messageText({type:'inconnu'}).ok,false);assert.equal(messageText({type:'aucun'}).text,'');
});
test('messages : sept jours distincts, y compris en fin d’année',()=>{
 const days=depositDays(at(29,23));assert.equal(days.length,7);assert.equal(new Set(days.map(d=>d.said)).size,7);assert.equal(days.at(-1).day,'2027-01-04');assert.equal(days[1].label,'Demain, mercredi 30');
 for(const t of MESSAGE_TYPES)assert.match(t.id,/^[a-z]{2,20}$/);
});
