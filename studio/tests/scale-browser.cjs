'use strict';
// Real browser + IndexedDB baseline. Requires Playwright and a browser; no live Drive.
const {chromium, webkit} = require('playwright');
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
let browser;
async function main() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://localhost:' + server.address().port;
  const engine = process.env.LUCIE_BROWSER === 'webkit' ? webkit : chromium;
  browser = await engine.launch({headless: true, timeout: 20000,
    ...(engine === chromium ? {executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
      args: process.env.LUCIE_SOFTWARE_RENDERING === '1' ? ['--disable-gpu', '--in-process-gpu'] : []} : {})});
  const context = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true});
  // Every real external request is denied. OAuth/Drive exist only as in-page mocks.
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(20000);
  const report = {generatedAt: new Date().toISOString(), browser: browser.version(),
    fixture: '6 copies of icon-192.png (801 bytes each), per article; tests volume of records, not high-resolution decoding', capture: [], selection: []};
  await page.goto(origin);
  await page.evaluate(() => window.draftReady);
  await page.waitForFunction(() => document.querySelector('#queueCount').textContent.includes('0 demande'));
  await page.evaluate(async () => {window.fixture = await (await fetch('./icon-192.png')).arrayBuffer();});
  const begin = Date.now();
  for (let n = 1; n <= 100; n++) {
    const t = Date.now();
    await page.evaluate(async n => {
      set('article', 1000 + n);
      await addFiles(Array.from({length: 6}, (_, i) => new File([fixture], i + '.png', {type: 'image/png'})));
      document.querySelector('#queueNext').click();
    }, n);
    await page.waitForFunction(n => number() === 1001 + n && !document.querySelector('#queueNext').disabled, n);
    if ([10, 30, 50, 100].includes(n)) report.capture.push({articles: n, elapsedMs: Date.now() - begin, lastArticleMs: Date.now() - t});
  }
  await page.reload();
  await page.waitForFunction(() => document.querySelectorAll('.queueRow').length === 100);
  await page.evaluate(() => studioNavigate('queue'));
  // Record physical original-record accesses, writes and DOM identity during selection.
  await page.evaluate(() => {
    window.selectionReads = 0; window.selectionWrites = 0;
    window.firstRow = document.querySelector('.queueRow');
    const get = IDBObjectStore.prototype.get, put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.get = function(key) {
      if (this.name === 'jobs' && (key === 'queue' || String(key).startsWith('jobData:'))) selectionReads++;
      return get.apply(this, arguments);
    };
    IDBObjectStore.prototype.put = function(value, key) {
      if (this.name === 'jobs' && (key === 'queue' || String(key).startsWith('jobData:'))) selectionWrites++;
      return put.apply(this, arguments);
    };
  });
  for (let i = 0; i < 5; i++) for (const id of ['selectNone', 'selectAll']) {
    const ms = await page.evaluate(id => new Promise((resolve, reject) => {
      const start = performance.now(), expected = id === 'selectAll' ? 100 : 0;
      const timer = setTimeout(() => {observer.disconnect(); reject(Error('Selection timed out'));}, 15000);
      const observer = new MutationObserver(() => {
        if (document.querySelectorAll('.queueRow input:checked').length === expected) {
          clearTimeout(timer); observer.disconnect(); resolve(performance.now() - start);
        }
      });
      observer.observe(document.querySelector('#queueCount'), {childList: true});
      document.getElementById(id).click();
    }), id);
    report.selection.push({action: id, ms});
  }
  assert.deepEqual(await page.evaluate(() => ({reads: selectionReads, writes: selectionWrites, sameRow: firstRow === document.querySelector('.queueRow')})), {reads: 0, writes: 0, sameRow: true});
  assert.deepEqual(errors, []);
  fs.writeFileSync(path.join(root, '.test-scale-' + (engine === webkit ? 'webkit' : 'chromium') + '.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
  console.log('PASS 100 saved articles, 600 thumbnails, selection without reading or rewriting originals');
}
main().catch(error => {console.error(error); process.exitCode = 1;}).finally(async () => {await browser?.close(); server.close();});
