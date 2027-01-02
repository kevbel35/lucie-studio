'use strict';
// The accounts, in real Chromium in front of a simulated Google sheet, at a fixed date.
const {test, before, after, beforeEach, afterEach} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {root, serve, launch} = require('./helpers/browser.cjs');
const {article, blank, books, dayOf, fakeSheet} = require('./helpers/suivi-fixture.cjs');
let browser, hosted, context, page, sheet, google;
const shots = process.env.LUCIE_SHOTS, on = (m, d) => dayOf(new Date(2026, m - 1, d)), clean = s => s.replace(/[\u202f\u00a0]/g, ' ');
before(async () => {hosted = await serve('/', path.join(root, 'studio')); browser = await launch();});
after(async () => {await browser?.close(); hosted.server.close();});
beforeEach(async () => {
  const paid = (n, day, price, more = {}) => article(n, 'encaisse', {'Date d’encaissement': day, 'Date de vente': day - 2, 'Date publication Vinted': day - 2 - n, 'Prix de vente (€)': price, 'Date d’achat': on(11, 3), ...more});
  sheet = fakeSheet([...[1, 2, 3, 4, 5].map(n => paid(n, on(11, 15 + n), 20 + n)), ...[6, 7, 8, 9, 10].map(n => paid(n, on(12, n), 30.5, {'Catégorie': 'Manteau', 'Marque': 'Autre exemple'})), article(11, 'encaisser', {'Date d’achat': on(12, 2)}), article(12, 'ligne', {'Date publication Vinted': on(11, 20), 'Date d’achat': on(11, 3)}), article(13, 'preparer', {'Date d’achat': on(12, 20)}), blank()]);
  sheet.tabs['Dépenses'].lines.push([on(12, 4), 'Vinted', 'Emballages', 4.5, 'Espèces', '', '', 'Enveloppes']);
  google = {asked: [], broken: ''};
  context = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: shots ? 2 : 1, colorScheme: process.env.LUCIE_DARK ? 'dark' : 'light', serviceWorkers: 'block', reducedMotion: 'reduce', timezoneId: 'Europe/Paris', acceptDownloads: true});
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), headers = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type'};
    if (url.origin === hosted.origin) return route.continue();
    if (url.hostname !== 'sheets.googleapis.com') return route.abort();
    if (request.method() === 'OPTIONS') return route.fulfill({status: 204, headers});
    assert.equal(request.method(), 'GET', 'The accounts never write');
    const ranges = url.searchParams.getAll('ranges'), b = books(sheet, google.year || 2026); google.asked.push(ranges.join(' '));
    const old = /'Bilan (\d{4})'/.exec(ranges[0]);
    if (old) return Number(old[1]) === google.kept ? route.fulfill({headers, json: {valueRanges: [{values: books(sheet, google.kept).balance}, {values: books(sheet, google.kept).declared}]}}) : route.fulfill({status: 400, headers, json: {error: {message: 'Unable to parse range'}}});
    return route.fulfill({headers, json: {valueRanges: sheet.read(ranges).map((r, i) => /republier/.test(ranges[i]) ? {values: [[14, 'jours', '', 'eBay', 14]]} : /Bilan/.test(ranges[i]) ? {values: b.balance} : /Déclarations/.test(ranges[i]) ? {values: google.broken ? [['Année', 2026]] : b.declared} : r)}});
  });
  page = await visit('2026-12-23T12:00:00+01:00');
});
async function visit(time) {
  const p = await context.newPage(); p.failures = []; p.on('pageerror', e => p.failures.push(String(e))); await p.clock.setFixedTime(new Date(time));
  await p.addInitScript(() => {
    if (!localStorage.getItem('started')) {localStorage.setItem('started', '1'); localStorage.setItem('lucieDriveConfig', JSON.stringify({client: '123-test.apps.googleusercontent.com'})); localStorage.setItem('lucieSheet', JSON.stringify({id: 'essai', name: 'Mon tableau'})); localStorage.setItem('lucieDriveAccount', 'a@example.com');}
    sessionStorage.setItem('lucieDriveSession', JSON.stringify({token: 'test-only', expires: Date.now() + 36e5, account: 'a@example.com'}));
    Object.defineProperty(navigator, 'canShare', {value: undefined, configurable: true});
  });
  await p.goto(hosted.origin + '/'); await p.evaluate(() => window.draftReady); await p.waitForFunction(() => /Tableau lu/.test(document.getElementById('homeSyncText').textContent)); return p;
}
afterEach(async () => {const failures = page.failures; await context.close(); assert.deepEqual(failures, []);});
const panel = async (part = '#accountsPanel') => clean(await page.innerText(part)), tap = name => page.locator('#accountsPanel').getByRole('button', {name, exact: true}).click();
// Every subject is folded at first: opened here so that its text can be read.
const unfold = () => page.evaluate(() => {for (const d of document.querySelectorAll('#accountsPanel details:not([open]) > summary')) d.click();});
const open = async () => {await page.click('#homeMoney'); await page.waitForSelector('.export .btn', {state: 'attached'}); await unfold();};
const shot = async (name, full = false) => {if (shots) {if (full) await page.addStyleTag({content: '.studio-nav,.action-bar{display:none!important}'}); await page.screenshot({fullPage: full, path: path.join(shots, name + (process.env.LUCIE_DARK ? '-sombre' : '') + '.png')});}};

test('the accounts load only when opened, then month, quarter and year say what the sheet says', async () => {
  assert.equal(google.asked.length, 1); assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(r => /comptes/.test(r.name))), false);
  await open(); assert.equal(google.asked.length, 3); assert.equal(await page.locator('.years').count(), 0, 'No tabs kept for 2025: no choice of year'); await shot('comptes');
  assert.match(await panel('.accounts-top'), /Encaissé en décembre\s+152,50 €\s+115,00 € en novembre\s+Marge après frais\s+133,00 €\s+100,00 € en novembre/);
  assert.match(await panel('.money'), /Encaissé\s+152,50 €\s+Coût des articles vendus\s+− 15,00 €\s+Frais\s+− 4,50 €\s+Marge après frais\s+133,00 €\s+Achats de stock\s+6,00 €\s+Trésorerie\s+142,00 €/);
  await page.getByRole('button', {name: /^Novembre : 115,00 € encaissés/}).click(); assert.match(await panel('.money'), /Encaissé\s+115,00 €/); assert.match(await panel('.segments'), /Novembre/);
  await tap('Trimestre'); assert.match(await panel('.money'), /Encaissé\s+267,50 €/); await tap('Année'); assert.match(await panel('.money'), /Marge après frais\s+233,00 €/); assert.equal(await page.locator('.declare').count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (shots) {await tap('Novembre'); await page.getByRole('button', {name: /^Décembre :/}).click(); await shot('comptes-entier', true);}
});

test('the amount to declare: copied as it is, with the sales that are missing', async () => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {origin: hosted.origin}); await open(); await tap('Trimestre');
  assert.match(await panel('.declare'), /Déclaration · 4e trimestre\s+267,50 €\s+4e trimestre, en cours\s+1 vente pas encore encaissée n’y est pas \(10,00 €\)\.\s+Au plus tard le 31 janvier 2027/);
  await tap('Copier le montant'); await page.waitForFunction(() => /Copié/.test(document.body.innerText)); assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '267,50');
});

test('the reminder is off until asked for, then leaves once declared', async () => {
  const seen = () => page.locator('[data-home=declare]').isVisible(); await page.close(); page = await visit('2027-01-05T12:00:00+01:00'); assert.equal(await seen(), false);
  await open(); assert.match(await panel('#accountsPanel .notice'), /réglé sur 2026/); await page.check('.switch input'); await page.click('#accountsPanel .view-head button'); assert.equal(await seen(), true); assert.match(await panel('[data-home=declare]'), /4e trimestre 2026, au plus tard le 31 janvier/);
  await page.click('[data-home=declare]'); assert.match(await panel('.declare'), /4e trimestre, à déclarer/); await tap('C’est déclaré'); assert.match(await panel('.declare'), /4e trimestre, déclaré/); await page.click('[data-view=home]'); assert.equal(await seen(), false);
});

test('once the sheet is on 2027, 2026 stays one tap away and the reminder opens its last quarter', async () => {
  google.year = 2027; google.kept = 2026; await page.close(); page = await visit('2027-01-05T12:00:00+01:00'); await page.click('#homeMoney'); await page.waitForSelector('.years'); await unfold();
  assert.match(await panel('.accounts-top'), /Encaissé en janvier\s+0,00 €/); assert.equal(await page.getAttribute('.years button:last-child', 'aria-pressed'), 'true'); await page.check('.switch input');
  await tap('2026'); assert.match(await panel('.accounts-top'), /Encaissé en décembre\s+152,50 €/); assert.match(await panel('.export'), /Mêmes totaux que ton tableau/); await shot('comptes-2026'); await tap('Année'); assert.match(await panel('.accounts-top'), /en 2026\s+267,50 €/);
  await page.click('#accountsPanel .view-head button'); await page.click('[data-home=declare]'); assert.match(await panel('.declare'), /4e trimestre\s+267,50 €[\s\S]*à déclarer/);
  // First opening from the reminder, before the year has ever been read.
  await page.evaluate(() => {for (const k of Object.keys(localStorage)) if (/"declared"/.test(localStorage[k])) localStorage.removeItem(k);}); await page.close(); page = await visit('2027-01-05T12:00:00+01:00');
  await page.click('[data-home=declare]'); await page.waitForFunction(() => /4e trimestre, à déclarer/.test(document.querySelector('.declare')?.textContent)); assert.equal(await page.getAttribute('.years button:first-child', 'aria-pressed'), 'true');
  // Without the two tabs, the screen says what to do instead of showing another quarter in silence.
  google.kept = 0; await page.clock.setFixedTime(new Date('2027-01-05T12:05:00+01:00')); await page.locator('#accountsPanel .home-sync').click(); await page.waitForFunction(() => !document.querySelector('.years')); await page.click('#accountsPanel .view-head button'); await page.click('[data-home=declare]'); assert.match(await panel(), /4e trimestre 2026 n’est pas lisible/);
});

test('the file holds the lines of the period, and says when its totals are those of the sheet', async () => {
  await open(); assert.match(await panel('.export'), /5 recettes\s+152,50 €\s+2 achats de stock\s+6,00 €\s+1 dépense\s+4,50 €\s+Mêmes totaux que ton tableau/);
  const [file] = await Promise.all([page.waitForEvent('download'), tap('Exporter décembre 2026')]); assert.equal(file.suggestedFilename(), 'Lucie-comptes-2026-12.csv'); const lines = fs.readFileSync(await file.path(), 'utf8').split('\r\n'); assert.equal(lines.length, 10); assert.match(lines[0], /^\ufeffDate;Type;/);
  // On the iPhone, the share sheet receives the same file.
  await page.evaluate(() => {Object.defineProperty(navigator, 'canShare', {value: () => true}); Object.defineProperty(navigator, 'share', {value: async d => {window.shared = [d.files[0].name, d.files[0].type, d.files[0].size];}});});
  await tap('Trimestre'); await tap('Exporter le 4e trimestre'); await page.waitForFunction(() => window.shared); const [name, type, size] = await page.evaluate(() => window.shared); assert.deepEqual([name, type], ['Lucie-comptes-2026-T4.csv', 'text/csv']); assert.ok(size > 500);
});

test('what earns and what sleeps, down to the article', async () => {
  await open(); assert.match(await panel('.earn'), /Manteau\s+5 ventes, en 8 jours environ\s+27,50 €\s+par vente\s+Haut\s+6 ventes, en 3 jours environ\s+17,83 €/); assert.match(await panel('.earn'), /11 articles vendus/); await tap('Marque'); assert.match(await panel('.earn'), /Autre exemple/);
  assert.match(await panel('.sleep'), /Stock à vendre\s+2 articles, 6,00 €[\s\S]*En ligne, à revoir\s+1 article, 3,00 €/); await page.locator('.sleep .rank').click(); assert.match(await panel('#articlePanel'), /pull 12/); await page.click('#articlePanel .view-head button'); assert.equal(await page.locator('#accountsPanel').isVisible(), true);
});

test('without Google or with a tab renamed: the totals stay, the rest says why', async () => {
  google.broken = 'oui'; await page.click('#homeMoney'); await page.waitForFunction(() => /Colonne introuvable dans Déclarations/.test(document.querySelector('.declare')?.textContent)); assert.match(await page.innerText('.declare summary'), /À vérifier/, 'A problem shows on the closed line'); await unfold(); assert.match(await panel('.money'), /152,50 €/); assert.equal(google.asked.length, 2, 'Asked once, not in a loop');
  google.broken = ''; await page.locator('#accountsPanel .home-sync').click(); await page.waitForSelector('.export .btn', {state: 'attached'}); await page.evaluate(() => {sessionStorage.removeItem('lucieDriveSession');}); await page.context().setOffline(true); await tap('Année'); assert.match(await panel('.export'), /Mêmes totaux/); await page.context().setOffline(false);
});

test('the month first, the rest folded, and what is opened stays open', async () => {
  await page.click('#homeMoney'); await page.waitForSelector('.export .btn', {state: 'attached'}); assert.equal(await page.locator('#accountsPanel details[open]').count(), 0);
  assert.match(clean(await page.innerText('.declare summary')), /267,50 €/); await page.click('.declare summary'); await tap('Trimestre'); assert.equal(await page.locator('#accountsPanel details[open]').count(), 1); assert.match(await panel('.declare'), /en cours/);
  await page.click('.studio-nav [data-view=home]'); await page.click('#homeMoney'); assert.equal(await page.locator('#accountsPanel details[open]').count(), 0);
});
