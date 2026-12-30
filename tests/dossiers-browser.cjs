'use strict';
// Purchases in series, expenses, parcels, returns and records to complete, in real Chromium in front of a simulated Google sheet.
const {test, before, after, beforeEach, afterEach} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {root, serve, launch, chip} = require('./helpers/browser.cjs');
const {article, balance, blank, dayOf, fakeSheet} = require('./helpers/suivi-fixture.cjs');
let browser, hosted, context, page, sheet, google;
const today = dayOf(new Date()), shots = process.env.LUCIE_SHOTS;
before(async () => {hosted = await serve('/', path.join(root, 'studio')); browser = await launch();});
after(async () => {await browser?.close(); hosted.server.close();});
beforeEach(async () => {
  const hole = missing => ({[missing]: '', 'Contrôle': 'À vérifier : ' + missing});
  sheet = fakeSheet([article(1, 'ligne', {'Prix annoncé (€)': 20}), article(2, 'ligne', {'Prix annoncé (€)': 25}), article(3, 'preparer', hole('Taille')), article(4, 'pret', hole('État')), article(5, 'encaisse'), article(6, 'encaisser'), article(9, 'preparer'), ...Array.from({length: 6}, blank)]);
  google = {posts: 0, down: false};
  context = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: shots ? 2 : 1, colorScheme: process.env.LUCIE_DARK ? 'dark' : 'light', serviceWorkers: 'block', reducedMotion: 'reduce'});
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), headers = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type', 'Access-Control-Allow-Methods': 'GET,POST'};
    if (url.origin === hosted.origin) return route.continue();
    if (url.hostname !== 'sheets.googleapis.com' || google.down) return route.abort();
    if (request.method() === 'OPTIONS') return route.fulfill({status: 204, headers});
    if (request.method() === 'POST' && url.pathname.endsWith(':batchClear')) {google.clears = (google.clears || 0) + 1; if (google.clears === google.failed) return route.abort(); sheet.clear(request.postDataJSON().ranges); return route.fulfill({headers, json: {}});}
    if (request.method() === 'POST') {google.posts++; const body = request.postDataJSON(); assert.equal(body.valueInputOption, 'RAW'); sheet.write(body.data); if (google.lost) {google.lost = false; return route.abort();} return route.fulfill({headers, json: {}});}
    const ranges = url.searchParams.getAll('ranges'), values = sheet.read(ranges).map((r, i) => /republier/.test(ranges[i]) ? {values: [[14, 'jours', '', 'eBay', 14]]} : /Bilan/.test(ranges[i]) ? {values: balance()} : r); return route.fulfill({headers, json: {valueRanges: values}});
  });
  page = await context.newPage(); page.failures = []; page.on('pageerror', e => page.failures.push(String(e)));
  await page.addInitScript(() => {
    if (!localStorage.getItem('started')) {
      localStorage.setItem('started', '1'); localStorage.setItem('lucieDriveConfig', JSON.stringify({client: '123-test.apps.googleusercontent.com'})); localStorage.setItem('lucieSheet', JSON.stringify({id: 'essai', name: 'Suivi de test'}));
      localStorage.setItem('lucieDriveAccount', 'a@example.com'); sessionStorage.setItem('lucieDriveSession', JSON.stringify({token: 'test-only', expires: Date.now() + 36e5, account: 'a@example.com'}));
    }
  });
  await start();
});
afterEach(async () => {const failures = page.failures; await context.close(); assert.deepEqual(failures, []);});
async function start() {await page.goto(hosted.origin + '/'); await page.evaluate(() => window.draftReady); await page.waitForFunction(() => /lue? |saisie/.test(document.getElementById('homeSyncText').textContent));}
const tap = name => page.getByRole('button', {name, exact: true}).click(), menu = async name => {await tap('Noter'); await tap(name);};
const open = async n => {await page.click('[data-view=queue]'); await page.locator('#stockChips').getByRole('button', {name: /^Tous/}).click(); await page.getByRole('button', {name: new RegExp('^Article ' + n + ',')}).click();};
const bar = text => page.waitForFunction(t => {const b = document.getElementById('gestureBar'); return !b.hidden && new RegExp(t).test(b.textContent);}, text);
const shot = async name => {if (shots) await page.screenshot({path: path.join(shots, name + (process.env.LUCIE_DARK ? '-sombre' : '') + '.png')});};
const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#gesture[open],#buyPanel')].every(e => e.scrollWidth <= e.clientWidth));
async function buy(name, cost, more = {}) {await page.locator('#buyPanel').getByRole('button', {name: more.cat || 'Haut', exact: true}).click(); await page.fill('#buyPanel label:has-text("Nom") input', name); await page.fill('#buyPanel label:has-text("Coût") input', cost); if (more.size) await page.fill('#buyPanel label:has-text("Taille") input', more.size); await tap('Noter et passer au suivant');}

test('back from a flea market: common facts once, three articles, one request, then the capture', async () => {
  await menu('Des achats'); await page.fill('#gesture label:has-text("Lieu") input', 'Brocante du port'); await shot('achats-commun'); assert.ok(await wide()); await page.click('#gestureSave');
  assert.match(await page.innerText('#buyPanel'), /Brocante du port[\s\S]*Aujourd’hui, espèces/); assert.equal(await page.inputValue('#buyPanel label:has-text("Numéro") input'), '10', 'After 9, never 7 or 8');
  await buy('Pull en laine', '4', {size: 'L'}); await buy('Jean noir', '3,5', {cat: 'Pantalon'}); assert.equal(await page.inputValue('#buyPanel label:has-text("Numéro") input'), '12'); await page.locator('#buyPanel').getByRole('button', {name: 'Autre', exact: true}).click(); await page.fill('#buyPanel label:has-text("Nom") input', 'Camion'); await page.fill('#buyPanel label:has-text("Coût") input', '2'); await shot('achats'); assert.ok(await wide());
  // The last one, typed but not added, is saved too.
  await page.click('#buySave'); await bar('3 achats enregistrés'); assert.equal(google.posts, 1); assert.deepEqual([10, 11, 12].map(n => ['Article / lot', 'Catégorie', 'Coût d’achat (€)', 'Lieu d’achat', 'Date d’achat', 'Paiement de l’achat', 'Statut'].map(k => sheet.cell(n, k))), [['Pull en laine', 'Haut', 4, 'Brocante du port', today, 'Espèces', 'À préparer'], ['Jean noir', 'Pantalon', 3.5, 'Brocante du port', today, 'Espèces', 'À préparer'], ['Camion', 'Autre', 2, 'Brocante du port', today, 'Espèces', 'À préparer']]);
  await tap('Photographier le 10'); assert.equal(await page.inputValue('#article'), '10'); assert.match(await page.innerText('#stockHint'), /Pull en laine/);
});

test('one price for everything, a wrong number, and a list kept after closing', async () => {
  await menu('Des achats'); await page.fill('#gesture label:has-text("Lieu") input', 'Brocante'); await page.fill('#gesture label:has-text("Prix pour le tout") input', '10'); await page.click('#gestureSave'); await buy('Lot A', ''); await buy('Lot B', '');
  await page.fill('#buyPanel label:has-text("Numéro") input', '7'); await buy('Lot C', ''); assert.match(await page.innerText('.gesture-note'), /ne doit pas être réutilisé/); await page.fill('#buyPanel label:has-text("Numéro") input', '12');
  await page.reload(); await page.evaluate(() => window.draftReady); await page.waitForFunction(() => !document.getElementById('homeNote').hidden); await menu('Reprendre les achats, 2 articles'); assert.equal(await page.inputValue('#buyPanel label:has-text("Nom") input'), 'Lot C'); await tap('Noter et passer au suivant');
  assert.match(await page.innerText('.buy-list'), /3 articles notés[\s\S]*3,34 €[\s\S]*3,33 €[\s\S]*3,33 €/); await page.click('#buySave'); await bar('3 achats enregistrés'); assert.deepEqual([10, 11, 12].map(n => sheet.cell(n, 'Coût d’achat (€)')), [3.34, 3.33, 3.33]);
});

test('an answer lost while creating: nothing is created twice', async () => {
  google.lost = true; await menu('Une dépense'); await page.fill('.price-field input', '3,04'); await page.fill('#gesture label:has-text("Article concerné") input', '1'); await shot('depense'); assert.ok(await wide()); await page.click('#gestureSave'); await bar('à synchroniser');
  await page.click('#homeSync'); await page.waitForFunction(() => JSON.parse(localStorage.getItem('lucieGestes'))[0].state === 'fait'); assert.equal(google.posts, 1); assert.deepEqual(sheet.tabs['Dépenses'].lines.slice(2), [[today, 'Vinted', 'Boost', 3.04, 'Solde Vinted', '', 1, 'Boost — article 1']]);
  await page.click('#openSettings'); assert.match(await page.innerText('#gestureLog'), /Dépense 3,04 €, boost/);
});

test('a parcel from the sale panel, then its payment in one tap', async () => {
  await open(1); await tap('Vendu'); await tap('Plusieurs articles dans ce colis'); assert.equal(await page.isDisabled('#gestureSave'), true); await page.fill('#gesture label:has-text("Ajouter un article") input', '5'); await tap('Ajouter'); assert.match(await page.innerText('.gesture-note'), /déjà vendu/);
  await page.fill('#gesture label:has-text("Ajouter un article") input', '2'); await tap('Ajouter'); await page.fill('.price-field input', '36'); assert.match(await page.innerText('.cash-list'), /16 €[\s\S]*20 €/); await shot('colis'); assert.ok(await wide()); await page.click('#gestureSave'); await bar('Vente du lot L002 : enregistrée');
  await tap('Lot encaissé'); await page.click('#gestureSave'); await bar('Encaissement du lot L002 : enregistré'); assert.deepEqual([1, 2].map(n => sheet.cell(n, 'Statut')), ['Encaissée', 'Encaissée']); assert.equal(sheet.tabs['Registre lots'].lines[2][4], 'Encaissé'); assert.equal(google.posts, 2);
});

test('a paid sale comes back: received, refunded, in stock again', async () => {
  await open(5); await tap('Autres actions'); await tap('Noter un retour'); assert.equal(await page.isVisible('.price-field'), false, 'No amount at this step'); await page.click('#gestureSave'); await bar('Retour du 5 : enregistré'); await tap('Suivre le retour'); await page.click('#gestureSave'); await bar('Retour du 5 : enregistré'); assert.equal(sheet.cell(5, 'Retour / annulation'), 'Retour reçu');
  await tap('Suivre le retour'); assert.equal(await page.inputValue('.price-field input'), '10'); await shot('retour'); assert.ok(await wide()); await page.click('#gestureSave'); await page.waitForFunction(() => /Remettre en stock/.test(document.getElementById('articlePanel').textContent)); await bar('Retour du 5 : enregistré');
  await page.locator('.action-bar').getByRole('button', {name: 'Remettre en stock'}).click(); await shot('stock'); await page.click('#gestureSave'); await bar('Remise en stock du 5 : enregistrée'); assert.deepEqual([sheet.cell(5, 'Statut'), sheet.cell(5, 'Prix de vente (€)')], ['À préparer', '']); assert.equal(sheet.tabs['Historique transactions'].lines[2][0], 5);
});

test('a sale never paid comes back: nothing invisible stays in the sheet, the article is no longer online', async () => {
  google.failed = 1; await open(6); await tap('Autres actions'); await tap('Noter un retour ou une annulation'); await tap('Reçu'); await page.click('#gestureSave'); await bar('Retour du 6 : enregistré');
  await page.locator('.action-bar').getByRole('button', {name: 'Remettre en stock'}).click(); await page.click('#gestureSave'); await bar('Remise en stock du 6 : enregistrée');
  assert.equal(google.clears, 2, 'Tried again after a failure'); assert.deepEqual([...sheet.ghosts], []); assert.equal(sheet.tabs['Historique transactions'].lines[2][8], 'Non encaissée');
  const steps = () => page.locator('.steps li').evaluateAll(l => l.map(e => e.getAttribute('aria-label').replace(/ : (?!pas encore).*/, ' : fait'))); assert.deepEqual(await steps(), ['Acheté : fait', 'En ligne : pas encore', 'Vendu : pas encore', 'Encaissé : pas encore']); assert.match(await page.innerText('.online-boxes'), /Plus en ligne/);
  await page.locator('.repere-add').waitFor(); await shot('remis-en-stock');
  assert.ok(await page.evaluate(() => {const b = document.querySelector('.repere-add').getBoundingClientRect(); return [...document.querySelectorAll('#articlePanel>.stock-shot>svg,#articlePanel>.stock-shot>span')].every(e => e.getBoundingClientRect().right <= b.left);}), 'The button hides nothing');
  await open(1); assert.match((await steps())[1], /fait/);
});

test('records one after the other, asking only for what is missing', async () => {
  await page.click('[data-view=queue]'); await chip(page, /^Fiches à compléter/); await tap('Compléter une fiche après l’autre'); const first = await page.innerText('#gesture'); assert.match(first, /Fiche du 4[\s\S]*État/); assert.doesNotMatch(first, /Taille/);
  await tap('Très bon état'); await page.click('#gestureSave'); await page.waitForFunction(() => /Fiche du 3/.test(document.getElementById('gesture').textContent)); await tap('M'); await shot('fiche'); assert.ok(await wide()); await page.click('#gestureSave'); await page.waitForFunction(() => JSON.parse(localStorage.getItem('lucieGestes')).filter(o => o.state === 'fait').length === 2);
  assert.equal(sheet.cell(4, 'État'), 'Très bon état'); assert.equal(sheet.cell(3, 'Taille'), 'M'); assert.match(await page.innerText('#stockCount'), /Aucun article/);
});
