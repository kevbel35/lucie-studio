'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {queueHarness, makeJobs} = require('./helpers/queue-harness.cjs');

test('30 articles x 6 photos: exact bytes, independent IDs, instructions last, no duplicate on verification', async () => {
  const h = queueHarness(), jobs = makeJobs(30);
  h.probe.setJobs(jobs);
  await h.probe.upload();
  assert.equal(jobs.filter(j => j.link).length, 30);
  assert.equal(h.remote.size, 30 * 9);
  for (const [i, job] of jobs.entries()) {
    const files = [...h.remote.values()].filter(f => f.parents.includes(job.remote.folderId));
    assert.equal(files.length, 8);
    assert.equal(files.at(-1).name, 'instructions.json');
    for (let p = 0; p < 6; p++) assert.deepEqual(files.find(f => f.name.startsWith(job.n + '-0' + (p + 1))).bytes, Buffer.alloc(1024, i * 6 + p));
    const instructions = JSON.parse(files.at(-1).bytes.toString());
    assert.equal(instructions.request_id, job.id);
    assert.equal(instructions.publish_to_vinted, false);
  }
  const creates = h.calls.filter(c => c.method === 'POST').length;
  await h.probe.upload();
  assert.equal(h.calls.filter(c => c.method === 'POST').length, creates);
});

test('a permanent error in the middle of a batch preserves originals and lets later articles complete', async () => {
  const h = queueHarness(), jobs = makeJobs(3);
  h.probe.setJobs(jobs);
  h.intercept = async (url, opts) => opts.method === 'POST' && opts.body instanceof Uint8Array && new TextDecoder().decode(opts.body).includes('1001-02-detail.jpg') ? h.json({}, 403) : undefined;
  await h.probe.upload();
  assert.ok(jobs[0].link);
  assert.ok(jobs[1].error);
  assert.equal(jobs[1].link, null);
  assert.ok(jobs[2].link);
  assert.equal(jobs[1].data.photos.length, 6);
  h.intercept = null;
  await h.probe.upload();
  assert.ok(jobs.every(j => j.link));
  assert.equal(h.remote.size, 3 * 9, 'Nothing missing, nothing sent twice');
});

test('network interruption and 503 retry three times, then resume only missing files', async () => {
  const h = queueHarness(), jobs = makeJobs(1);
  h.probe.setJobs(jobs);
  let attempts = 0;
  h.intercept = async (url, opts) => {
    if (opts.method === 'POST' && opts.body instanceof Uint8Array && new TextDecoder().decode(opts.body).includes('1000-01-detail.jpg')) {
      attempts++;
      if (attempts === 1) throw Error('Wi-Fi lost');
      return h.json({}, 503);
    }
  };
  await h.probe.upload();
  assert.equal(attempts, 3);
  assert.equal(jobs[0].link, null);
  h.intercept = null;
  await h.probe.upload();
  assert.ok(jobs[0].link);
  assert.equal(h.remote.size, 9);
});

test('expired OAuth makes no remote writes and retains the queued article', async () => {
  const h = queueHarness(), jobs = makeJobs(1);
  h.probe.setJobs(jobs); h.probe.expire();
  await assert.rejects(h.probe.upload(), /Reconnecte Google/);
  assert.equal(h.remote.size, 0);
  assert.equal(jobs[0].data.photos.length, 6);
});

test('a remote file with different size causes a conflict without overwrite', async () => {
  const h = queueHarness(), job = makeJobs(1)[0];
  h.remote.set('photo', {id: 'photo', name: '1000-01.jpg', parents: ['folder'], appProperties: {lucie_request: job.id}, size: 2});
  await assert.rejects(h.probe.createOnce(job, 'photo', '1000-01.jpg', 'folder', new Blob(['new'])), /modifié/);
  assert.equal(h.calls.filter(c => c.method === 'POST').length, 0);
});

test('AUD-02: verification of a sent article must detect a missing remote photo', async () => {
  const h = queueHarness(), jobs = makeJobs(1);
  h.probe.setJobs(jobs); await h.probe.upload();
  h.remote.delete(jobs[0].remote.fileIds[0]);
  await h.probe.upload();
  assert.ok(jobs[0].link);
  assert.ok(h.remote.has(jobs[0].remote.fileIds[0]), 'The missing photo is sent again');
  assert.equal(h.remote.size, 9);
});

test('AUD-03: same-size altered content must not be accepted as identical', async () => {
  const h = queueHarness(), job = makeJobs(1)[0];
  h.remote.set('photo', {id: 'photo', name: '1000-01.jpg', parents: ['folder'], appProperties: {lucie_request: job.id}, size: 3, bytes: Buffer.from('bad')});
  await assert.rejects(h.probe.createOnce(job, 'photo', '1000-01.jpg', 'folder', new Blob(['new'])));
});

test('AUD-04: upload must leave save-and-next available', async () => {
  const h = queueHarness(), jobs = makeJobs(1);
  h.probe.setJobs(jobs); h.probe.setTransfer([jobs[0].id]);
  let during;
  h.intercept = (url, opts) => {if (opts.method === 'POST' && opts.body instanceof Uint8Array) {h.probe.syncSelection(); during ||= {next: h.element('queueNext').disabled, send: h.element('driveUpload').disabled};}};
  await h.probe.upload();
  assert.deepEqual(during, {next: false, send: true});
});

test('AUD-05: success requires verification after file creation', async () => {
  const h = queueHarness(), jobs = makeJobs(1);
  h.probe.setJobs(jobs);
  h.intercept = async (url, opts) => opts.method === 'POST' && opts.body instanceof Uint8Array ? h.json({id: 'wrong-file'}) : undefined;
  await h.probe.upload();
  assert.equal(jobs[0].link, null, 'A response without the expected persisted files cannot count as complete');
});

test('AUD-06: a photo or text added while enqueue awaits storage must survive', async () => {
  const h = queueHarness(), photo = makeJobs(1, 1)[0].data.photos[0], revoked = [];
  h.element('article').value = '1000';
  Object.assign(h.context, {
    photos: [photo], FIELDS: ['article', 'processingNotes'], number: () => 1000, val: () => 'new',
    snapshot: () => ({fields: {article: '1000', processingNotes: ''}, photos: [...h.context.photos]}),
    revoke(p) {revoked.push(p);}, set(id, value) {h.element(id).value = String(value);}, renderPhotos() {}, go() {}, persist: async () => {}
  });
  let release;
  h.probe.setPrepareRecord(() => new Promise(resolve => {release = resolve;}));
  const enqueue = h.probe.enqueue(true);
  const laterPhoto = {...photo, id: 2};
  h.context.photos.push(laterPhoto);
  h.element('processingNotes').value = 'Tache au dos';
  release({header: {data: {fields: {article: '1000'}, photos: []}}});
  await enqueue;
  assert.deepEqual(h.context.photos.map(p => p.id), [2], 'Only the committed photo leaves the capture');
  assert.equal(h.context.photos[0], laterPhoto);
  assert.deepEqual(revoked, [photo]);
  assert.equal(h.element('processingNotes').value, 'Tache au dos');
  assert.equal(h.element('article').value, '1001');
});

test('a new deposit is not checked file by file before sending, and at most three files travel at once', async () => {
  const h = queueHarness(), jobs = makeJobs(2);
  h.probe.setJobs(jobs);
  let active = 0, peak = 0;
  const fetch = h.context.fetch;
  h.context.fetch = async (url, opts = {}) => {
    const file = opts.body instanceof Uint8Array;
    if (file) peak = Math.max(peak, ++active);
    try {if (file) await new Promise(resolve => setTimeout(resolve, 15)); return await fetch(url, opts);} finally {if (file) active--;}
  };
  await h.probe.upload();
  assert.equal(peak, 3);
  // Per article: identifiers, folder, 8 files, final listing. Plus the destination.
  assert.equal(h.calls.length, 1 + 2 * 11);
});

test('too many requests: slow down, wait and finish without a duplicate', async () => {
  const h = queueHarness(), jobs = makeJobs(1);
  h.probe.setJobs(jobs);
  let refused = 0; const limits = [];
  h.intercept = (url, opts) => {
    if (!(opts.body instanceof Uint8Array)) return;
    limits.push(h.probe.pace.limit);
    if (refused < 4) {refused++; return h.json({error: {errors: [{reason: 'userRateLimitExceeded'}]}}, 403);}
  };
  await h.probe.upload();
  assert.ok(jobs[0].link); assert.equal(h.remote.size, 9);
  assert.ok(limits.includes(1), 'Down to one file at a time');
});

test('a full Drive or an expired session stops the batch and keeps every article', async () => {
  for (const [status, reason, message] of [[403, 'storageQuotaExceeded', /plein/], [401, '', /reconnecte/i]]) {
    const h = queueHarness(), jobs = makeJobs(3);
    h.probe.setJobs(jobs);
    h.intercept = (url, opts) => opts.body instanceof Uint8Array ? h.json({error: {errors: [{reason}]}}, status) : undefined;
    await h.probe.upload();
    assert.match(jobs[0].error, message);
    assert.ok(jobs.every(j => !j.link)); assert.equal(jobs[1].remote, undefined, 'The next article is not attempted');
    assert.match(h.element('transferStatus').textContent, /3 demande\(s\) à reprendre/);
  }
});

test('a photo damaged in Drive is reported for a sent article, without overwriting it', async () => {
  const h = queueHarness(), jobs = makeJobs(1);
  h.probe.setJobs(jobs); await h.probe.upload();
  const file = h.remote.get(jobs[0].remote.fileIds[2]);
  file.bytes = Buffer.alloc(file.bytes.length, 9);
  const posts = h.calls.filter(c => c.method === 'POST').length;
  await h.probe.upload();
  assert.match(jobs[0].error, /modifié/);
  assert.equal(h.calls.filter(c => c.method === 'POST').length, posts);
});

test('a photo in the Drive bin is sent again under a new identifier', async () => {
  const h = queueHarness(), jobs = makeJobs(1);
  h.probe.setJobs(jobs); await h.probe.upload();
  const old = jobs[0].remote.fileIds[1];
  h.remote.get(old).trashed = true;
  await h.probe.upload();
  assert.ok(jobs[0].link); assert.notEqual(jobs[0].remote.fileIds[1], old);
  assert.equal([...h.remote.values()].filter(f => !f.trashed).length, 9);
});

test('a deposit made by 0.4.7, without checksums, is verified without being sent again', async () => {
  const h = queueHarness(), jobs = makeJobs(1);
  h.probe.setJobs(jobs); await h.probe.upload();
  delete jobs[0].remote.checksums;
  const posts = h.calls.filter(c => c.method === 'POST').length;
  await h.probe.upload();
  assert.ok(jobs[0].link); assert.equal(jobs[0].error, null);
  assert.equal(h.calls.filter(c => c.method === 'POST').length, posts);
});

test('another Google account never resends an article started elsewhere', async () => {
  const h = queueHarness(), jobs = makeJobs(1);
  h.probe.setAccount('a@example.com'); h.probe.setJobs(jobs); await h.probe.upload();
  h.remote.clear(); h.probe.setAccount('b@example.com');
  await h.probe.upload();
  assert.match(jobs[0].error, /a@example\.com/); assert.ok(jobs[0].link); assert.equal(h.remote.size, 0);
});

test('AUD-12: two old requests for one article number stay two requests', () => {
  const h = queueHarness();
  const records = [{n: 218, data: 'first'}, {n: 218, data: 'second'}, {n: 219, data: 'other'}];
  h.probe.setJobs(structuredClone(records));
  assert.deepEqual(Array.from(h.probe.normalized(), j => j.id), ['legacy-218', 'legacy-218-2', 'legacy-219']);
  for (const [i, id] of ['legacy-218', 'legacy-218-2', 'legacy-219'].entries()) assert.equal(h.probe.legacyRecord(records, id), records[i]);
  const ids = rows => Array.from(h.probe.separateRows(rows), r => r.id);
  assert.deepEqual(ids([{id: 'legacy-218'}, {id: 'legacy-218'}, {id: 'x'}]), ['legacy-218', 'legacy-218-2', 'x']);
  assert.deepEqual(ids([{id: 'legacy-218'}, {id: 'legacy-218', stored: true}]), ['legacy-218-1', 'legacy-218']);
  assert.equal(h.probe.legacyRecord(records, 'legacy-218-1'), records[0]);
});

test('AUD-18: the next number skips those already in the queue', () => {
  const h = queueHarness(); h.probe.setJobs([{n: 225}, {n: 226}, {n: 230}]);
  assert.equal(h.probe.nextNumber(224), 227); assert.equal(h.probe.nextNumber(), 231);
});
