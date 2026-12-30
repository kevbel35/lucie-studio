'use strict';
// Sales, payments, listings and prices noted on the phone, in real Chromium in front of a simulated Google sheet.
const {test, before, after, beforeEach, afterEach} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {root, serve, launch} = require('./helpers/browser.cjs');
const {article, answer, dayOf, fakeSheet} = require('./helpers/suivi-fixture.cjs');
let browser, hosted, context, page, sheet, google, relay;
const today = dayOf(new Date());
before(async () => {hosted = await serve('/', path.join(root, 'studio')); browser = await launch();});
after(async () => {await browser?.close(); hosted.server.close();});
beforeEach(async () => {
  sheet = fakeSheet([article(1, 'preparer'), article(2, 'pret', {'Prix annoncé (€)': ''}), article(3, 'ligne'), article(4, 'encaisser', {'Date de vente': today - 9}), article(5, 'encaisser'), article(6, 'encaisser', {'N° de lot': 'L001'}), article(7, 'encaisse')]);
  relay = null; google = {posts: 0, down: false, status: 0};
  context = await browser.newContext({viewport: {width: 390, height: 844}, serviceWorkers: 'block', reducedMotion: 'reduce'});
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), headers = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type', 'Access-Control-Allow-Methods': 'GET,POST'};
    if (url.origin === hosted.origin) return route.continue();
    if (relay && url.hostname.endsWith('firebasedatabase.app')) return relay.answer(route, url, request);
    if (relay && url.hostname === 'securetoken.googleapis.com') return route.fulfill({headers, json: {id_token: 'i', refresh_token: 'r', expires_in: '3600', user_id: 'u'}});
    if (url.hostname !== 'sheets.googleapis.com' || google.down) return route.abort();
    if (request.method() === 'OPTIONS') return route.fulfill({status: 204, headers});
    if (google.status) return route.fulfill({status: google.status, headers, json: {error: {}}});
    if (/fields=sheets/.test(url.search)) return route.fulfill({headers, json: sheet.properties()});
    if (request.method() === 'POST') {
      google.posts++; const body = request.postDataJSON(); assert.match(url.pathname, /\/essai:batchUpdate$/); await google.hold; sheet.update(body.requests);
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
  await open(3); await tap('Vendu'); assert.equal(await page.inputValue('.price-field input'), '12'); assert.match(await page.innerText('.gesture-result'), /Il te reste\s+9 €/);
  await page.fill('.price-field input', '10,5'); assert.match(await page.innerText('.gesture-result'), /7,50 €/); await tap('Hier'); await page.click('#gestureSave');
  await bar('Vente du 3 : enregistré'); assert.deepEqual(['Vendu', 'Plateforme de vente', 'Date de vente', 'Prix de vente (€)'].map(k => sheet.cell(3, k)), [true, 'Vinted', today - 1, 10.5]);
  assert.match(await page.innerText('#articlePanel'), /À encaisser[\s\S]*7,50 €/); await page.locator('#gestureBar').getByRole('button', {name: 'Annuler'}).click();
  await bar('Annulation du 3 : enregistré'); assert.equal(sheet.cell(3, 'Vendu'), false); assert.equal(sheet.cell(3, 'Prix de vente (€)'), ''); assert.match(await page.innerText('#articlePanel'), /En ligne/);
});

test('a wrong price or date never leaves the panel, a loss is announced', async () => {
  await open(3); await tap('Vendu');
  for (const wrong of ['', '0', 'abc', '12,345', '-4']) {await page.fill('.price-field input', wrong); await page.click('#gestureSave'); assert.match(await page.innerText('.gesture-note'), /Écris un prix/);}
  await page.fill('.price-field input', '2'); assert.match(await page.innerText('.gesture-result'), /Sous le coût d’achat\s+-1 €/);
  await tap('Autre date'); await page.click('#gestureSave'); assert.match(await page.innerText('.gesture-note'), /Choisis une date/); assert.equal(google.posts, 0); assert.equal(await page.isVisible('#gesture'), true);
});

test('several payments at once, lots left aside, one request', async () => {
  await page.locator('#stockChips').getByRole('button', {name: /À encaisser/}).click(); await tap('Encaisser plusieurs ventes'); assert.equal(await page.locator('.cash-list label').count(), 2, 'The lot stays in the sheet');
  assert.equal(await page.isDisabled('#gestureSave'), true); for (const box of await page.locator('.cash-list input').all()) await box.check(); assert.equal(await page.innerText('#gestureSave'), 'Encaisser 2 ventes, 20 €'); await page.click('#gestureSave');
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
  assert.match(await page.innerText('.gesture-wait'), /Prix annoncé : 20 € dans le tableau, 9 € dans ta saisie/); assert.equal(google.posts, 0); await tap('Mettre ma saisie'); await bar('Prix du 3 : enregistré'); assert.equal(sheet.cell(3, 'Prix annoncé (€)'), 9);
});

test('settings keep the history, and what waits protects the copy from being erased', async () => {
  await open(3); await tap('Vendu'); await page.click('#gestureSave'); await bar('enregistré'); google.down = true; await tap('Encaissé'); await page.click('#gestureSave'); await bar('à synchroniser');
  await page.click('.studio-nav [data-view=home]'); assert.match(await page.innerText('#homeSync'), /1 saisie à synchroniser/); await page.click('#openSettings'); assert.match(await page.innerText('#gestureLog'), /n° 3 · Encaissement[\s\S]*À synchroniser[\s\S]*n° 3 · Vente 12 €/);
  await tap('Effacer la copie'); assert.match(await page.textContent('#toast'), /saisies attendent/); assert.notEqual(await page.evaluate(() => localStorage.getItem('lucieGestes')), null);
});

test('the box « En ligne » works like the sheet: unticked, then ticked again, it is published today', async () => {
  sheet.write([{range: "'Ventes'!AG11", values: [[today - 30]]}]); await page.click('.studio-nav [data-view=home]'); await page.reload(); await page.evaluate(() => window.draftReady); await page.click('[data-view=queue]'); await open(3);
  const box = page.locator('[data-online=vinted]'), first = sheet.cell(3, 'Date de mise en ligne'); assert.equal(await box.isChecked(), true); assert.equal(await page.locator('[data-online=ebay]').count(), 0, 'eBay is not used here');
  await box.click(); await bar('Retrait du 3 : enregistré'); assert.equal(sheet.cell(3, 'En ligne sur Vinted'), false); assert.equal(await box.isChecked(), false); assert.match(await page.innerText('.online-boxes'), /Recoche après avoir republié/);
  await box.click(); await bar('Republication du 3 : enregistrée?'); assert.equal(await box.isChecked(), true); assert.match(await page.innerText('.online-boxes'), /Publié le/);
  assert.deepEqual(['En ligne sur Vinted', 'Date publication Vinted', 'Date de mise en ligne'].map(k => sheet.cell(3, k)), [true, today, first]);
  // Without a price, the panel asks for it; nothing is written before.
  await tap('Retour à la liste'); const posts = google.posts; await open(2); await box.click(); assert.equal(await page.isVisible('#gesture'), true); assert.equal(google.posts, posts); assert.equal(await box.isChecked(), false);
});

test('published on the PC: one tap notes it, « Non » forgets it, and what the sheet knows is not asked', async () => {
  await page.evaluate(() => localStorage.setItem('luciePublications', JSON.stringify({1: Date.now(), 3: Date.now(), 4: Date.now(), 99: Date.now()}))); await page.reload(); await page.evaluate(() => window.draftReady); await page.click('.studio-nav [data-view=home]');
  await page.locator('#homePublished').waitFor(); assert.match(await page.innerText('#homePublished'), /Noter ces 2 annonces en ligne/);
  await page.getByRole('button', {name: 'Ne pas noter le 3'}).click(); await page.waitForFunction(() => /Noter le 1 en ligne/.test(document.getElementById('homePublished').textContent));
  await page.getByRole('button', {name: 'Noter le 1 en ligne'}).click(); await bar('du 1 : enregistré'); assert.equal(google.posts, 1); assert.deepEqual([sheet.cell(1, 'En ligne sur Vinted'), sheet.cell(1, 'Date publication Vinted')], [true, today]);
  await page.locator('#homePublished').waitFor({state: 'hidden'});
});

test('a live signal shows the offer at once, a cut falls back to readings, an accepted offer becomes a sale at its price', async () => {
  const tree = {etat: {state: 'actif', seenAt: Date.now()}, offres: {}, resultats: {}}, reads = [];
  relay = {answer: (route, url, request) => {
    const headers = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,PUT,DELETE', 'Access-Control-Allow-Headers': '*'}, [, key, id] = url.pathname.replace('.json', '').split('/').slice(1).length ? url.pathname.replace('.json', '').split('/').slice(1) : [];
    if (request.method() === 'DELETE') delete tree[key]?.[id]; if (request.method() === 'GET') reads.push(key); return route.fulfill({headers, json: tree[key] ?? null});
  }};
  await page.addInitScript(() => {
    window.streams = []; window.EventSource = class {constructor(url) {this.url = url; this.on = {}; window.streams.push(this);} addEventListener(n, f) {this.on[n] = f;} close() {this.closed = true;}};
    localStorage.setItem('lucieRelay', JSON.stringify({databaseURL: 'https://lucie-test-default-rtdb.europe-west1.firebasedatabase.app', apiKey: 'k'.repeat(39)})); localStorage.setItem('lucieRelayToken', '"r"');
  });
  const signal = (at, value) => page.evaluate(([path, data]) => window.streams.findLast(s => !s.closed).on.put({data: JSON.stringify({path, data})}), [at, value]);
  await page.reload(); await page.evaluate(() => window.draftReady); await page.click('[data-view=offers]'); await page.waitForFunction(() => /PC joignable/.test(document.getElementById('offersState').textContent) && window.streams.some(s => !s.closed));
  await signal('/', tree); await page.waitForTimeout(300); reads.length = 0;
  await signal('/etat', {state: 'arrete', seenAt: Date.now()}); await page.waitForFunction(() => /arrêtée/.test(document.getElementById('offersState').textContent)); await signal('/ordres/x', {a: 1}); await page.waitForTimeout(250); assert.deepEqual(reads, [], 'A heartbeat reads nothing');
  tree.offres['offre-0123456789abcdef'] = {number: '3', price: 9.5, shown: 12, state: 'sent', createdAt: Date.now()}; const start = Date.now(); await signal('/offres', tree.offres); await page.locator('.offer').waitFor(); assert.ok(Date.now() - start < 2000);
  // Cut: read at once, then as before.
  reads.length = 0; await page.evaluate(() => window.streams.findLast(s => !s.closed).on.error({})); await page.waitForFunction(() => window.streams.every(s => s.closed)); await page.waitForTimeout(300); assert.ok(reads.includes('offres'));
  await page.getByRole('button', {name: 'Acceptée, noter la vente : article 3'}).click(); assert.equal(await page.inputValue('.price-field input'), '9,5'); assert.match(await page.innerText('.gesture-result'), /6,50 €/); assert.equal(google.posts, 0, 'Nothing is written before the last tap');
  await page.click('#gestureSave'); await bar('Vente du 3 : enregistré'); assert.equal(sheet.cell(3, 'Prix de vente (€)'), 9.5);
  await tap('Retour à la liste'); await page.locator('.offer', {hasText: 'Vente déjà notée'}).waitFor();
  assert.doesNotMatch(JSON.stringify(tree), /profit|cost|9\.00/);
});

// ---- 1.9.0: fewer taps ----
const quick = async () => {await page.click('.studio-nav [data-view=home]'); await page.click('#homeNote'); await page.locator('dialog[open]').getByRole('button', {name: 'Une vente', exact: true}).click();};
test('a sale from the home screen: the number, the article shown, the listed price, three taps', async () => {
  await page.click('.studio-nav [data-view=home]'); await page.click('#homeNote'); assert.equal((await page.locator('dialog[open] button').first().innerText()).trim(), 'Une vente'); await page.keyboard.press('Escape');
  await quick(); assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Numéro de l’article'); await page.keyboard.type('3');
  assert.match(await page.innerText('.quick-article'), /En ligne, annoncé 12/); assert.equal(await page.getByLabel('Prix de vente en euros').inputValue(), '12'); assert.match(await page.innerText('.gesture-result'), /Il te reste\s+9\u00a0€/);
  await page.click('#gestureSave'); await bar('Vente du 3 : enregistré'); assert.equal(google.posts, 1);
  assert.deepEqual(['Vendu', 'Plateforme de vente', 'Date de vente', 'Prix de vente (€)'].map(k => sheet.cell(3, k)), [true, 'Vinted', today, 12]);
  await page.locator('#gestureBar').getByRole('button', {name: 'Annuler'}).click(); await bar('Annulation du 3 : enregistré'); assert.equal(sheet.cell(3, 'Vendu'), false);
});

test('a sale from the home screen refuses what cannot be sold, keeps a typed price and the chosen day', async () => {
  await quick(); const number = page.locator('#gesture').getByLabel('Numéro de l’article'), price = page.getByLabel('Prix de vente en euros');
  for (const [n, why] of [['', /Écris le numéro/], ['99', /pas dans ton tableau/], ['4', /déjà vendu/], ['6', /déjà vendu/], ['7', /déjà vendu/]]) {await number.fill(n); await page.click('#gestureSave'); assert.match(await page.innerText('.gesture-note'), why);}
  assert.equal(google.posts, 0); await price.fill('8,50'); await number.fill('1'); assert.equal(await price.inputValue(), '8,50');
  await tap('Changer'); await tap('Hier'); await tap('eBay'); await number.fill('2'); await page.click('#gestureSave'); await bar('Vente du 2 : enregistré');
  assert.deepEqual(['Plateforme de vente', 'Date de vente', 'Prix de vente (€)'].map(k => sheet.cell(2, k)), ['eBay', today - 1, 8.5]); assert.equal(sheet.cell(1, 'Vendu'), false);
});

test('search from the home screen: the whole stock, the keyboard ready, the filter of the day kept', async () => {
  await page.locator('#stockChips').getByRole('button', {name: /À encaisser/}).click(); const kept = await page.evaluate(() => JSON.stringify(localStorage));
  await page.click('.studio-nav [data-view=home]'); await page.click('#homeSearch'); assert.equal(await page.evaluate(() => document.activeElement.id), 'stockSearch'); await page.keyboard.type('7'); await page.getByRole('button', {name: /^Article 7,/}).waitFor();
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage)), kept);
});

test('the empty capture offers the articles to prepare, one tap from the camera', async () => {
  await page.click('.studio-nav [data-view=home]'); await page.click('#homeCapture'); assert.equal(await page.locator('.prepare-row').count(), 1); assert.equal(await page.evaluate(() => document.activeElement.id === 'article'), false);
  await page.click('#takePhoto'); assert.equal(await page.evaluate(() => document.activeElement.id), 'article', 'Another number can always be typed');
  const chooser = page.waitForEvent('filechooser'); await page.locator('.prepare-row').click(); await chooser; assert.equal(await page.inputValue('#article'), '1'); assert.equal(await page.innerText('#takePhoto'), 'Photographier le 1');
});

test('from one record to the next: the place, both ends, the next article after a gesture, undo', async () => {
  await page.locator('#stockChips').getByRole('button', {name: /Tous/}).click(); const order = await page.locator('.queueOpen').evaluateAll(b => b.map(x => Number(x.getAttribute('aria-label').match(/\d+/)[0]))), shown = async () => Number((await page.innerText('#articlePanel .numtag')).match(/\d+/)[0]);
  const at = order.indexOf(3); assert.ok(at < order.length - 1); await open(order[0]); assert.equal(await page.innerText('.article-nav span'), '1 sur ' + order.length); assert.equal(await page.getByRole('button', {name: 'Article précédent'}).isDisabled(), true);
  for (let i = 1; i <= at; i++) await page.locator('.article-nav').getByRole('button', {name: 'Article suivant'}).click();
  assert.equal(await shown(), 3); await tap('Vendu'); await page.click('#gestureSave'); await bar('Vente du 3 : enregistré');
  const next = page.locator('#articlePanel .action-bar').getByRole('button', {name: 'Article suivant'}); assert.equal(await next.count(), 1); await page.locator('#gestureBar').getByRole('button', {name: 'Annuler'}).click(); await bar('Annulation du 3'); assert.equal(await next.count(), 0);
  await tap('Vendu'); await page.click('#gestureSave'); await next.click(); assert.equal(await shown(), order[at + 1]); assert.equal(await next.count(), 0);
  while (!await page.locator('.article-nav').getByRole('button', {name: 'Article suivant'}).isDisabled()) await page.locator('.article-nav').getByRole('button', {name: 'Article suivant'}).click(); assert.equal(await shown(), order.at(-1));
});

test('the new screens fit a small phone', async () => {
  await page.setViewportSize({width: 320, height: 568}); const fits = async () => assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('button,input,h1,.article-nav,.price-field')].filter(e => e.offsetParent && !e.closest('.chips') && (e.getBoundingClientRect().right > innerWidth + .5 || e.getBoundingClientRect().left < -.5)).map(e => e.id || e.className)), []);
  await quick(); await page.keyboard.type('3'); await fits(); await tap('Changer'); await fits(); const save = await page.locator('#gestureSave').boundingBox(); assert.ok(save.y + save.height <= 568, 'The main button stays in sight'); await page.click('#gestureSave'); await page.click('[data-view=capture]'); await fits(); await page.click('[data-view=queue]'); await page.locator('.queueOpen').first().click(); await fits();
});

test('a noted sale is seen at once: its profit, its step filled, nothing blocked', async () => {
  await open(3); await tap('Vendu'); await page.click('#gestureSave'); await bar('Vente du 3 : enregistrée'); assert.match(await page.innerText('.bar-gain'), /Bénéfice 9\u00a0€/); assert.equal(await page.locator('.steps .sold.done').count(), 1);
  await page.locator('#gestureBar').getByRole('button', {name: 'Annuler'}).click(); await bar('Annulation du 3'); assert.equal(await page.locator('.bar-gain').count(), 0); assert.equal(await page.locator('.steps.flash').count(), 0);
});

test('settings: one Google line, rare tools folded, only the last notes shown', async () => {
  for (const day of ['Hier', 'Aujourd’hui', 'Hier', 'Aujourd’hui']) {await open(3); await tap('Vendu'); await tap(day); await page.click('#gestureSave'); await bar('Vente du 3 : enregistrée'); await page.locator('#gestureBar').getByRole('button', {name: 'Annuler'}).click(); await bar('Annulation du 3 : enregistrée'); await tap('Retour à la liste');}
  await page.click('.studio-nav [data-view=home]'); await page.click('#openSettings'); assert.equal(await page.getByRole('button', {name: /Google/}).count(), 1); assert.equal(await page.locator('#oauthClient').isVisible(), false); assert.equal(await page.locator('#advancedPhotos').isVisible(), false);
  assert.equal(await page.locator('#gestureLog li').count(), 3); await page.getByRole('button', {name: /^Voir les \d+ dernières/}).click(); assert.ok(await page.locator('#gestureLog li').count() > 3);
  await page.click('#settingsGoogle > summary'); assert.equal(await page.locator('#driveDisconnect').isVisible(), true); assert.equal(await page.locator('#oauthClient').isVisible(), true);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
