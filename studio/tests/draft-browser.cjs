'use strict';
// Reproduce data-loss risks only in an isolated browser context on localhost.
const {test, before, after} = require('node:test');
const {chromium} = require('playwright');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const mime = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json'};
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

test('AUD-01: an accepted capture must already be durable', {todo: 'Phase 2: current capture only schedules a save 450 ms later'}, async () => {
  const storedCount = await page.evaluate(async () => {
    const bytes = await (await fetch('./icon-192.png')).arrayBuffer();
    await addFiles([new File([bytes], 'capture.png', {type: 'image/png'})]);
    return (await dbGet()).photos.length;
  });
  assert.equal(storedCount, 1);
});

test('AUD-07: an unreadable draft must not be overwritten by an empty autosave', {todo: 'Phase 2: quarantine unreadable records and suspend autosave until recovery'}, async () => {
  await page.evaluate(async () => {
    clearTimeout(saveTimer); await draftWrite;
    await new Promise((resolve, reject) => {
      const tx = db.transaction('draft', 'readwrite');
      tx.objectStore('draft').put({fields: {article: '225'}, photos: [{original: {bytes: 'corrupted'}, blob: {bytes: 'corrupted'}}]}, 'current');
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
  assert.equal(storedCount, 1, 'Keep the unreadable record for recovery instead of replacing it with an empty draft');
});
