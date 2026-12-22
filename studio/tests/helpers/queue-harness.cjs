'use strict';
// Component harness: execute the real queue code, replacing only browser/persistence
// boundaries. This does NOT emulate IndexedDB, layout, iOS or Google servers.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const vm = require('node:vm');
const C = require('../../core.js');

function queueHarness({source: file = path.join(__dirname, '../../queue.js')} = {}) {
  const elements = new Map(), saved = [], calls = [], remote = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      value: '', textContent: '', disabled: false, hidden: false,
      querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, dispatchEvent() {},
      append() {}, replaceChildren() {}, setAttribute() {}, insertBefore() {}, remove() {}, replaceWith() {}, dataset: {}, children: [],
      classList: {toggle() {}, contains() {return false;}}
    });
    return elements.get(id);
  };
  let nextId = 0;
  // Like Drive: metadata and checksums are computed from the bytes it holds.
  const describe = id => {
    const {bytes, ...meta} = remote.get(id);
    return {...meta, ...(bytes ? {sha256Checksum: createHash('sha256').update(bytes).digest('hex')} : {})};
  };
  const json = (body, status = 200) => new Response(JSON.stringify(body), {status});
  const context = {
    LucieCore: C, Blob, File, ArrayBuffer, Uint8Array, TextEncoder, TextDecoder,
    URL, URLSearchParams, Response, AbortSignal, Date, Event, crypto: globalThis.crypto,
    // Retry delays are skipped in component tests; browser tests use actual timers.
    setTimeout: fn => {queueMicrotask(fn); return 0;},
    localStorage: {getItem: () => null, setItem() {}},
    setInterval() {}, clearTimeout() {}, LucieUI: {node: () => element('node'), icon: () => element('node'), badge: () => element('node'), numberTag: () => element('node'), sheet() {}}, number: () => null, val: id => element(id).value || '', autoRole: () => 'detail', forgetRemoved() {},
    fmt: n => n + ' o', TypeError, Error,
    document: {getElementById: element, addEventListener() {}, visibilityState: 'visible', documentElement: element('root')},
    window: {addEventListener() {}}, navigator: {}, location: {protocol: 'test:'},
    // Prevent application boot; component functions are invoked explicitly below.
    indexedDB: {open: () => ({})},
    busy: false, toast() {}, button: () => element('button'), E: () => element('node'),
    fetch: async (url, opts = {}) => {
      const u = new URL(url);
      if (u.origin !== 'https://www.googleapis.com') throw Error('External network forbidden');
      const id = u.pathname.split('/').pop();
      calls.push({url: String(url), method: opts.method || 'GET', id});
      if (harness.intercept) {
        const answer = await harness.intercept(u, opts);
        if (answer !== undefined) return answer;
      }
      if (id === 'destination') return json({id, mimeType: 'application/vnd.google-apps.folder', capabilities: {canAddChildren: true}});
      if (id === 'generateIds') return json({ids: Array.from({length: Number(u.searchParams.get('count'))}, () => 'mock-' + (++nextId))});
      if (opts.method === 'POST') {
        let metadata, bytes;
        if (opts.body instanceof Uint8Array) {
          const body = Buffer.from(opts.body);
          const first = body.indexOf('\r\n\r\n') + 4;
          const end = body.indexOf('\r\n--', first);
          metadata = JSON.parse(body.subarray(first, end).toString());
          const start = body.indexOf('\r\n\r\n', end) + 4;
          const boundary = opts.headers['Content-Type'].split('boundary=')[1];
          bytes = body.subarray(start, body.length - Buffer.byteLength('\r\n--' + boundary + '--\r\n'));
        } else metadata = JSON.parse(opts.body);
        if (remote.has(metadata.id)) return json({}, 409);
        remote.set(metadata.id, {...metadata, trashed: false, ...(bytes ? {size: bytes.length, bytes} : {})});
        return json(describe(metadata.id));
      }
      const folder = id === 'files' && /^'([^']+)' in parents and trashed = false$/.exec(u.searchParams.get('q'))?.[1];
      if (folder) return json({files: [...remote.keys()].filter(key => !remote.get(key).trashed && remote.get(key).parents?.includes(folder)).map(describe)});
      if (id === 'files') return json({files: [...remote.values()].filter(f => !f.trashed && f.mimeType === 'application/vnd.google-apps.folder' && u.searchParams.get('q').includes(f.appProperties.lucie_request))});
      return remote.has(id) ? json(describe(id)) : json({}, 404);
    },
    __saved: saved
  };
  const source = fs.readFileSync(file, 'utf8');
  const instrumented = source.replace(/\}\)\(\);\s*$/, `
    selecting = true;
    save = async function() { __saved.push(structuredClone(jobs)); };
    fullJob = async function(job) { return job; };
    try { withQueueLock = async function(fn) { return fn(); }; refreshState = async function() {}; loadQueue = async function() {}; } catch {}
    globalThis.probe = {
      upload, createOnce, verify, retry, syncSelection, connect, enqueue,
      setPrepareRecord(fn) { prepareRecord = fn; },
      setJobs(value) { jobs = value; },
      setWorking(value) { working = value; },
      setTransfer(ids) { transfer = ids ? {ids: new Set(ids)} : null; }, separateRows: typeof separateRows === 'function' ? separateRows : null,
      legacyRecord: typeof legacyRecord === 'function' ? legacyRecord : null, normalized() { normalize(); return jobs; }, nextNumber: typeof nextNumber === 'function' ? nextNumber : null,
      setAccount(value) { account = value; }, pace: typeof pace === 'object' ? pace : null, removeJobs: typeof removeJobs === 'function' ? removeJobs : null, status: () => typeof sessionValid === 'function' && sessionValid(),
      authorize(seconds = 3600) { token = 'mock-token'; expires = Date.now() + seconds * 1000; },
      expire() { expires = 0; },
      instructionFiles
    };
  })();`);
  if (source === instrumented) throw Error('Queue harness insertion point changed');
  context.structuredClone = structuredClone;
  vm.createContext(context);
  vm.runInContext(instrumented, context, {filename: 'queue.js', timeout: 5000});
  const harness = {probe: context.probe, context, element, saved, remote, calls, json, intercept: null};
  element('driveParent').value = 'destination';
  harness.probe.authorize();
  return harness;
}

function makeJobs(count, photosPerJob = 6, bytesPerPhoto = 1024) {
  return Array.from({length: count}, (_, i) => ({
    id: 'request-' + i, n: 1000 + i, createdAt: '2026-12-11T00:00:00Z', stored: true,
    selected: true, link: null,
    data: {fields: {article: String(1000 + i)}, photos: Array.from({length: photosPerJob}, (_, p) => {
      const bytes = new Uint8Array(bytesPerPhoto).fill((i * photosPerJob + p) % 256);
      const blob = new Blob([bytes], {type: 'image/jpeg'});
      return {id: p + 1, name: p + '.jpg', role: 'detail', original: blob, blob};
    })}
  }));
}

module.exports = {queueHarness, makeJobs};
