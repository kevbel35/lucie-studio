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
    for (let p = 0; p < 6; p++) assert.deepEqual(files[p].bytes, Buffer.alloc(1024, i * 6 + p));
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
  const completedFiles = h.remote.size;
  h.intercept = null;
  await h.probe.upload();
  assert.ok(jobs.every(j => j.link));
  assert.equal(h.remote.size - completedFiles, 7);
});

test('network interruption and 503 retry three times, then resume only missing files', async () => {
  const h = queueHarness(), jobs = makeJobs(1);
  h.probe.setJobs(jobs);
  let attempts = 0;
  h.intercept = async (url, opts) => {
    if (opts.method === 'POST' && opts.body instanceof Uint8Array) {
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

// These run and intentionally expose existing defects. TODO is not a pass and
// must be removed when the corresponding production fix lands in a later phase.
test('AUD-02: verification of a sent article must detect a missing remote photo', {todo: 'Phase 4: uploaded folder is currently checked without checking its files'}, async () => {
  const h = queueHarness(), jobs = makeJobs(1);
  h.probe.setJobs(jobs); await h.probe.upload();
  h.remote.delete(jobs[0].remote.fileIds[0]);
  await h.probe.upload();
  assert.ok(!jobs[0].link || h.remote.has(jobs[0].remote.fileIds[0]), 'Must repair or mark incomplete');
});

test('AUD-03: same-size altered content must not be accepted as identical', {todo: 'Phase 4: compare a content checksum'}, async () => {
  const h = queueHarness(), job = makeJobs(1)[0];
  h.remote.set('photo', {id: 'photo', name: '1000-01.jpg', parents: ['folder'], appProperties: {lucie_request: job.id}, size: 3, bytes: Buffer.from('bad')});
  await assert.rejects(h.probe.createOnce(job, 'photo', '1000-01.jpg', 'folder', new Blob(['new'])));
});

test('AUD-04: upload must leave save-and-next available', {todo: 'Phase 3/4: separate capture and transfer locks'}, () => {
  const h = queueHarness(); h.probe.setJobs(makeJobs(1)); h.probe.setWorking(true);
  h.probe.syncSelection();
  assert.equal(h.element('queueNext').disabled, false);
});

test('AUD-05: success requires verification after file creation', {todo: 'Phase 4: validate destination after POST'}, async () => {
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
