'use strict';
// Capture, draft, connection and transfer in real Chromium/IndexedDB with a simulated Drive.
const {test, before, after, beforeEach, afterEach} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {root, serve, launch} = require('../../tests/helpers/browser.cjs');
let browser, hosted, context, page;
before(async () => {hosted = await serve('/', path.join(root, 'studio')); browser = await launch();});
after(async () => {await browser?.close(); hosted.server.close();});
beforeEach(async () => {
  context = await browser.newContext({viewport: {width: 390, height: 844}, serviceWorkers: 'block'});
  await context.route('**/*', route => new URL(route.request().url()).origin === hosted.origin ? route.continue() : route.abort());
  page = await open();
});
afterEach(() => context.close());
async function open() {
  const p = await context.newPage();
  await p.goto(hosted.origin + '/'); await p.evaluate(() => window.draftReady);
  await p.waitForFunction(() => document.querySelector('#queueCount').textContent.includes('demande'));
  await p.evaluate(() => studioNavigate('capture'));
  return p;
}
// Distinct, decodable images: each has its own colour.
const add = (p, count) => p.evaluate(async count => {
  const files = [];
  for (let i = 0; i < count; i++) {
    const c = document.createElement('canvas'); c.width = c.height = 40 + i;
    const x = c.getContext('2d'); x.fillStyle = `hsl(${i * 40} 80% 50%)`; x.fillRect(0, 0, 80, 80);
    files.push(new File([await new Promise(r => c.toBlob(r, 'image/png'))], 'p' + i + '.png', {type: 'image/png'}));
  }
  await addFiles(files);
}, count);
const stored = p => p.evaluate(() => new Promise((ok, no) => {
  const tx = db.transaction('draft', 'readonly'), s = tx.objectStore('draft'), keys = s.getAllKeys(), now = s.get(draftKey);
  tx.oncomplete = () => ok({keys: keys.result, record: now.result}); tx.onerror = () => no(tx.error);
}));
// A Drive kept outside the page, so that it survives a reload.
async function simulateDrive(p, drive) {
  await p.exposeFunction('driveCall', async (method, href, meta, sha, size) => {
    const url = new URL(href), id = url.pathname.split('/').pop(); drive.calls++;
    if (drive.hold && size && method === 'POST') await drive.hold();
    if (drive.offline) return null;
    if (id === 'about') return [200, {user: {emailAddress: drive.email || 'kevin@example.com'}}];
    if (id === 'root') return [200, {id: 'root', name: 'Mon Drive', mimeType: 'application/vnd.google-apps.folder', capabilities: {canAddChildren: true}}];
    if (id === 'generateIds') return [200, {ids: Array.from({length: +url.searchParams.get('count')}, () => 'id-' + ++drive.next)}];
    if (method === 'POST') {
      if (drive.files[meta.id]) {drive.duplicates++; return [409, {}];}
      drive.files[meta.id] = {...meta, trashed: false, ...(size ? {size: String(size), sha256Checksum: sha} : {})};
      return [200, drive.files[meta.id]];
    }
    if (id === 'files') return [200, {files: Object.values(drive.files).filter(f => url.searchParams.get('q').startsWith("'" + f.parents[0] + "'"))}];
    return drive.files[id] ? [200, drive.files[id]] : [404, {}];
  });
  const install = () => {
    const real = window.fetch;
    window.google = {accounts: {oauth2: {initTokenClient: o => ({requestAccessToken: options => {window.asked = options; o.callback({access_token: 'test-only', expires_in: 3600});}})}}};
    window.fetch = async (url, opts = {}) => {
      if (!String(url).startsWith('https://www.googleapis.com/')) return real(url, opts);
      let meta, sha, size;
      if (opts.body instanceof Uint8Array) {
        const text = new TextDecoder('latin1').decode(opts.body), first = text.indexOf('\r\n\r\n') + 4, end = text.indexOf('\r\n--', first), start = text.indexOf('\r\n\r\n', end) + 4;
        const boundary = opts.headers['Content-Type'].split('boundary=')[1], bytes = opts.body.slice(start, opts.body.length - boundary.length - 8);
        meta = JSON.parse(new TextDecoder().decode(opts.body.slice(first, end))); size = bytes.length;
        sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
      } else if (opts.body) meta = JSON.parse(opts.body);
      const answer = await driveCall(opts.method || 'GET', String(url), meta, sha, size);
      if (!answer) throw new TypeError('Failed to fetch');
      return new Response(JSON.stringify(answer[1]), {status: answer[0]});
    };
  };
  await p.addInitScript(install); await p.evaluate(install);
  await p.evaluate(() => {document.getElementById('oauthClient').value = '123-test.apps.googleusercontent.com';});
}
const newDrive = () => ({files: {}, next: 0, calls: 0, duplicates: 0, hold: null, offline: false});
const queue = async (p, n, count) => {
  await p.evaluate(n => {set('article', n); refresh();}, n); await add(p, count);
  await p.evaluate(() => document.getElementById('queueNext').click());
  await p.waitForFunction(n => [...document.querySelectorAll('.queueLabel strong')].some(e => e.textContent === 'Article ' + n) && !document.getElementById('queueNext').disabled, n);
};
const connect = async p => {await p.evaluate(() => document.getElementById('driveConnect').click()); await p.waitForFunction(() => document.getElementById('driveState').dataset.state === 'connected');};
const send = p => p.evaluate(() => document.getElementById('driveUpload').click());
// The actions of an article are in the sheet opened by its card.
const act = async (p, n, name) => {await p.locator('.queueRow', {hasText: 'Article ' + n}).locator('.queueOpen').evaluate(b => b.click()); await p.locator('#sheet').getByRole('button', {name}).evaluate(b => b.click());};
const sentRows = '.queueRow[data-kind=sent]';
const selection = p => p.evaluate(() => {if (!document.body.classList.contains('selecting')) document.getElementById('selectMode').click();});
const settled = p => p.waitForFunction(() => !document.getElementById('driveUpload').disabled);

test('AUD-08: each photo is one record, and editing text rewrites none of them', async () => {
  await add(page, 3);
  const first = await stored(page);
  assert.equal(first.record.layout, 2); assert.equal(first.keys.filter(k => k.startsWith('photo:')).length, 3);
  const puts = await page.evaluate(async () => {
    const keys = [], put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {keys.push(key); return put.apply(this, arguments);};
    set('title', 'Jean'); await persist(); await persist();
    IDBObjectStore.prototype.put = put; return keys;
  });
  assert.deepEqual(puts, ['current'], 'One text record; an unchanged draft is not written at all');
  await page.evaluate(async () => {photos.splice(1, 1); touchPhotos(); await persist();});
  assert.equal((await stored(page)).keys.filter(k => k.startsWith('photo:')).length, 2, 'A removed photo frees its space');
  await page.reload();
  assert.deepEqual(await page.evaluate(async () => {await window.draftReady; return [photos.map(p => p.name), val('title')];}), [['p0.png', 'p2.png'], 'Jean']);
});

test('a 0.4.7 draft with photos inside the record opens and is converted without loss', async () => {
  await page.evaluate(async () => {
    const bytes = await (await fetch('./icon-192.png')).arrayBuffer(), good = {bytes, type: 'image/png'};
    clearTimeout(saveTimer); await draftWrite;
    await dbRequest('readwrite', s => s.put({fields: {article: '77'}, lastId: 1, photos: [{id: 1, name: 'old.png', role: 'face', original: good, blob: good}]}, 'current'));
  });
  await page.reload();
  await page.evaluate(() => window.draftReady);
  await page.waitForFunction(() => document.getElementById('photoSave').textContent.includes('1 photo enregistrée'));
  await page.evaluate(() => persist());
  const now = await stored(page);
  assert.equal(now.record.layout, 2); assert.equal(now.keys.length, 2);
  assert.equal(await page.evaluate(async () => (await dbGet()).photos[0].original.size), 801);
});

test('AUD-09: two windows never overwrite each other', async () => {
  await add(page, 1);
  const other = await open();
  assert.equal(await other.evaluate(() => photos.length), 1);
  await other.evaluate(async () => {set('title', 'Fenêtre 2'); await persist();});
  await add(page, 1);
  const state = await page.evaluate(async () => ({key: draftKey, keys: await dbKeys(), notice: !$('draftNotice').hidden, saved: $('photoSave').textContent}));
  assert.deepEqual([state.key, state.keys, state.notice], ['current-2', ['current', 'current-2'], true]);
  assert.match(state.saved, /2 photos enregistrées/);
  assert.equal(await other.evaluate(async () => (await dbGet()).fields.title), 'Fenêtre 2');
  assert.equal(await page.evaluate(async () => (await dbGet()).photos.length), 2);
});

test('an unchanged window shows what the other one saved when it comes back', async () => {
  await page.evaluate(() => persist());
  const other = await open();
  await add(other, 2);
  await page.evaluate(() => followOtherWindow());
  assert.equal(await page.evaluate(() => photos.length), 2);
  await add(page, 1);
  assert.equal(await page.evaluate(() => draftKey), 'current');
});

test('AUD-10: the state of the last save and low space are visible beside the photo buttons', async () => {
  await page.evaluate(() => {navigator.storage.estimate = async () => ({quota: 1e9, usage: 9.5e8});});
  await add(page, 2);
  assert.match(await page.textContent('#photoSave'), /✓ 2 photos enregistrées/); assert.equal(await page.isVisible('#photoSave'), true);
  await page.waitForFunction(() => !document.getElementById('spaceNotice').hidden);
  await page.evaluate(() => {IDBObjectStore.prototype.put = function() {throw new DOMException('Full', 'QuotaExceededError');};});
  await add(page, 1);
  assert.match(await page.textContent('#photoSave'), /NON enregistrées/); assert.equal(await page.evaluate(() => photos.length), 3);
  await page.reload();
  assert.equal(await page.evaluate(async () => {await window.draftReady; return photos.length;}), 2, 'The previous save is intact');
});

test('AUD-18: free numbering, drag to reorder and number suggestions', async () => {
  await page.click('#captureOptions > summary'); await page.check('#freeMode'); await page.waitForTimeout(200); await add(page, 3);
  assert.deepEqual(await page.evaluate(() => photos.map(p => p.role)), ['photo', 'photo', 'photo']);
  const cdp = await context.newCDPSession(page);
  await page.locator('#photos .photo').nth(2).scrollIntoViewIfNeeded();
  const centre = async selector => {const b = await selector.boundingBox(); return {x: b.x + b.width / 2, y: b.y + b.height / 2};};
  const from = await centre(page.locator('#photos .photo').nth(2)), to = await centre(page.locator('#photos .photo').nth(0));
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [from]});
  await page.waitForSelector('#photos .photo.dragging');
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: from.x + (to.x - from.x) * i / 8, y: from.y + (to.y - from.y) * i / 8}]});
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
  await page.waitForFunction(() => photos[0].name === 'p2.png');
  assert.deepEqual(await page.evaluate(() => photos.map(p => p.name)), ['p2.png', 'p0.png', 'p1.png']);
  await page.evaluate(() => {set('article', 500); refresh(); document.getElementById('queueNext').click();});
  await page.waitForFunction(() => number() === 501 && !document.getElementById('queueNext').disabled);
  await page.evaluate(() => {set('article', 500); refresh();});
  assert.match(await page.textContent('#numberHint'), /500 est déjà dans la file.*Utiliser le n° 501/);
  await add(page, 1);
  page.once('dialog', d => d.dismiss());
  await page.evaluate(() => document.getElementById('queueNext').click());
  await page.waitForFunction(() => !document.getElementById('queueNext').disabled);
  assert.equal(await page.locator('.queueRow').count(), 1); assert.equal(await page.evaluate(() => photos.length), 1);
  await page.locator('#numberHint button').click();
  assert.equal(await page.evaluate(() => number()), 501);
  await page.reload();
  assert.equal(await page.evaluate(async () => {await window.draftReady; return document.getElementById('freeMode').checked;}), true);
});

test('AUD-04: an article can be photographed and saved while another is being sent', async () => {
  const drive = newDrive(); await simulateDrive(page, drive);
  await queue(page, 600, 4); await connect(page);
  let release; const gate = new Promise(resolve => {release = resolve;}); drive.hold = () => gate;
  await send(page);
  await page.waitForFunction(() => document.getElementById('transferStatus').textContent.includes('n° 600'));
  await queue(page, 601, 2);
  assert.equal(await page.evaluate(() => document.getElementById('driveUpload').disabled), true, 'Still sending');
  release(); await settled(page);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.queueRow')].map(r => r.dataset.kind)), ['todo', 'sent']);
  assert.match(await page.textContent('#transferStatus'), /terminé et vérifié.*\n4 photo/);
  await send(page); await settled(page);
  assert.equal(await page.locator(sentRows).count(), 2); assert.equal(drive.duplicates, 0);
  assert.equal(Object.keys(drive.files).length, 1 + 6 + 1 + 4);
});

test('closing the page in the middle of an upload: it resumes by itself, nothing missing or duplicated', async () => {
  const drive = newDrive(); await simulateDrive(page, drive);
  await queue(page, 700, 5); await connect(page);
  let sent = 0; drive.hold = () => ++sent > 2 ? new Promise(() => {}) : null;
  await send(page);
  await page.waitForFunction(() => document.getElementById('transferCount').textContent.includes('2 photos sur 5'));
  drive.hold = null;
  await page.reload();
  await page.waitForFunction(() => document.querySelectorAll('.queueRow[data-kind=sent]').length === 1);
  assert.equal(Object.keys(drive.files).length, 8); assert.equal(drive.duplicates, 0);
  assert.equal(new Set(Object.values(drive.files).map(f => f.name)).size, 8);
  assert.equal(await page.evaluate(() => localStorage.getItem('lucieTransfer')), null);
});

test('a second window cannot send at the same time', async () => {
  const drive = newDrive(); await simulateDrive(page, drive);
  await queue(page, 800, 1); await connect(page);
  let release; const gate = new Promise(resolve => {release = resolve;}); drive.hold = () => gate;
  await send(page); await page.waitForFunction(() => document.getElementById('transferStatus').textContent.includes('n° 800'));
  const other = await open(); await simulateDrive(other, newDrive()); await connect(other); await send(other);
  await other.waitForFunction(() => document.getElementById('toast').textContent.includes('autre fenêtre'));
  release(); await settled(page); assert.equal(await page.locator(sentRows).count(), 1);
});

test('AUD-13: connection states, account, change of account and folder picker', async () => {
  const drive = newDrive(); await simulateDrive(page, drive);
  const text = () => page.textContent('#driveState');
  assert.equal(await text(), 'Déconnecté');
  await connect(page); assert.match(await text(), /^Connecté · kevin@example\.com/);
  assert.equal(await page.evaluate(() => (studioNavigate('home'), document.getElementById('homeGoogle').dataset.on)), 'true');
  await page.evaluate(() => {const now = Date.now(); Date.now = () => now + 3600000; document.dispatchEvent(new Event('visibilitychange'));});
  assert.match(await text(), /^Reconnexion nécessaire · kevin@example\.com/);
  await page.reload(); await page.evaluate(() => window.draftReady);
  drive.email = 'autre@example.com';
  await page.evaluate(() => {document.getElementById('driveSwitch').click();});
  await page.waitForFunction(() => document.getElementById('driveState').textContent.includes('autre@example.com'));
  assert.deepEqual(await page.evaluate(() => asked), {prompt: 'select_account'});
  await page.evaluate(() => {
    const calls = window.pickerCalls = {};
    class Builder {constructor() {return new Proxy(this, {get: (t, k) => k === 'build' ? () => ({setVisible: () => calls.setCallback({action: 'picked', docs: [{id: 'chosen', name: 'Photos Lucie'}]})}) : value => {calls[k] = value; return this.proxy || new Proxy(this, {get: (_, key) => new Builder()[key]});}});}}
    class View {setIncludeFolders() {return this;} setSelectFolderEnabled() {return this;} setMimeTypes() {return this;}}
    window.google.picker = {PickerBuilder: Builder, DocsView: View, ViewId: {FOLDERS: 'folders'}, Action: {PICKED: 'picked'}};
    window.gapi = {load: (_, o) => o.callback()};
    const append = document.head.append; document.head.append = function(el) {if (el.src?.includes('apis.google.com')) el.onload(); else append.call(this, el);};
    document.getElementById('drivePick').click();
  });
  await page.waitForFunction(() => document.getElementById('driveFolder').textContent.includes('Photos Lucie'));
  assert.deepEqual(await page.evaluate(() => [document.getElementById('driveParent').value, pickerCalls.setAppId]), ['chosen', '123']);
  await page.evaluate(() => document.getElementById('driveDisconnect').click());
  assert.equal(await text(), 'Déconnecté');
});

const numbers = p => p.evaluate(() => [...document.querySelectorAll('.queueRow')].reverse().filter(r => !r.hidden).map(r => r.querySelector('strong').textContent.replace('Article ', '')));
const click = (p, selector) => p.evaluate(s => document.querySelector(s).click(), selector);

test('v0.6: a photo removed by mistake comes back in place, and survives a reload even when its removal was saved', async () => {
  await add(page, 4);
  const before = await page.evaluate(async () => Promise.all(photos.map(async p => [p.id, await p.original.text()])));
  await page.locator('#photos .image img').nth(1).click(); await page.click('#viewerRemove');
  assert.equal(await page.locator('#photos .photo').count(), 3);
  // The removal reaches IndexedDB: the record of the photo is really gone.
  await page.evaluate(() => persist());
  assert.equal((await stored(page)).keys.filter(k => k.startsWith('photo:')).length, 3);
  await page.click('#undoButton');
  assert.equal(await page.locator('#undoBar').isVisible(), false);
  await page.evaluate(() => persist());
  await page.reload(); await page.evaluate(() => window.draftReady);
  assert.deepEqual(await page.evaluate(async () => Promise.all(photos.map(async p => [p.id, await p.original.text()]))), before);
});

test('v0.6: a removed photo can never be put back into the next article', async () => {
  await page.evaluate(() => {set('article', 50); refresh();}); await add(page, 2);
  await page.evaluate(() => removePhoto(photos[0]));
  await click(page, '#queueNext');
  await page.waitForFunction(() => document.querySelectorAll('.queueRow').length === 1 && !document.getElementById('queueNext').disabled);
  assert.equal(await page.evaluate(() => {undoRemove(); return photos.length;}), 0);
  assert.equal(await page.evaluate(() => document.getElementById('undoBar').hidden), true);
});

test('v0.6: full-screen photo, next, zoom, swipe and removal', async () => {
  await add(page, 3);
  await page.locator('#photos .image img').first().click();
  assert.equal(await page.textContent('#viewerTitle'), 'Photo 1 sur 3');
  assert.equal(await page.isHidden('#viewerPrev'), true);
  await page.click('#viewerNext'); assert.equal(await page.textContent('#viewerTitle'), 'Photo 2 sur 3');
  const width = () => page.evaluate(() => document.getElementById('viewerImage').getBoundingClientRect().width);
  // The previous picture stays on screen until the new one is decoded.
  await page.waitForFunction(() => {const i = document.getElementById('viewerImage'); return i.complete && i.naturalWidth === 41 && i.getBoundingClientRect().width === 41;});
  const fitted = await width();
  await page.click('#viewerImage'); assert.ok(await width() > 2 * fitted);
  await page.click('#viewerZoom'); assert.equal(await width(), fitted);
  await page.evaluate(() => {
    const box = document.getElementById('viewerBox'), at = x => new Touch({identifier: 1, target: box, clientX: x, clientY: 300});
    box.dispatchEvent(new TouchEvent('touchstart', {touches: [at(300)]})); box.dispatchEvent(new TouchEvent('touchend', {touches: [], changedTouches: [at(100)]}));
  });
  assert.equal(await page.textContent('#viewerTitle'), 'Photo 3 sur 3'); assert.equal(await page.isHidden('#viewerNext'), true);
  await page.click('#viewerRemove');
  assert.equal(await page.locator('#viewer').isVisible(), false); assert.equal(await page.locator('#photos .photo').count(), 2);
  await page.click('#undoButton'); assert.equal(await page.locator('#photos .photo').count(), 3);
});

test('v0.6: a wrong number is corrected without touching the photos, and reaches Drive corrected', async () => {
  const drive = newDrive(); await simulateDrive(page, drive);
  await queue(page, 2255, 2); await queue(page, 226, 1);
  await page.evaluate(() => {set('article', 2256); localStorage.setItem('lucieLastNumber', '2255'); studioNavigate('queue'); window.confirm = () => {window.asks = (window.asks || 0) + 1; return false;};});
  const records = () => page.evaluate(() => new Promise(ok => {const r = indexedDB.open('LucieStudioQueue'); r.onsuccess = () => {
    const s = r.result.transaction('jobs').objectStore('jobs'), k = s.getAllKeys(), v = s.getAll();
    v.onsuccess = () => ok(k.result.map((key, i) => key.startsWith('jobData:') ? [key, v.result[i].photos.map(p => [...new Uint8Array(p.original.bytes)].join())] : 0).filter(Boolean));};}));
  const bytes = await records(), first = () => page.locator('.queueRow').last();
  const correct = async n => {await act(page, 2255, 'Corriger le n°'); await page.fill('#renumberInput', String(n)); await page.getByRole('button', {name: 'Corriger', exact: true}).click();};
  await correct(226); await page.waitForFunction(() => window.asks === 1 && !document.getElementById('queueNext').disabled); assert.deepEqual(await numbers(page), ['2255', '226']);
  await act(page, 2255, 'Corriger le n°'); await page.click('#renumberCancel'); assert.deepEqual(await numbers(page), ['2255', '226']);
  // Reopened before the browser announces the previous closing: that late event must not answer for the new sheet.
  await act(page, 2255, 'Corriger le n°'); await page.evaluate(() => {document.getElementById('renumberCancel').click(); [...document.querySelectorAll('.queueRow')].at(-1).querySelector('.queueOpen').click(); [...document.querySelectorAll('#sheet button')].find(b => /Corriger le n°/.test(b.textContent)).click();});
  await page.fill('#renumberInput', '225'); await page.getByRole('button', {name: 'Corriger', exact: true}).click(); await page.waitForFunction(() => [...document.querySelectorAll('.queueRow strong')].at(-1).textContent === 'Article 225' && !document.getElementById('queueNext').disabled);
  assert.deepEqual(await records(), bytes);
  assert.equal(await page.evaluate(() => val('article')), '227');
  await page.reload(); await page.waitForFunction(() => document.querySelectorAll('.queueRow').length === 2);
  assert.deepEqual(await numbers(page), ['225', '226']);
  await page.evaluate(() => {studioNavigate('queue'); window.confirm = () => true; document.getElementById('oauthClient').value = '123-test.apps.googleusercontent.com';});
  await connect(page); await send(page); await settled(page);
  const names = Object.values(drive.files).map(f => f.name);
  assert.ok(names.some(n => n.startsWith('Lucie - originaux - Article 0225 - '))); assert.ok(names.includes('225-01-face.png')); assert.ok(!names.some(n => n.includes('2255')));
  await first().locator('.queueOpen').click(); assert.equal(await page.locator('#sheet').getByRole('button', {name: 'Corriger le n°'}).count(), 0, 'Locked once in Drive'); await page.keyboard.press('Escape');
  await act(page, 225, 'Ouvrir'); await page.waitForFunction(() => photos.length === 2);
  assert.equal(await page.evaluate(() => val('article')), '225');
});

test('v0.6: filter, search and counters; an article hidden by the filter is neither sent nor deleted', async () => {
  const drive = newDrive(); await simulateDrive(page, drive);
  for (const n of [301, 302, 413]) await queue(page, n, 1);
  await connect(page); await page.evaluate(() => studioNavigate('queue'));
  const counts = () => page.evaluate(() => [...document.querySelectorAll('.queue-tiles strong')].map(e => +e.textContent));
  assert.deepEqual(await counts(), [3, 3, 0, 0]); assert.equal(await page.textContent('#queueBadge'), '3');
  assert.equal(await page.evaluate(() => {studioNavigate('home'); const n = document.getElementById('homeToday').textContent; studioNavigate('queue'); return n;}), '3');
  await page.click('#searchToggle'); await page.fill('#queueSearch', '0301'); assert.deepEqual(await numbers(page), ['301']);
  assert.match(await page.textContent('#driveUpload'), /\(1\)/);
  await send(page); await settled(page);
  await page.fill('#queueSearch', ''); assert.deepEqual(await counts(), [3, 2, 0, 1]); assert.equal(await page.textContent('#queueBadge'), '2');
  await page.click('[data-filter=todo]'); assert.deepEqual(await numbers(page), ['302', '413']);
  await page.click('[data-filter=sent]'); assert.deepEqual(await numbers(page), ['301']);
  await page.click('[data-filter=all]'); await selection(page); await page.waitForFunction(() => document.getElementById('queueCount').textContent.includes(' 0 sélect'));
  await page.click('#selectAll'); await page.waitForFunction(() => document.getElementById('queueCount').textContent.includes(' 3 sélect'));
  await page.click('[data-filter=sent]'); await page.click('#selectNone'); await page.waitForFunction(() => document.getElementById('queueCount').textContent.includes(' 0 sélect'));
  await page.click('[data-filter=all]'); assert.match(await page.textContent('#queueCount'), /2 sélectionnée/);
  await page.fill('#queueSearch', '413'); await page.evaluate(() => {window.confirm = () => true;});
  await page.click('#removeSelected'); await page.waitForFunction(() => document.querySelectorAll('.queueRow').length === 2);
  assert.equal(await page.isVisible('#queueNoMatch'), true);
  await page.fill('#queueSearch', ''); assert.deepEqual(await numbers(page), ['301', '302']);
  assert.equal(await page.evaluate(() => {studioNavigate('home'); return document.getElementById('homeToday').textContent;}), '3', 'Cleaning the queue keeps the count of the day');
});

test('v0.7: a defect chosen in one tap reaches Lucie through the existing notes, beside the typed text', async () => {
  const drive = newDrive(); await simulateDrive(page, drive);
  assert.equal(await page.isVisible('#captureQuick'), false, 'Empty screen stays bare');
  await page.evaluate(() => {set('article', 61); refresh();}); await add(page, 1);
  await page.click('#defects-box > summary');
  const tap = name => page.locator('#defectChips').getByRole('button', {name}).evaluate(b => b.click());
  await page.evaluate(() => {set('processingNotes', 'Col à vérifier'); touchText();});
  await tap('Tache'); await tap('Trou'); await tap('Bouloché'); await tap('Trou');
  assert.equal(await page.evaluate(() => val('processingNotes')), 'Col à vérifier\nDéfauts à signaler : tache, bouloché.');
  await page.evaluate(() => persist()); await page.reload(); await page.evaluate(() => window.draftReady);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#defectChips [aria-pressed=true]')].map(b => b.textContent)), ['Tache', 'Bouloché']);
  await click(page, '#queueNext'); await page.waitForFunction(() => document.querySelectorAll('.queueRow').length === 1 && !document.getElementById('queueNext').disabled);
  assert.equal(await page.evaluate(() => val('processingNotes')), ''); assert.equal(await page.locator('#defectChips [aria-pressed=true]').count(), 0);
  const notes = await page.evaluate(() => new Promise(ok => {const r = indexedDB.open('LucieStudioQueue'); r.onsuccess = () => {const s = r.result.transaction('jobs').objectStore('jobs').getAll(); s.onsuccess = () => ok(s.result.find(x => x.id && x.n && x.data).data.fields.processingNotes);};}));
  assert.equal(notes, 'Col à vérifier\nDéfauts à signaler : tache, bouloché.');
});

test('v0.7: a defect alone never replaces the explanation required to replace some photos', async () => {
  await page.evaluate(() => {set('article', 62); set('processingMode', 'replace_partial'); document.getElementById('processingMode').dispatchEvent(new Event('change'));});
  await add(page, 1); assert.equal(await page.evaluate(() => document.getElementById('captureOptions').open), true);
  assert.match(await page.textContent('#captureOptions > summary'), /Remplacer certaines photos/);
  await page.click('#defects-box > summary');
  await page.locator('#defectChips').getByRole('button', {name: 'Tache'}).evaluate(b => b.click());
  await click(page, '#queueNext'); await page.waitForFunction(() => document.getElementById('toast').textContent.includes('Précise les photos'));
  assert.equal(await page.locator('.queueRow').count(), 0); assert.equal(await page.evaluate(() => photos.length), 1);
});

test('v0.7: the photo reminder follows the type of article, survives a reload and never blocks', async () => {
  await page.evaluate(() => {set('article', 63); refresh();}); await add(page, 2);
  const type = label => page.locator('#articleType').getByRole('button', {name: label, exact: true}).click();
  const list = () => page.evaluate(() => document.getElementById('checklist').hidden ? [] : [...document.querySelectorAll('#checklist button')].map(b => b.textContent));
  assert.deepEqual(await list(), []);
  await type('Vêtement'); assert.deepEqual(await list(), ['✓ Face', '✓ Dos', 'Étiquette', 'Composition', 'Mesures']);
  await type('Chaussures'); assert.deepEqual(await list(), ['Profil', '✓ Face', '✓ Dos', 'Semelles', 'Étiquette']);
  await page.locator('#checklist').getByRole('button', {name: 'Semelles'}).click();
  await page.click('#defects-box > summary');
  await page.locator('#defectChips').getByRole('button', {name: 'Trou'}).evaluate(b => b.click());
  await type('Jouet'); assert.deepEqual(await list(), ['✓ Face', '✓ Dos', 'Toutes les pièces', 'Marque ou référence', 'Boîte ou notice', 'Défaut']);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#defectChips button')].map(b => b.textContent)), ['Pièce manquante', 'Cassé', 'Rayure', 'Tache', 'Trou'], 'Toy defects, plus the one already chosen');
  await type('Chaussures');
  assert.match(await page.textContent('#checklistStatus'), /Encore 3 photos conseillées/);
  await page.evaluate(() => persist()); await page.reload(); await page.evaluate(() => window.draftReady);
  assert.deepEqual(await list(), ['Profil', '✓ Face', '✓ Dos', '✓ Semelles', 'Étiquette', 'Défaut']);
  await click(page, '#queueNext'); await page.waitForFunction(() => document.querySelectorAll('.queueRow').length === 1 && !document.getElementById('queueNext').disabled);
  await add(page, 1); assert.deepEqual(await list(), ['Profil', '✓ Face', 'Dos', 'Semelles', 'Étiquette'], 'Same type, fresh list');
  await type('Chaussures'); assert.deepEqual(await list(), []);
});

test('v1.0: capture chain, home counts and the way back to photos not yet sent', async () => {
  await page.evaluate(() => studioNavigate('home'));
  assert.equal(await page.locator('#homePanel').isVisible(), true);
  await queue(page, 800, 3); await queue(page, 801, 2);
  assert.deepEqual(await page.evaluate(() => [number(), photos.length]), [802, 0], 'The next number is ready, without photos');
  await page.evaluate(() => studioNavigate('home'));
  const text = await page.locator('#homePanel').innerText();
  assert.match(text, /2\s+articles photographiés/); assert.match(text, /À envoyer\s+5 photos[^\n]*\s+2/); assert.match(text, /Photographier le 802/);
});

test('v1.0: pause keeps what is sent, resume finishes it without a duplicate, even after a reload', async () => {
  const drive = newDrive(); await simulateDrive(page, drive);
  await queue(page, 810, 6); await queue(page, 811, 2); await connect(page);
  let open; const gate = new Promise(resolve => {open = resolve;}); let started; const leaving = new Promise(resolve => {started = resolve;}); drive.hold = () => {started(); return gate;};
  await send(page); await leaving;
  await page.evaluate(() => document.getElementById('transferPause').click()); drive.hold = null; open();
  await page.waitForFunction(() => document.getElementById('transferTitle').textContent === 'Envoi en pause');
  const partial = Object.keys(drive.files).length; assert.ok(partial > 1 && partial < 14, String(partial));
  assert.ok(!Object.values(drive.files).some(f => f.name === 'instructions.json'), 'A paused article is never declared ready');
  await page.reload(); await page.waitForFunction(() => document.getElementById('transferTitle').textContent === 'Envoi en pause');
  await new Promise(r => setTimeout(r, 300)); assert.equal(Object.keys(drive.files).length, partial, 'Nothing leaves while paused');
  await page.evaluate(() => document.getElementById('transferPause').click());
  await page.waitForFunction(rows => document.querySelectorAll(rows).length === 2, sentRows);
  assert.equal(drive.duplicates, 0); assert.equal(Object.values(drive.files).filter(f => f.name === 'instructions.json').length, 2);
});

test('v1.0: an article in error never stops the next ones, and the summary names it', async () => {
  const drive = newDrive(); await simulateDrive(page, drive);
  await queue(page, 820, 1); await queue(page, 821, 1); await connect(page);
  await page.evaluate(() => {const real = window.fetch; window.fetch = (url, o = {}) => o.body && !(o.body instanceof Uint8Array) && String(o.body).includes('820') ? Promise.resolve(new Response('{}', {status: 400})) : real(url, o);});
  await send(page); await settled(page);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.queueRow')].map(r => r.querySelector('strong').textContent + ' ' + r.dataset.kind).sort()), ['Article 820 retry', 'Article 821 sent']);
  assert.match(await page.locator('#transferCard').innerText(), /820/);
});

test('v1.0: a sent article shows ready, online or sold as told by the PC; adding a card leaves the others in place', async () => {
  const drive = newDrive(); await simulateDrive(page, drive);
  await queue(page, 830, 1); await queue(page, 831, 1); await connect(page); await send(page); await settled(page);
  await page.evaluate(() => {window.kept = [...document.querySelectorAll('.queueRow')]; localStorage.setItem('lucieSuivi', JSON.stringify({830: {state: 'vendu', at: Date.now()}, 831: {state: 'pret', at: Date.now()}})); dispatchEvent(new CustomEvent('lucie-suivi', {detail: JSON.parse(localStorage.getItem('lucieSuivi'))}));});
  const states = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.queueRow')].map(r => [r.querySelector('strong').textContent, r.querySelector('.state').textContent])));
  assert.deepEqual(await states(), {'Article 830': 'Vendu', 'Article 831': 'Prêt à publier'});
  await page.reload(); await page.waitForFunction(rows => document.querySelectorAll(rows).length === 2, sentRows); assert.equal((await states())['Article 830'], 'Vendu');
  await page.evaluate(() => {window.kept = [...document.querySelectorAll('.queueRow')];}); await queue(page, 832, 1);
  assert.deepEqual(await page.evaluate(() => [document.querySelectorAll('.queueRow').length, kept.every(r => r.isConnected)]), [3, true]);
});

test('v1.0: no horizontal overflow and touch targets of 44 px on every screen, light and dark', async () => {
  await add(page, 4); await queue(page, 840, 1);
  for (const theme of ['light', 'dark']) for (const width of [320, 390]) {
    await page.setViewportSize({width, height: 844}); await page.evaluate(t => LucieUI.setTheme(t), theme);
    // Fonts differ between systems: the layout must also hold with a wide one.
    if (theme === 'dark') await page.addStyleTag({content: 'body{font-family:"DejaVu Sans",Verdana,sans-serif!important;letter-spacing:.3px}'});
    for (const view of ['home', 'capture', 'queue', 'offers', 'settings']) {
      await page.evaluate(v => studioNavigate(v), view);
      const found = await page.evaluate(() => ({wide: document.documentElement.scrollWidth > innerWidth,
        small: [...document.querySelectorAll('button,select,summary')].filter(e => e.getClientRects().length && !e.closest('dialog')).map(e => [e.id || e.className || e.textContent, e.getBoundingClientRect()]).filter(([, r]) => r.height < 43.5).map(([n, r]) => n + ' ' + r.height),
        text: [...document.querySelectorAll('body *')].filter(e => e.getClientRects().length && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12).map(e => e.id || e.className || e.textContent)}));
      assert.deepEqual(found, {wide: false, small: [], text: []}, `${view} ${width} ${theme}`);
    }
  }
});
