'use strict';
// The stock read from the sheet, in real Chromium with a simulated Google.
const {test, before, after, beforeEach, afterEach} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {root, serve, launch, chip} = require('./helpers/browser.cjs');
const {article, answer, dayOf} = require('./helpers/suivi-fixture.cjs');
let browser, hosted, context, page, google;
const today = dayOf(new Date());
const few = () => [article(1, 'preparer'), article(2, 'pret'), article(3, 'ligne', {'Date publication Vinted': today - 20}), article(4, 'ligne', {'Contrôle': 'À vérifier : Taille', 'Taille': ''}), article(5, 'encaisser', {'Date de vente': today - 8}), article(6, 'retour'), article(7, 'encaisse')];
before(async () => {hosted = await serve('/', path.join(root, 'studio')); browser = await launch();});
after(async () => {await browser?.close(); hosted.server.close();});
beforeEach(async () => {
  google = {rows: few(), status: 200, error: {}, calls: []};
  context = await browser.newContext({viewport: {width: 390, height: 844}, serviceWorkers: 'block', reducedMotion: 'reduce'});
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === hosted.origin) return route.continue();
    if (url.hostname !== 'sheets.googleapis.com') return route.abort();
    google.calls.push([route.request().method(), url]); await google.hold;
    return route.fulfill({status: google.status, headers: {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization'}, json: google.status === 200 ? answer(google.rows) : {error: google.error}});
  });
  page = await open();
});
afterEach(() => context.close());
async function open({linked = true, session = true} = {}) {
  const p = await context.newPage(); p.failures = []; p.on('pageerror', e => p.failures.push(String(e)));
  await p.addInitScript(([linked, session]) => {
    if (!localStorage.getItem('started')) {
      localStorage.setItem('started', '1'); localStorage.setItem('lucieDriveConfig', JSON.stringify({client: '123-test.apps.googleusercontent.com'}));
      if (linked) localStorage.setItem('lucieSheet', JSON.stringify({id: 'essai', name: 'Mon tableau'}));
      if (session) {localStorage.setItem('lucieDriveAccount', 'a@example.com'); sessionStorage.setItem('lucieDriveSession', JSON.stringify({token: 'test-only', expires: Date.now() + 36e5, account: 'a@example.com'}));}
    }
    window.google = {accounts: {oauth2: {initTokenClient: o => ({requestAccessToken: () => {window.asked = (window.asked || 0) + 1; o.callback({access_token: 'test-only', expires_in: 3600});}})}}};
  }, [linked, session]);
  await p.goto(hosted.origin + '/'); await p.evaluate(() => window.draftReady);
  if (linked && session) await p.waitForFunction(() => /Tableau lu/.test(document.getElementById('homeSyncText').textContent));
  return p;
}
const shown = p => p.evaluate(() => [...document.querySelectorAll('#stockList .numtag')].map(e => +e.lastChild.textContent));

test('home: the money of the month, then only what waits, each line opening its list', async () => {
  assert.match(await page.innerText('#homeMoney'), /100 €\s+80 € de marge après frais/);
  const lines = await page.evaluate(() => [...document.querySelectorAll('.home-row')].filter(r => !r.hidden).map(r => r.querySelector('.home-text strong').textContent + ' ' + r.querySelector('.home-count').textContent));
  assert.deepEqual(lines, ['1 vente à encaisser 1', 'Retours à suivre 1', 'Prêts à publier 1', 'Annonces à revoir 1', 'Fiches à compléter 1']);
  assert.match(await page.innerText('[data-stock=encaisser]'), /10 €, la plus ancienne a 8 jours/);
  await page.click('[data-stock=encaisser]'); assert.deepEqual(await shown(page), [5]);
  assert.equal(await page.locator('#stockChips [aria-pressed=true]').textContent(), 'À encaisser 1');
  assert.deepEqual(page.failures, []);
});

test('the sheet is only ever read, in one request', async () => {
  assert.deepEqual(google.calls.map(([method]) => method), ['GET']);
  assert.match(google.calls[0][1].pathname, /\/spreadsheets\/essai\/values:batchGet$/); assert.equal(google.calls[0][1].searchParams.getAll('ranges').length, 3);
});

test('articles: states, search, order, and the photos of this phone as one more list', async () => {
  await page.click('[data-view=queue]'); assert.deepEqual(await shown(page), [7, 6, 5, 4, 3, 2, 1]);
  await chip(page, 'En ligne'); assert.deepEqual(await shown(page), [4, 3]);
  await chip(page, 'Tous'); await page.fill('#stockSearch', 'pull 4'); assert.deepEqual(await shown(page), [4]);
  await page.fill('#stockSearch', 'rien'); assert.match(await page.textContent('#stockCount'), /Aucun article ne correspond à « rien »/); await page.fill('#stockSearch', '');
  await page.click('#queueMore'); await page.getByRole('button', {name: 'Prix le plus élevé'}).click(); assert.match(await page.textContent('#stockCount'), /7 articles · prix le plus élevé/);
  await chip(page, /^Photos/); assert.equal(await page.isVisible('#queueEmpty'), true); assert.equal(await page.isVisible('#stockList'), false);
  await page.click('#queueMore'); assert.equal(await page.isVisible('#queueMenu'), true); assert.deepEqual(page.failures, []);
});

test('a flick of the finger right after opening the list never leaves it stuck', async () => {
  google.rows = Array.from({length: 120}, (_, i) => article(i + 1, 'ligne')); await page.evaluate(() => lucieStock.refresh());
  // Scrolled in the very moment the first long batch arrives, before the browser looks at the end of the list again.
  // The batch comes late, as on a busy phone: the end of the list was already seen near the screen.
  await page.evaluate(() => {const soon = requestAnimationFrame; window.requestAnimationFrame = f => soon(() => setTimeout(() => soon(f), 200)); new MutationObserver((_, o) => {if (document.querySelectorAll('.stockRow').length >= 40) {o.disconnect(); scrollTo(0, 3000);}}).observe(document.getElementById('stockList'), {childList: true});});
  await page.click('[data-view=queue]'); await page.waitForFunction(() => document.querySelectorAll('.stockRow').length > 40, null, {timeout: 5000});
});

test('one article: facts, dates, link to its row, then back to the same place', async () => {
  google.rows = Array.from({length: 120}, (_, i) => article(i + 1, i % 2 ? 'ligne' : 'preparer')); await page.evaluate(() => lucieStock.refresh());
  await page.click('[data-view=queue]'); await page.waitForFunction(() => document.querySelectorAll('.stockRow').length >= 40); assert.equal((await shown(page)).length, 40, 'Only the first cards are built');
  await page.evaluate(() => scrollTo(0, 3000)); await page.waitForFunction(() => document.querySelectorAll('.stockRow').length > 40);
  await page.waitForTimeout(100); const at = await page.evaluate(() => scrollY);
  await page.evaluate(() => [...document.querySelectorAll('.stockRow')].find(r => /Article 96$/.test(r.querySelector('.numtag').textContent)).querySelector('.queueOpen').click());
  const text = await page.innerText('#articlePanel'); for (const part of ['pull 96', '12 €', 'En ligne', 'depuis 5 jours', '3 €', '9 €', 'Brocante']) assert.ok(text.includes(part), part);
  await page.getByRole('button', {name: 'Autres actions'}).click(); assert.match(await page.getAttribute('#sheet a', 'href'), /spreadsheets\/d\/essai\/edit#gid=\d+&range=A104$/); await page.getByRole('button', {name: 'Fermer'}).click();
  await page.getByRole('button', {name: 'Retour à la liste'}).click(); assert.equal(await page.evaluate(() => scrollY), at); assert.deepEqual(page.failures, []);
});

test('an article to prepare goes to the camera with its number; a capture under way is never renamed', async () => {
  await page.click('[data-view=queue]'); await page.getByRole('button', {name: /^Article 1,/}).click();
  await page.getByRole('button', {name: 'Photographier'}).click();
  assert.equal(await page.inputValue('#article'), '1'); assert.match(await page.textContent('#stockHint'), /Exemple · pull 1 · M/);
  await page.fill('#article', '7'); assert.match(await page.textContent('#stockHint'), /encaissé, vérifie le numéro/);
  await page.evaluate(async () => {const c = document.createElement('canvas'); c.width = c.height = 40; c.getContext('2d').fillRect(0, 0, 9, 9); await addFiles([new File([await new Promise(r => c.toBlob(r))], 'a.png', {type: 'image/png'})]);});
  await page.click('[data-view=queue]'); await page.getByRole('button', {name: /^Article 1,/}).click(); await page.getByRole('button', {name: 'Photographier'}).click();
  assert.equal(await page.inputValue('#article'), '7'); assert.match(await page.textContent('#toast'), /Termine d’abord la capture du n° 7/);
});

test('without network or session the last copy stays, and one tap reconnects then reads again', async () => {
  await page.evaluate(() => {sessionStorage.clear();}); google.rows = [article(9, 'ligne')];
  await page.reload(); await page.evaluate(() => window.draftReady);
  await page.waitForFunction(() => document.getElementById('homeSyncDo').textContent === 'Reconnecter');
  await page.click('[data-view=queue]'); assert.equal((await shown(page)).length, 7); await page.click('[data-view=home]');
  await page.click('#homeSync'); await page.waitForFunction(() => document.getElementById('homeSyncDo').textContent === 'Relire'); assert.equal(await page.evaluate(() => asked), 1);
  await page.click('[data-view=queue]'); await page.waitForFunction(() => document.querySelectorAll('.stockRow').length === 1); assert.deepEqual(await shown(page), [9]);
});

test('a refusal keeps the last copy and names what to repair', async () => {
  Object.assign(google, {status: 403, error: {status: 'PERMISSION_DENIED', details: [{reason: 'SERVICE_DISABLED'}]}}); await page.evaluate(() => lucieStock.refresh());
  assert.match(await page.textContent('#homeSync'), /Google Sheets API n’est pas activée.*Réparer/); await page.click('#homeSync');
  assert.match(await page.getAttribute('#linkHelp a >> nth=1', 'href'), /library\/sheets\.googleapis\.com\?project=123$/);
  Object.assign(google, {status: 404, error: {}}); await page.evaluate(() => lucieStock.refresh()); assert.match(await page.textContent('#linkList'), /Choisis-le à nouveau.*Choisir/);
  await page.click('[data-view=queue]'); assert.equal((await shown(page)).length, 7);
});

test('a late answer never replaces the sheet chosen meanwhile, and the copy can be erased', async () => {
  let release; google.hold = new Promise(r => {release = r;}); await page.evaluate(() => {window.reading = lucieStock.refresh(); window.confirm = () => true;});
  await page.click('#openSettings'); await page.getByRole('button', {name: 'Effacer la copie'}).click(); release(); await page.evaluate(() => reading);
  assert.deepEqual(await page.evaluate(() => [localStorage.getItem('lucieStock'), localStorage.getItem('lucieSheet')]), [null, null]);
  await page.click('#closeSettings'); assert.equal(await page.isVisible('#homeSheet'), true); assert.equal(await page.isVisible('#homeMoney'), false);
  await page.click('[data-view=queue]'); assert.equal(await page.isVisible('#queueEmpty'), true); assert.deepEqual(page.failures, []);
});

test('first use: the sheet is chosen in the window of Google', async () => {
  await context.clearCookies(); const p = await (async () => {await page.evaluate(() => localStorage.clear()); return open({linked: false});})();
  assert.equal(await p.isVisible('#homeSheet'), true); assert.equal(await p.isVisible('[data-home=today]'), true, 'The previous home until a sheet is chosen');
  await p.evaluate(() => {
    let done; const chain = new Proxy({}, {get: (_, k) => k === 'build' ? () => ({setVisible: () => done({action: 'picked', docs: [{id: 'nouveau', name: 'Mon suivi'}]})}) : v => {if (k === 'setCallback') done = v; return chain;}});
    window.google.picker = {PickerBuilder: function() {return chain;}, DocsView: function() {return chain;}, ViewId: {SPREADSHEETS: 's'}, Action: {PICKED: 'picked'}}; window.gapi = {load: (_, o) => o.callback()};
    const append = document.head.append; document.head.append = function(el) {if (el.src?.includes('apis.google.com')) el.onload(); else append.call(this, el);};
  });
  await p.click('#homeSheet'); await p.getByRole('button', {name: 'Choisir : Tableau de suivi'}).click(); await p.waitForFunction(() => /Mon suivi, lu/.test(document.getElementById('linkList').textContent));
  assert.match(google.calls.at(-1)[1].pathname, /\/nouveau\//); assert.deepEqual(p.failures, []);
});

test('500 articles: search answers in under 0.1 s, nothing overflows, cover kept after cleaning', async () => {
  google.rows = Array.from({length: 500}, (_, i) => article(i + 1, ['preparer', 'ligne', 'encaisse'][i % 3], {'Article / lot': 'pull très long pour vérifier que le nom ne pousse jamais le prix hors de la carte ' + i})); await page.evaluate(() => lucieStock.refresh());
  await page.click('[data-view=queue]');
  const time = await page.evaluate(() => {const box = document.getElementById('stockSearch'), t = performance.now(); for (const q of ['e', 'ex', 'exe', 'exemple 4', '']) {box.value = q; box.dispatchEvent(new Event('input')); document.body.offsetHeight;} return (performance.now() - t) / 5;});
  assert.ok(time < 100, time + ' ms'); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const kept = await page.evaluate(async () => {
    const db = await new Promise(ok => {const r = indexedDB.open('LucieStudioQueue', 1); r.onsuccess = () => ok(r.result);}), c = document.createElement('canvas'); c.width = c.height = 8;
    const bytes = await (await new Promise(r => c.toBlob(r, 'image/jpeg'))).arrayBuffer(); await new Promise(ok => {const tx = db.transaction('jobs', 'readwrite'); tx.objectStore('jobs').put(bytes, 'thumb:500'); tx.oncomplete = ok;}); db.close(); return bytes.byteLength;
  }); await page.reload(); await page.click('[data-view=queue]'); await page.waitForSelector('.stockRow img');
  assert.equal(await page.evaluate(async () => (await articleThumb(500)).size), kept);
});

// The hard cases of every width: a long name, a price in thousands, a number of four digits.
test('from 320 to 430 px nothing leaves its frame, and six whole articles fit on one screen', async () => {
  const name = 'veste en laine épaisse à double boutonnage et col de velours x', hard = {'Article / lot': name, 'Prix annoncé (€)': 1234.5, 'Coût d’achat (€)': 1000.25, 'Catégorie': 'Chaussure', 'Contrôle': 'À vérifier : Taille · Mesures · Matière'};
  google.rows = [...Array.from({length: 9}, (_, i) => article(1200 + i, 'ligne', {...hard, 'Date publication Vinted': today - 40 - i})), article(1230, 'encaisser', {...hard, 'Prix de vente (€)': 1234.5, 'Net reçu (€)': 1234.5, 'Date de vente': today - 100}), article(1231, 'retour', hard)];
  await page.evaluate(() => lucieStock.refresh());
  const out = () => page.evaluate(() => {
    const scrolls = e => {for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (['auto', 'scroll', 'hidden'].includes(getComputedStyle(p).overflowX) && p.clientWidth < p.scrollWidth) return true; return false;};
    return [...document.querySelectorAll('main *')].filter(e => e.offsetParent && !e.closest('.sr-only, svg')).map(e => [e, e.getBoundingClientRect()]).filter(([e, r]) => r.width > 1 && (r.right > innerWidth + .5 || r.left < -.5 || e.closest('.card') && r.right > e.closest('.card').getBoundingClientRect().right + .5) && !scrolls(e)).map(([e]) => (e.id || e.className) + ' ' + e.textContent.slice(0, 30));
  });
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({width, height: 844});
    await page.click('[data-view=home]'); assert.deepEqual(await out(), [], 'home ' + width);
    await page.click('[data-view=queue]'); await chip(page, 'Tous'); assert.deepEqual(await out(), [], 'articles ' + width);
    await page.locator('.queueOpen').first().click(); assert.deepEqual(await out(), [], 'article ' + width);
    await page.click('[data-view=home]'); await page.click('#homeMoney'); await page.waitForSelector('.sleep .rank', {state: 'attached'}); assert.deepEqual(await out(), [], 'accounts ' + width);
    await page.evaluate(() => document.querySelectorAll('#accountsPanel details:not([open]) > summary').forEach(x => x.click())); await page.waitForSelector('.sleep .rank'); assert.deepEqual(await out(), [], 'accounts opened ' + width);
    await page.click('[data-view=home]'); await page.click('#openSettings'); await page.evaluate(() => document.querySelectorAll('#settingsPanel details').forEach(x => {x.open = true;})); assert.deepEqual(await out(), [], 'settings ' + width);
  }
  google.rows = Array.from({length: 20}, (_, i) => article(i + 1, 'ligne', {'Article / lot': 'manteau long en laine noire doublé'})); await page.evaluate(() => lucieStock.refresh());
  await page.setViewportSize({width: 390, height: 844}); await page.click('[data-view=queue]');
  assert.ok(await page.evaluate(() => {const end = document.querySelector('.studio-nav').getBoundingClientRect().top; return [...document.querySelectorAll('.stockRow')].filter(r => r.getBoundingClientRect().bottom <= end).length;}) >= 6);
});

test('the last list is kept for the day only, and is always in front', async () => {
  await page.click('[data-view=queue]'); await chip(page, /^Retours à suivre/); await page.reload(); await page.evaluate(() => window.draftReady); await page.click('[data-view=queue]');
  assert.deepEqual(await shown(page), [6]); assert.equal(await page.locator('#stockChips [aria-pressed=true]').textContent(), 'Retours à suivre 1');
  await page.evaluate(() => {const f = JSON.parse(localStorage.getItem('lucieFiltre')); f.day--; localStorage.setItem('lucieFiltre', JSON.stringify(f));}); await page.reload(); await page.evaluate(() => window.draftReady); await page.click('[data-view=queue]');
  assert.equal((await shown(page)).length, 7); assert.deepEqual(page.failures, []);
});

test('the first card of the home shows its articles without any camera button', async () => {
  google.rows = [1, 2, 3].map(n => article(n, 'encaisser')); await page.evaluate(() => lucieStock.refresh());
  await page.waitForFunction(() => document.querySelectorAll('.home-thumbs .stock-shot').length === 3); await page.waitForTimeout(300);
  assert.equal(await page.locator('.home-thumbs button').count(), 0);
});

test('a corrected number takes its photo along; the queue survives a storage closed by the phone', async () => {
  // Every connection is remembered so that the test can close them, as an iPhone does in the background.
  await page.addInitScript(() => {window.opened = []; const open = indexedDB.open.bind(indexedDB); indexedDB.open = (...a) => {const r = open(...a); r.addEventListener('success', () => window.opened.push(r.result)); return r;};});
  await page.reload(); await page.evaluate(() => window.draftReady); await page.waitForFunction(() => window.opened.length >= 3);
  const save = async n => {await page.evaluate(async n => {
    studioNavigate('capture'); const c = document.createElement('canvas'); c.width = c.height = 60; c.getContext('2d').fillRect(0, 0, 60, 60); const blob = await new Promise(r => c.toBlob(r, 'image/jpeg'));
    set('article', n); await addFiles([new File([blob], 'a.jpg', {type: 'image/jpeg'})]); window.opened.forEach(d => d.close()); document.getElementById('queueAdd').click();}, n); await page.waitForFunction(() => !photos.length && !document.getElementById('queueAdd').disabled);};
  const row = n => page.locator('.stockRow', {has: page.getByRole('button', {name: new RegExp('^Article ' + n + ',')})});
  await save(1); await page.evaluate(() => {window.opened.forEach(d => d.close()); studioNavigate('queue');}); await chip(page, 'Tous'); await row(1).locator('img').waitFor(); assert.equal(await row(2).locator('img').count(), 0);
  await chip(page, /^Photos/); await page.locator('.queueOpen:visible').first().click(); await page.getByRole('button', {name: 'Corriger le n°'}).click(); await page.fill('#renumberInput', '2'); await page.getByRole('button', {name: 'Corriger', exact: true}).click();
  await page.waitForFunction(() => /corrigé/.test(document.getElementById('toast').textContent)); await chip(page, 'Tous'); await row(2).locator('img').waitFor(); assert.equal(await row(1).locator('img').count(), 0, 'The former number no longer shows this photo');
  assert.deepEqual(page.failures, []);
});
