'use strict';
// Sales, payments, listings and prices noted on the phone, in real Chromium in front of a simulated Google sheet.
const {test, before, after, beforeEach, afterEach} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {root, serve, launch} = require('./helpers/browser.cjs');
const {article, answer, dayOf, fakeSheet} = require('./helpers/suivi-fixture.cjs');
let browser, hosted, context, page, sheet, google;
const today = dayOf(new Date());
before(async () => {hosted = await serve('/', path.join(root, 'studio')); browser = await launch();});
after(async () => {await browser?.close(); hosted.server.close();});
beforeEach(async () => {
  sheet = fakeSheet([article(1, 'preparer'), article(2, 'pret', {'Prix annoncé (€)': ''}), article(3, 'ligne'), article(4, 'encaisser', {'Date de vente': today - 9}), article(5, 'encaisser'), article(6, 'encaisser', {'N° de lot': 'L001'}), article(7, 'encaisse')]);
  google = {posts: 0, down: false, status: 0};
  context = await browser.newContext({viewport: {width: 390, height: 844}, serviceWorkers: 'block', reducedMotion: 'reduce'});
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), headers = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type', 'Access-Control-Allow-Methods': 'GET,POST'};
    if (url.origin === hosted.origin) return route.continue();
    if (url.hostname !== 'sheets.googleapis.com' || google.down) return route.abort();
    if (request.method() === 'OPTIONS') return route.fulfill({status: 204, headers});
    if (google.status) return route.fulfill({status: google.status, headers, json: {error: {}}});
    if (request.method() === 'POST') {
      google.posts++; const body = request.postDataJSON(); assert.equal(body.valueInputOption, 'RAW'); assert.match(url.pathname, /\/essai\/values:batchUpdate$/); await google.hold; sheet.write(body.data);
      if (google.lost) {google.lost = false; return route.abort();} return route.fulfill({headers, json: {}});
    }
    const full = answer(sheet.lines.slice(1)), n = url.searchParams.getAll('ranges').length; return route.fulfill({headers, json: {valueRanges: full.valueRanges.slice(0, n)}});
  });
  page = await context.newPage(); page.failures = []; page.on('pageerror', e => page.failures.push(String(e)));
  await page.addInitScript(() => {
    if (!localStorage.getItem('started')) {
      localStorage.setItem('started', '1'); localStorage.setItem('lucieDriveConfig', JSON.stringify({client: '123-test.apps.googleusercontent.com'})); localStorage.setItem('lucieSheet', JSON.stringify({id: 'essai', name: 'Suivi de test'}));
      localStorage.setItem('lucieDriveAccount', 'a@example.com'); sessionStorage.setItem('lucieDriveSession', JSON.stringify({token: 'test-only', expires: Date.now() + 36e5, account: 'a@example.com'}));
    }
    window.google = {accounts: {oauth2: {initTokenClient: o => ({requestAccessToken: () => o.callback({access_token: 'test-only', expires_in: 3600})})}}};
  });
  await start();
});
afterEach(async () => {const failures = page.failures; await context.close(); assert.deepEqual(failures, []);});
async function start() {await page.goto(hosted.origin + '/'); await page.evaluate(() => window.draftReady); await page.waitForFunction(() => /lue? /.test(document.getElementById('homeSyncText').textContent) || /saisie/.test(document.getElementById('homeSyncText').textContent)); await page.click('[data-view=queue]');}
const open = n => page.getByRole('button', {name: new RegExp('^Article ' + n + ',')}).click();
const tap = name => page.getByRole('button', {name, exact: true}).click();
const bar = text => page.waitForFunction(t => {const b = document.getElementById('gestureBar'); return !b.hidden && new RegExp(t).test(b.textContent);}, text);

test('a sale: three taps, the money left before saving, then undo', async () => {
  await open(3); await tap('Vendu'); assert.equal(await page.inputValue('.price-field input'), '12'); assert.match(await page.innerText('.gesture-result'), /Il te reste\s+9,00 €/);
  await page.fill('.price-field input', '10,5'); assert.match(await page.innerText('.gesture-result'), /7,50 €/); await tap('Hier'); await page.click('#gestureSave');
  await bar('Vente du 3 : enregistré'); assert.deepEqual(['Vendu', 'Plateforme de vente', 'Date de vente', 'Prix de vente (€)'].map(k => sheet.cell(3, k)), [true, 'Vinted', today - 1, 10.5]);
  assert.match(await page.innerText('#articlePanel'), /À encaisser[\s\S]*7,50 €/); await page.locator('#gestureBar').getByRole('button', {name: 'Annuler'}).click();
  await bar('Annulation du 3 : enregistré'); assert.equal(sheet.cell(3, 'Vendu'), false); assert.equal(sheet.cell(3, 'Prix de vente (€)'), ''); assert.match(await page.innerText('#articlePanel'), /En ligne/);
});

test('a wrong price or date never leaves the panel, a loss is announced', async () => {
  await open(3); await tap('Vendu');
  for (const wrong of ['', '0', 'abc', '12,345', '-4']) {await page.fill('.price-field input', wrong); await page.click('#gestureSave'); assert.match(await page.innerText('.gesture-note'), /Écris un prix/);}
  await page.fill('.price-field input', '2'); assert.match(await page.innerText('.gesture-result'), /Sous le coût d’achat\s+-1,00 €/);
  await tap('Autre date'); await page.click('#gestureSave'); assert.match(await page.innerText('.gesture-note'), /Choisis une date/); assert.equal(google.posts, 0); assert.equal(await page.isVisible('#gesture'), true);
});

test('several payments at once, lots left aside, one request', async () => {
  await page.locator('#stockChips').getByRole('button', {name: /À encaisser/}).click(); await tap('Encaisser plusieurs ventes'); assert.equal(await page.locator('.cash-list label').count(), 2, 'The lot stays in the sheet');
  assert.equal(await page.isDisabled('#gestureSave'), true); for (const box of await page.locator('.cash-list input').all()) await box.check(); assert.equal(await page.innerText('#gestureSave'), 'Encaisser 2 ventes, 20 €'); await page.click('#gestureSave');
  await bar('2 encaissements enregistrés'); assert.equal(google.posts, 1); assert.deepEqual([4, 5, 6].map(n => sheet.cell(n, 'Date d’encaissement')), [today, today, '']);
  await page.locator('#stockChips').getByRole('button', {name: /Tous/}).click(); await open(6); assert.equal(await page.getByRole('button', {name: 'Encaissé', exact: true}).count(), 0);
});

test('online with a missing price, a new price, then removed', async () => {
  await open(2); await tap('Noter en ligne'); await page.click('#gestureSave'); assert.match(await page.innerText('.gesture-note'), /Écris un prix/); await page.fill('.price-field input', '14,90'); await page.click('#gestureSave'); await bar('Mise en ligne du 2 : enregistré');
  assert.deepEqual(['Prix annoncé (€)', 'En ligne sur Vinted', 'Date publication Vinted', 'Date de mise en ligne', 'Statut'].map(k => sheet.cell(2, k)), [14.9, true, today, today, 'En ligne']);
  await tap('Autres actions'); await tap('Changer le prix'); await page.fill('.price-field input', '11'); await page.click('#gestureSave'); await bar('Prix du 2 : enregistré'); assert.equal(sheet.cell(2, 'Prix annoncé (€)'), 11);
  await tap('Autres actions'); await tap('Noter retiré de la vente'); await page.click('#gestureSave'); await bar('Retrait du 2 : enregistré'); assert.equal(sheet.cell(2, 'Statut'), 'À publier');
});

test('double tap: one sale only', async () => {
  let go; google.hold = new Promise(r => {go = r;}); await open(3); await tap('Vendu'); await page.evaluate(() => {const b = document.getElementById('gestureSave'); b.click(); b.click();});
  await bar('envoi au tableau'); go(); await bar('enregistré'); assert.equal(google.posts, 1); assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('lucieGestes')).length), 1);
});

test('offline: kept on the phone, shown at once, sent once the network is back, even after closing', async () => {
  google.down = true; await open(3); await tap('Vendu'); await page.click('#gestureSave'); await bar('gardé ici, à synchroniser'); assert.match(await page.innerText('#articlePanel'), /à synchroniser[\s\S]*À encaisser/);
  await page.goto(hosted.origin + '/manifest.webmanifest'); google.down = false; await start(); await page.waitForFunction(() => JSON.parse(localStorage.getItem('lucieGestes'))[0].state === 'fait'); assert.equal(google.posts, 1); assert.equal(sheet.cell(3, 'Prix de vente (€)'), 12);
});

test('answer lost after writing: read again, never written twice', async () => {
  google.lost = true; await open(3); await tap('Vendu'); await page.click('#gestureSave'); await bar('à synchroniser'); await page.locator('.gesture-wait').getByRole('button', {name: 'Envoyer'}).click(); await bar('Vente du 3 : enregistré'); assert.equal(google.posts, 1);
  assert.match(await page.innerText('#articlePanel'), /À encaisser/, 'The screen follows the sheet, not the copy from before');
});

test('Google session expired: kept, then one tap reconnects and sends', async () => {
  await page.evaluate(() => sessionStorage.clear()); google.down = true; await page.reload(); google.down = false; await page.evaluate(() => window.draftReady); await page.click('[data-view=queue]');
  await open(3); await tap('Vendu'); await page.click('#gestureSave'); await bar('gardé ici'); assert.equal(google.posts, 0); await page.locator('#gestureBar').getByRole('button', {name: 'Reconnecter'}).click(); await bar('Vente du 3 : enregistré'); assert.equal(google.posts, 1);
});

test('sheet changed meanwhile: both values are shown and the choice is respected', async () => {
  sheet.write([{range: "'Ventes'!O11", values: [[20]]}]); await open(3); await tap('Autres actions'); await tap('Changer le prix'); await page.fill('.price-field input', '9'); await page.click('#gestureSave'); await bar('à vérifier');
  assert.match(await page.innerText('.gesture-wait'), /Prix annoncé : 20,00 € dans le tableau, 9,00 € dans ta saisie/); assert.equal(google.posts, 0); await tap('Mettre ma saisie'); await bar('Prix du 3 : enregistré'); assert.equal(sheet.cell(3, 'Prix annoncé (€)'), 9);
});

test('settings keep the history, and what waits protects the copy from being erased', async () => {
  await open(3); await tap('Vendu'); await page.click('#gestureSave'); await bar('enregistré'); google.down = true; await tap('Encaissé'); await page.click('#gestureSave'); await bar('à synchroniser');
  await page.click('[data-view=home]'); assert.match(await page.innerText('#homeSync'), /1 saisie à synchroniser/); await page.click('#openSettings'); assert.match(await page.innerText('#gestureLog'), /n° 3 · Encaissement[\s\S]*À synchroniser[\s\S]*n° 3 · Vente 12,00 €/);
  await tap('Effacer la copie'); assert.match(await page.textContent('#toast'), /saisies attendent/); assert.notEqual(await page.evaluate(() => localStorage.getItem('lucieGestes')), null);
});
