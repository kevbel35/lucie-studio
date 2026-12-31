'use strict';
// Reproduce data-loss risks only in an isolated browser context on localhost.
const {test, before, after} = require('node:test');
const {chromium} = require('playwright');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const mime = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json'};
const server = http.createServer((req, res) => {
  const file = path.resolve(root, '.' + new URL(req.url, 'http://localhost').pathname.replace(/\/$/, '/index.html'));
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  fs.readFile(file, (error, bytes) => {res.writeHead(error ? 404 : 200, {'Content-Type': mime[path.extname(file)] || 'text/plain'}); res.end(error ? 'Missing' : bytes);});
});
let browser, page;
before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  browser = await chromium.launch({executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', timeout: 20000,
    args: process.env.LUCIE_SOFTWARE_RENDERING === '1' ? ['--disable-gpu', '--in-process-gpu'] : []});
  page = await browser.newPage();
  const origin = 'http://localhost:' + server.address().port;
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.goto(origin);
  await page.evaluate(async () => {await window.draftReady; clearTimeout(saveTimer); await persist();});
});
after(async () => {await browser?.close(); server.close();});

test('AUD-01: an accepted capture must already be durable', async () => {
  const storedCount = await page.evaluate(async () => {
    const bytes = await (await fetch('./icon-192.png')).arrayBuffer();
    await addFiles([new File([bytes], 'capture.png', {type: 'image/png'})]);
    return (await dbGet()).photos.length;
  });
  assert.equal(storedCount, 1);
  assert.equal(await page.textContent('#photoSave'), '✓ 1 photo enregistrée');
});

test('a failed save is reported, never announced as stored, and clears once a save succeeds', async () => {
  const result = await page.evaluate(async () => {
    const bytes = await (await fetch('./icon-192.png')).arrayBuffer(), realDb = db;
    db = {transaction() {throw new DOMException('Full', 'QuotaExceededError');}};
    await addFiles([new File([bytes], 'full.png', {type: 'image/png'})]);
    const failed = {toast: $('toast').textContent, hidden: $('draftNotice').hidden, shown: photos.length};
    db = realDb;
    const saved = await persist();
    return {failed, saved, hidden: $('draftNotice').hidden, stored: (await dbGet()).photos.length};
  });
  assert.match(result.failed.toast, /non enregistrées/);
  assert.equal(result.failed.hidden, false);
  assert.deepEqual([result.failed.shown, result.saved, result.hidden, result.stored], [2, true, true, 2]);
});

test('storage closed by the phone in the background: photos and articles are still saved, without a restart', async () => {
  const result = await page.evaluate(async () => {
    const bytes = await (await fetch('./icon-192.png')).arrayBuffer(), before = photos.length; $('toast').textContent = '';
    clearTimeout(saveTimer); await draftWrite; db.close();
    await addFiles([new File([bytes], 'back.png', {type: 'image/png'})]);
    const said = $('toast').textContent; clearTimeout(saveTimer); await draftWrite; db.close();
    return {said, added: photos.length - before, stored: (await dbGet()).photos.length === photos.length, failed: $('photoSave').className, keys: await dbKeys()};
  });
  assert.doesNotMatch(result.said, /non enregistr/); assert.deepEqual([result.added, result.stored, result.failed, result.keys], [1, true, 'mini saved', ['current']]);
});

test('AUD-07: an unreadable draft must not be overwritten by an empty autosave', async () => {
  await page.evaluate(async () => {
    const bytes = await (await fetch('./icon-192.png')).arrayBuffer(), good = {bytes, type: 'image/png'};
    clearTimeout(saveTimer); await draftWrite;
    await new Promise((resolve, reject) => {
      const tx = db.transaction('draft', 'readwrite');
      tx.objectStore('draft').put({fields: {article: '225'}, photos: [
        {id: 1, name: 'lost.png', role: 'face', original: {bytes: 'corrupted'}, blob: {bytes: 'corrupted'}},
        {id: 2, name: 'intact.png', role: 'dos', original: good, blob: good},
        {id: 3, name: 'preview.png', role: 'detail', original: {bytes: 'corrupted'}, blob: good}]}, 'current');
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
  });
  await page.reload();
  await page.evaluate(() => window.draftReady);
  await page.waitForFunction(() => document.getElementById('saveStatus').textContent.includes('Brouillon enregistré'));
  const storedCount = await page.evaluate(() => new Promise((resolve, reject) => {
    const request = db.transaction('draft', 'readonly').objectStore('draft').get('current');
    request.onsuccess = () => resolve(request.result.photos.length); request.onerror = () => reject(request.error);
  }));
  assert.equal(storedCount, 3, 'Keep the unreadable record for recovery instead of replacing it with an empty draft');
  assert.equal(await page.isVisible('#homeAlert'), true, 'Said on the home screen too');
  await page.click('#homeAlert');
  assert.equal(await page.isVisible('#draftNotice'), true);
});

test('AUD-07: new captures are saved beside the kept draft, across reloads, and it can be recovered', async () => {
  await page.evaluate(async () => {
    const bytes = await (await fetch('./icon-192.png')).arrayBuffer();
    set('article', 300);
    await addFiles([new File([bytes], 'new.png', {type: 'image/png'})]);
  });
  await page.reload();
  const reloaded = await page.evaluate(async () => {await window.draftReady; return {article: val('article'), names: photos.map(p => p.name), keys: await dbKeys()};});
  assert.deepEqual(reloaded, {article: '300', names: ['new.png'], keys: ['current', 'current-2']});
  await page.click('#homeAlert');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', {name: 'Récupérer ce brouillon'}).click();
  await page.waitForFunction(() => document.getElementById('toast').textContent.includes('récupérée(s) sur 3'));
  const recovered = await page.evaluate(async () => ({article: val('article'), photos: (await dbGet()).photos.map(p => [p.name, p.original.size > 0, !!p.recovered]), keys: await dbKeys()}));
  assert.deepEqual(recovered, {article: '225', photos: [['intact.png', true, false], ['preview.png', true, true]], keys: ['current', 'current-2']});
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', {name: 'Supprimer cette copie'}).click();
  await page.waitForFunction(() => document.getElementById('draftNotice').hidden);
  await page.reload();
  const after = await page.evaluate(async () => {await window.draftReady; return {count: photos.length, keys: await dbKeys(), hidden: $('draftNotice').hidden};});
  assert.deepEqual(after, {count: 2, keys: ['current-2'], hidden: true});
});
