'use strict';
// Small photos taken with a purchase: on the phone first, then in their own Drive folder, never among the listing photos.
const {test, before, after, beforeEach, afterEach} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {root, serve, launch} = require('./helpers/browser.cjs');
const {article, balance, blank, fakeSheet} = require('./helpers/suivi-fixture.cjs');
let browser, hosted, context, page, sheet, drive, jpeg;
const shots = process.env.LUCIE_SHOTS;
before(async () => {
  hosted = await serve('/', path.join(root, 'studio')); browser = await launch();
  // As large as a photo of the phone, with noise so that its weight means something.
  const p = await browser.newPage(); jpeg = Buffer.from(await p.evaluate(() => {const c = document.createElement('canvas'); c.width = 3024; c.height = 4032; const x = c.getContext('2d'); for (let i = 0; i < 9000; i++) {x.fillStyle = `hsl(${i * 7 % 360} 40% ${40 + i % 30}%)`; x.fillRect(i * 131 % 3024, i * 977 % 4032, 180, 140);} return c.toDataURL('image/jpeg', .9).split(',')[1];}), 'base64'); await p.close();
});
after(async () => {await browser?.close(); hosted.server.close();});
async function phone() {
  context = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: shots ? 2 : 1, colorScheme: process.env.LUCIE_DARK ? 'dark' : 'light', serviceWorkers: 'block', reducedMotion: 'reduce'});
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), headers = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type', 'Access-Control-Allow-Methods': 'GET,POST,PATCH'};
    if (url.origin === hosted.origin) return route.continue();
    if (request.method() === 'OPTIONS') return route.fulfill({status: 204, headers});
    if (url.hostname === 'www.googleapis.com') return drive.answer(route, url, request, headers);
    if (url.hostname !== 'sheets.googleapis.com') return route.abort();
    if (/fields=sheets/.test(url.search)) return route.fulfill({headers, json: sheet.properties()});
    if (request.method() === 'POST') {sheet.update(request.postDataJSON().requests); return route.fulfill({headers, json: {}});}
    const ranges = url.searchParams.getAll('ranges'); return route.fulfill({headers, json: {valueRanges: sheet.read(ranges).map((r, i) => /republier/.test(ranges[i]) ? {values: [[14, 'jours', '', 'eBay', 14]]} : /Bilan/.test(ranges[i]) ? {values: balance()} : r)}});
  });
  page = await context.newPage(); page.setDefaultTimeout(6000); page.failures = []; page.on('pageerror', e => page.failures.push(String(e)));
  await page.addInitScript(() => {
    if (localStorage.getItem('started')) return;
    localStorage.setItem('started', '1'); localStorage.setItem('lucieDriveConfig', JSON.stringify({client: '123-test.apps.googleusercontent.com', parent: 'a-traiter'})); localStorage.setItem('lucieSheet', JSON.stringify({id: 'essai', name: 'Suivi de test'}));
    localStorage.setItem('lucieDriveAccount', 'a@example.com'); sessionStorage.setItem('lucieDriveSession', JSON.stringify({token: 'test-only', expires: Date.now() + 36e5, account: 'a@example.com'}));
  });
  await start();
}
function fakeDrive() {
  const files = new Map(); let made = 0;
  return {files, down: false, lost: false, uploads: 0, live: () => [...files.values()].filter(f => !f.trashed && f.appProperties?.lucie_repere),
    async answer(route, url, request, headers) {
      if (this.down) return route.abort();
      const json = (value, status = 200) => route.fulfill({status, headers, json: value}), id = /files\/([^/]+)$/.exec(url.pathname)?.[1], method = request.method();
      if (url.pathname.endsWith('/generateIds')) return json({ids: ['file-' + ++made]});
      if (url.pathname.startsWith('/upload/')) {
        const body = request.postDataBuffer(), text = body.toString('latin1'), head = JSON.parse(Buffer.from(text.split('\r\n\r\n')[1].split('\r\n--')[0], 'latin1').toString('utf8')), from = text.indexOf('\r\n\r\n', text.indexOf('image/jpeg')) + 4;
        this.uploads++; if (files.has(head.id)) return json({error: {}}, 409);
        files.set(head.id, {...head, bytes: body.subarray(from, text.lastIndexOf('\r\n--'))}); if (this.lost) {this.lost = false; return route.abort();} return json({id: head.id});
      }
      if (method === 'POST') {const f = {...request.postDataJSON(), id: 'folder-' + ++made}; files.set(f.id, f); return json({id: f.id});}
      if (method === 'PATCH') {if (!files.has(id)) return json({error: {}}, 404); Object.assign(files.get(id), request.postDataJSON()); return json({id});}
      if (id) {const f = files.get(id); if (!f) return json({error: {}}, 404); return url.searchParams.get('alt') === 'media' ? route.fulfill({headers, contentType: 'image/jpeg', body: f.bytes}) : json({id, trashed: !!f.trashed});}
      const [, key, value] = /key='(\w+)' and value='(\w+)'/.exec(url.searchParams.get('q')) || []; return json({files: [...files.values()].filter(f => !f.trashed && f.appProperties?.[key] === value).map(({bytes, ...f}) => f)});
    }};
}
beforeEach(async () => {sheet = fakeSheet([article(1, 'ligne'), article(2, 'preparer'), article(9, 'preparer'), ...Array.from({length: 6}, blank)]); drive = fakeDrive(); await phone();});
afterEach(async () => {const failures = page.failures; await context.close(); assert.deepEqual(failures, []);});
async function start() {await page.goto(hosted.origin + '/'); await page.evaluate(() => window.draftReady); await page.waitForFunction(() => /lue? |saisie/.test(document.getElementById('homeSyncText').textContent));}
const tap = name => page.getByRole('button', {name, exact: true}).click();
const bar = text => page.waitForFunction(t => {const b = document.getElementById('gestureBar'); return !b.hidden && new RegExp(t).test(b.textContent);}, text);
const shot = async name => {if (shots) {await page.waitForTimeout(300); await page.screenshot({path: path.join(shots, name + (process.env.LUCIE_DARK ? '-sombre' : '') + '.png')});}};
const camera = async name => {const wait = page.waitForEvent('filechooser'); await tap(name); await (await wait).setFiles({name: 'IMG_1.jpg', mimeType: 'image/jpeg', buffer: process.env.LUCIE_PHOTO ? require('node:fs').readFileSync(process.env.LUCIE_PHOTO) : jpeg});};
const until = async check => {for (let i = 0; i < 100; i++) {if (await check()) return; await page.waitForTimeout(50);} assert.fail('Never true: ' + check);};
const open = async n => {await page.click('.studio-nav [data-view=queue]'); await page.locator('#stockChips').getByRole('button', {name: /^Tous/}).click(); await page.getByRole('button', {name: new RegExp('^Article ' + n + ',')}).click();};
const buying = async () => {await tap('Noter'); await tap('Des achats'); await page.fill('#gesture label:has-text("Lieu") input', 'Emmaüs'); await page.click('#gestureSave');};
const type = async (name, cost) => {await page.locator('#buyPanel').getByRole('button', {name: 'Haut', exact: true}).click(); await page.fill('#buyPanel label:has-text("Nom") input', name); await page.fill('#buyPanel label:has-text("Coût") input', cost);};
const names = () => drive.live().map(f => f.name).sort();

test('a photo with each purchase: seen in the list and the record, light, in its own folder', async () => {
  await buying(); await shot('1-saisie'); await camera('Photo repère'); await type('Pull en laine', '4');
  await page.waitForFunction(() => document.querySelector('.buy-photo img')?.naturalWidth > 0); await shot('2-photo-prise'); assert.equal(await page.inputValue('#buyPanel label:has-text("Nom") input'), 'Pull en laine');
  // Tapped before the photo is ready: it still belongs to its article.
  await tap('Noter et passer au suivant'); await camera('Photo repère'); await type('Jean noir', '3'); await tap('Noter et passer au suivant'); await type('Sans photo', '2'); await shot('3-liste-achats');
  assert.equal(drive.uploads, 0, 'Nothing leaves before the purchase has its number'); await page.click('#buySave'); await bar('3 achats enregistrés'); await until(() => drive.live().length === 2);
  assert.deepEqual(names(), ['Repère 0010.jpg', 'Repère 0011.jpg']);
  const folder = drive.files.get(drive.live()[0].parents[0]); assert.equal(folder.name, 'Lucie Studio - Photos repères'); assert.equal(folder.parents, undefined); assert.ok(drive.live().every(f => f.parents[0] === folder.id && !f.appProperties.lucie_request)); assert.ok(drive.live().every(f => f.bytes.length < 200000), String(drive.live()[0].bytes.length));
  await page.keyboard.press('Escape'); await page.click('.studio-nav [data-view=queue]'); const row = n => page.locator('.stockRow', {has: page.getByRole('button', {name: new RegExp('^Article ' + n + ',')})});
  await row(10).locator('img').waitFor(); await shot('4-articles'); assert.equal(await row(12).locator('img').count(), 0); await open(10); await page.getByRole('button', {name: 'Voir la photo repère en grand'}).waitFor(); await shot('5-fiche');
  await tap('Voir la photo repère en grand'); await page.waitForFunction(() => document.querySelector('#repereView img').naturalHeight === 900); await shot('6-grand'); await tap('Fermer');
  // They never enter the queue of photos to send, nor the capture.
  assert.deepEqual(await page.evaluate(() => window.phoneNumbers().photos), []); await page.click('.studio-nav [data-view=home]'); await page.click('#openSettings'); assert.match(await page.innerText('#linkList'), /Photos repères\s+2 photos dans Drive, moins de 1 Mo/); assert.match(await page.innerText('#gestureLog'), /n° 10 · Achat 4\s€/); await shot('7-reglages');
});

test('without network the photo stays here, survives a restart, and leaves once', async () => {
  drive.down = true; await open(2); await camera('Photo repère'); await page.getByRole('button', {name: 'Voir la photo repère en grand'}).waitFor(); assert.equal(drive.uploads, 0);
  drive.down = false; drive.lost = true; await start(); await until(() => drive.uploads === 1); await page.waitForTimeout(200); await start(); await until(() => drive.uploads === 2); await page.waitForTimeout(200); assert.deepEqual(names(), ['Repère 0002.jpg'], 'A lost answer never makes a second file');
  await start(); await page.waitForTimeout(300); assert.equal(drive.uploads, 2); assert.equal([...drive.files.values()].filter(f => f.appProperties.lucie_dossier).length, 1); await open(2); await page.getByRole('button', {name: 'Voir la photo repère en grand'}).waitFor();
});

test('taken again, then removed: Drive follows', async () => {
  await open(2); await camera('Photo repère'); await until(() => drive.live().length === 1); const first = drive.live()[0].id;
  await tap('Voir la photo repère en grand'); await camera('Reprendre'); await until(() => drive.live().length === 1 && drive.live()[0].id !== first); assert.equal(drive.files.get(first).trashed, true);
  await tap('Voir la photo repère en grand'); await tap('Supprimer'); await until(() => drive.live().length === 0); await page.getByRole('button', {name: 'Photo repère', exact: true}).waitFor();
});

test('another phone finds the photos again in Drive', async () => {
  await open(2); await camera('Photo repère'); await until(() => drive.live().length === 1); await page.waitForTimeout(200); assert.deepEqual(page.failures, []); await context.close(); await phone();
  await open(2); await page.getByRole('button', {name: 'Voir la photo repère en grand'}).waitFor(); assert.equal(drive.uploads, 1); assert.equal(drive.live().length, 1);
});

test('a purchase given up or cancelled takes its photo with it', async () => {
  await buying(); await camera('Photo repère'); await type('Pull', '4'); await tap('Noter et passer au suivant'); await tap('Modifier le 10'); await tap('Retirer de la liste'); assert.equal(await page.locator('.buy-list').isVisible(), false);
  await camera('Photo repère'); await type('Veste', '5'); await tap('Noter et passer au suivant'); await page.click('#buySave'); await bar('Achat du 10 : enregistré'); await until(() => drive.live().length === 1); await page.keyboard.press('Escape');
  await page.locator('#gestureBar').getByRole('button', {name: 'Annuler'}).click(); await bar('Annulation du 10 : enregistré'); await until(() => drive.live().length === 0);
  // The number is free again: a new photo under it stays.
  await buying(); await camera('Photo repère'); await type('Bonnet', '1'); await tap('Noter et passer au suivant'); await page.click('#buySave'); await bar('Achat du 10 : enregistré'); await until(() => drive.live().length === 1); await page.waitForTimeout(200); await start(); await page.waitForTimeout(300); assert.deepEqual(names(), ['Repère 0010.jpg']);
});

test('the photos of the listing come first, and typing is never interrupted', async () => {
  await buying(); await camera('Photo repère'); await page.focus('#buyPanel label:has-text("Nom") input'); await page.keyboard.type('Pull'); await page.waitForTimeout(700); await page.keyboard.type(' bleu'); assert.equal(await page.inputValue('#buyPanel label:has-text("Nom") input'), 'Pull bleu');
  await page.setViewportSize({width: 320, height: 640}); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await page.setViewportSize({width: 390, height: 844});
  await open(2); await camera('Photo repère'); await page.getByRole('button', {name: 'Voir la photo repère en grand'}).waitFor();
  await page.evaluate(() => {window.articleThumb = async n => n === 2 ? new Blob([Uint8Array.from(atob('R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='), c => c.charCodeAt(0))], {type: 'image/gif'}) : null;});
  await tap('Retour à la liste'); await open(2); await page.locator('#articlePanel .photo-in img').waitFor(); assert.equal(await page.getByRole('button', {name: 'Voir la photo repère en grand'}).count(), 0);
});
