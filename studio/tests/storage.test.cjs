'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');
const {makeJobs} = require('./helpers/queue-harness.cjs');

test('30 articles x 6 distinct originals survive pack, structured clone and unpack byte for byte', async () => {
  for (const job of makeJobs(30)) {
    const restored = C.unpackData(structuredClone(await C.packData(job.data)));
    assert.equal(restored.photos.length, 6);
    for (let i = 0; i < 6; i++) {
      assert.deepEqual(await C.readOriginalBytes(restored.photos[i].original), await job.data.photos[i].original.arrayBuffer());
      assert.equal(restored.photos[i].original.type, 'image/jpeg');
    }
  }
});

test('original HEIC and edited JPEG remain distinct across serialization', async () => {
  const original = new Blob(['HEIC original bytes'], {type: 'image/heic'});
  const blob = new Blob(['edited JPEG'], {type: 'image/jpeg'});
  const data = {fields: {article: '225'}, photos: [{name: 'camera.heic', original, blob, role: 'face'}]};
  const restored = C.unpackData(structuredClone(await C.packData(data)));
  assert.equal(await restored.photos[0].original.text(), 'HEIC original bytes');
  assert.equal(await restored.photos[0].blob.text(), 'edited JPEG');
  assert.equal(data.photos[0].original, original);
  assert.equal(C.rawFiles({n: 225, data: restored})[0].name, '225-01-face.heic');
});

test('legacy Blob-only records are readable without changing source records', async () => {
  const blob = new Blob(['legacy'], {type: 'image/png'});
  const data = {photos: [{blob}]};
  const restored = C.unpackData(data);
  assert.equal(await restored.photos[0].original.text(), 'legacy');
  assert.equal(data.photos[0].original, undefined);
});

test('corrupt packed originals fail explicitly instead of silently discarding a photo', () => {
  assert.throws(() => C.unpackData({photos: [{original: {bytes: 'corrupted'}, blob: new Blob(['preview'])}]}), /indisponible/);
});

test('failed arrayBuffer read falls back to local blob URL and revokes it', async () => {
  const blob = new Blob(['intact original'], {type: 'image/jpeg'});
  blob.arrayBuffer = async () => {throw Error('Temporary file inaccessible');};
  const revoked = [], revoke = URL.revokeObjectURL;
  URL.revokeObjectURL = url => {revoked.push(url); revoke.call(URL, url);};
  try {
    const bytes = await C.readOriginalBytes(blob);
    assert.equal(new TextDecoder().decode(bytes), 'intact original');
    assert.equal(revoked.length, 1);
  } finally {URL.revokeObjectURL = revoke;}
});

test('a failed pack can be retried without poisoning the byte cache', async () => {
  let fail = true;
  const source = {size: 3, type: 'image/jpeg', arrayBuffer: async () => {
    if (fail) throw Error('Unavailable');
    return new Uint8Array([1, 2, 3]).buffer;
  }};
  const data = {photos: [{original: source, blob: source}]};
  await assert.rejects(C.packData(data));
  fail = false;
  const packed = await C.packData(data);
  assert.deepEqual(new Uint8Array(packed.photos[0].original.bytes), new Uint8Array([1, 2, 3]));
});
