import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {importArticleFolder} from '../publication/drive-import.mjs';
import {matchArticles} from '../publication/drive-search.mjs';
import {DRIVE_SCOPE, oauthRedirect, importOnlineFolder} from '../publication/drive-online.mjs';
import {queueHarness} from '../studio/tests/helpers/queue-harness.cjs';
import C from '../studio/core.js';
const png = fs.readFileSync(new URL('../studio/icon-192.png', import.meta.url));
const fixture = JSON.parse(fs.readFileSync(new URL('../shared/fixtures/annonce-v1.json', import.meta.url), 'utf8'));
const encode = async file => 'data:' + file.type + ';base64,' + Buffer.from(await file.arrayBuffer()).toString('base64');

test('shared final fixture imports into the real Publication parser without inventing fields', async () => {
  const record = await importArticleFolder([new File([JSON.stringify(fixture)], 'annonce.json', {type: 'application/json'}), new File([png], fixture.photos[0], {type: 'image/png'})], encode);
  assert.equal(record.article, '225'); assert.equal(record.price, '');
  assert.equal(record.reviewRequired, true);
  assert.equal(record.details.size, undefined); assert.equal(record.details.material, undefined);
  assert.deepEqual(Buffer.from(record.photos[0].data.split(',')[1], 'base64'), png);
});

test('Studio preparation deposits are not silently treated as Publication-ready articles', async () => {
  const blob = new Blob([png], {type: 'image/png'});
  const job = {id: 'request-test', n: 225, createdAt: '2026-12-11T00:00:00Z', data: {fields: {}, photos: [{blob, original: blob, role: 'face'}]}};
  const instructions = C.instructions(job);
  assert.equal(instructions.publish_to_vinted, false);
  await assert.rejects(importArticleFolder([new File([JSON.stringify(instructions)], 'instructions.json'), ...C.rawFiles(job).map(f => new File([f.blob], f.name, {type: f.blob.type}))], encode), /annonce.json/);
  assert.equal(matchArticles([{id: 'raw', name: 'Lucie - originaux - Article 0225 - request-test', mimeType: 'application/vnd.google-apps.folder'}], 225).length, 0);
});

test('new article workflow: real Studio upload waits for preparation, then Publication reads the prepared Drive folder', async () => {
  const h = queueHarness();
  const blob = new Blob([png], {type: 'image/png'});
  const job = {id: 'request-workflow', n: 225, createdAt: '2026-12-21T00:00:00Z', selected: true,
    data: {fields: {processingMode: 'new'}, photos: [{name: 'camera.png', blob, original: blob, role: 'face'}]}};
  h.probe.setJobs([job]);
  await h.probe.upload();
  assert.ok(job.link);
  const originals = [...h.remote.values()].filter(file => file.parents.includes(job.remote.folderId));
  assert.deepEqual(originals.map(file => file.name).sort(), ['225-01-face.png', 'DEMANDE.txt', 'instructions.json']);
  assert.equal(originals.at(-1).name, 'instructions.json');
  originals.sort((a, b) => a.name < b.name ? -1 : 1);
  assert.deepEqual(originals[0].bytes, png);
  assert.match(originals[1].bytes.toString(), /Appliquer le prompt officiel Lucie/);
  const instructions = JSON.parse(originals[2].bytes);
  assert.equal(instructions.ready, true); // Ready to prepare, not ready to publish.
  assert.equal(instructions.publish_to_vinted, false);
  assert.equal(instructions.update_tracking, false);

  const reads = [];
  const fetcher = async (url, options) => {
    const u = new URL(url), id = u.pathname.split('/').at(-1);
    assert.equal(u.origin, 'https://www.googleapis.com');
    assert.equal(options.method, undefined, 'Publication must only read Drive');
    if (id === 'files') {
      const parent = /^'([^']+)' in parents and trashed = false$/.exec(u.searchParams.get('q'))?.[1];
      assert.ok(parent, 'Expected a folder-scoped listing');
      return Response.json({files: [...h.remote.values()].filter(file => file.parents?.includes(parent))});
    }
    const file = h.remote.get(id);
    assert.ok(file, 'Unexpected Drive file: ' + id);
    if (u.searchParams.get('alt') === 'media') {reads.push(file.name); return new Response(file.bytes);}
    return Response.json({id, mimeType: file.mimeType});
  };
  const session = {token: 'test-only', expiresAt: Date.now() + 60000};
  await assert.rejects(importOnlineFolder(job.link, session, encode, () => {}, fetcher), /annonce.json/);
  assert.deepEqual(reads, [], 'No raw photo is imported before preparation');

  // Stand-in for the output prepared by ChatGPT with the existing Lucie prompt.
  // This fixture does not execute ChatGPT or generate an announcement in Studio.
  h.remote.set('prepared', {id: 'prepared', mimeType: 'application/vnd.google-apps.folder'});
  for (const [id, name, mimeType, bytes] of [
    ['final-json', 'annonce.json', 'application/json', Buffer.from(JSON.stringify(fixture))],
    ['final-photo', fixture.photos[0], 'image/png', png]
  ]) h.remote.set(id, {id, name, mimeType, size: bytes.length, bytes, parents: ['prepared']});
  const record = await importOnlineFolder('https://drive.google.com/drive/folders/prepared', session, encode, () => {}, fetcher);
  assert.equal(record.article, String(job.n));
  assert.equal(record.title, fixture.title);
  assert.equal(record.description, fixture.description);
  assert.equal(record.price, '');
  assert.equal(record.reviewRequired, true);
  assert.deepEqual(reads, ['annonce.json', fixture.photos[0]]);
  assert.deepEqual(Buffer.from(record.photos[0].data.split(',')[1], 'base64'), png);
  assert.deepEqual([...h.remote.values()].filter(file => file.parents?.includes(job.remote.folderId)).sort((a, b) => a.name < b.name ? -1 : 1), originals);
});

test('OAuth scopes remain separate and the extension redirect comes from its installed identity', () => {
  assert.equal(DRIVE_SCOPE, 'https://www.googleapis.com/auth/drive.readonly');
  assert.match(fs.readFileSync(new URL('../studio/queue.js', import.meta.url), 'utf8'), /scope:'https:\/\/www.googleapis.com\/auth\/drive.file'/);
  assert.equal(oauthRedirect({identity: {getRedirectURL: () => 'https://existing-id.chromiumapp.org/'}}, false), 'https://existing-id.chromiumapp.org/');
});

test('shared contracts are versioned separately from installed app identities', () => {
  for (const file of ['annonce-v1', 'instructions-v1', 'coordination-task-v1']) {
    const schema = JSON.parse(fs.readFileSync(new URL('../shared/schemas/' + file + '.schema.json', import.meta.url)));
    assert.equal(schema.properties.schema_version.const, 1);
  }
});
