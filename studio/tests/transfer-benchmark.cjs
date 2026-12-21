'use strict';
// Compare the upload of two versions of queue.js on the same simulated connection.
// Not a measurement of an iPhone, a real network or Google's servers.
// Usage: node studio/tests/transfer-benchmark.cjs <old queue.js> [<new queue.js>]
const path = require('node:path');
const {queueHarness, makeJobs} = require('./helpers/queue-harness.cjs');
const SPEEDUP = 20, ARTICLES = 5, PHOTOS = 6, BYTES = 3 * 1024 * 1024;
const profiles = [
  {name: 'Wi-Fi/fibre', mbit: 40, latencyMs: 150, perStreamMbit: 15},
  {name: '4G', mbit: 12, latencyMs: 250, perStreamMbit: 8},
  {name: 'Connexion lente', mbit: 3, latencyMs: 400, perStreamMbit: 3}
];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms / SPEEDUP));
async function measure(source, profile) {
  const h = queueHarness({source}), jobs = makeJobs(ARTICLES, PHOTOS, BYTES);
  h.probe.setJobs(jobs);
  const fetch = h.context.fetch; let streams = 0;
  // One upload slice at a time: active streams share the total upload bandwidth.
  h.context.fetch = async (url, opts = {}) => {
    await sleep(profile.latencyMs);
    let left = opts.body instanceof Uint8Array ? opts.body.byteLength * 8 / 1e6 : 0;
    if (left) {
      streams++;
      let last = performance.now();
      while (left > 0) {
        await sleep(300);
        const now = performance.now(), seconds = (now - last) * SPEEDUP / 1000; last = now;
        left -= seconds * Math.min(profile.perStreamMbit, profile.mbit / streams);
      }
      streams--;
    }
    return fetch(url, opts);
  };
  const start = performance.now();
  await h.probe.upload();
  if (!jobs.every(j => j.link) || h.remote.size !== ARTICLES * (PHOTOS + 3)) throw Error('Incomplete upload');
  return {seconds: Math.round((performance.now() - start) * SPEEDUP / 1000), requests: h.calls.length};
}
(async () => {
  const [before, after = path.join(__dirname, '../queue.js')] = process.argv.slice(2).map(p => path.resolve(p));
  console.log(`${ARTICLES} articles x ${PHOTOS} photos of 3 MiB, same simulated connection`);
  for (const profile of profiles) {
    // Independent runs: together they only sleep, except for hashing.
    const [a, b] = await Promise.all([measure(before, profile), measure(after, profile)]);
    console.log(`${profile.name} (${profile.mbit} Mbit/s, ${profile.perStreamMbit} per stream, ${profile.latencyMs} ms): before ${a.seconds} s / ${a.requests} requests, after ${b.seconds} s / ${b.requests} requests`);
  }
})().catch(error => {console.error(error); process.exitCode = 1;});
