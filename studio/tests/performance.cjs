'use strict';
// Node component baseline, NOT a camera, IndexedDB, network or iPhone benchmark.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {performance} = require('node:perf_hooks');
const {execFileSync} = require('node:child_process');
const C = require('../core.js');
const {makeJobs} = require('./helpers/queue-harness.cjs');

const round = value => Math.round(value * 100) / 100;
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1];
const root = path.resolve(__dirname, '..');
async function main() {
  const report = {
    generatedAt: new Date().toISOString(),
    kind: 'Node component baseline; no browser, IndexedDB, photo decoding or real network',
    environment: {node: process.version, os: os.platform(), arch: os.arch(), cpu: os.cpus()[0].model},
    samples: []
  };
  try {report.commit = execFileSync(process.env.GIT_PATH || 'git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8', windowsHide: true}).trim();} catch {report.commit = 'unavailable';}
  // Warm up outside the measurement.
  C.unpackData(structuredClone(await C.packData(makeJobs(1).at(0).data)));
  for (const count of [10, 30, 50]) {
    const times = []; let peakRss = process.memoryUsage().rss;
    const start = performance.now();
    for (let i = 0; i < count; i++) {
      // Six distinct binary Blobs of 1 MiB each; deliberately not valid JPEGs.
      const data = makeJobs(1, 6, 1024 * 1024)[0].data;
      const begin = performance.now();
      const restored = C.unpackData(structuredClone(await C.packData(data)));
      times.push(performance.now() - begin);
      assert.equal(restored.photos.length, 6);
      for (let p = 0; p < 6; p++) {
        const bytes = new Uint8Array(await C.readOriginalBytes(restored.photos[p].original));
        assert.equal(bytes.length, 1024 * 1024);
        assert.ok(bytes.every(value => value === p));
      }
      peakRss = Math.max(peakRss, process.memoryUsage().rss);
      await new Promise(resolve => setImmediate(resolve));
    }
    report.samples.push({articles: count, photosPerArticle: 6, bytesPerPhoto: 1048576,
      serializationP50Ms: round(percentile(times, .5)), serializationP95Ms: round(percentile(times, .95)),
      totalIncludingFixtureAndByteChecksMs: round(performance.now() - start),
      sampledProcessPeakRssMiB: round(peakRss / 1048576)});
  }
  // Exercise the existing synchronous CRC implementation, without rewriting it.
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const start = html.indexOf('const CRC_TABLE='), end = html.indexOf('function bytesHeader', start);
  assert.ok(start >= 0 && end > start);
  const context = vm.createContext({Uint32Array});
  vm.runInContext(html.slice(start, end) + ';globalThis.runCRC=crc32;', context);
  const input = new Uint8Array(24 * 1024 * 1024).fill(42), times = [];
  for (let i = 0; i < 5; i++) {const begin = performance.now(); context.runCRC(input); times.push(performance.now() - begin);}
  report.crc24MiB = {samplesMs: times.map(round), medianMs: round(percentile(times, .5)),
    note: 'Synchronous CPU work in a Node VM; not an iPhone frame-time measurement'};
  const output = path.join(root, '.test-performance.json');
  fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}
main().catch(error => {console.error(error); process.exitCode = 1;});
