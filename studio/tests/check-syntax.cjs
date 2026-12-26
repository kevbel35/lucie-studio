'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
for (const file of ['core.js', 'photos.js', 'queue.js', 'studio.js', 'lucie-ui.js', 'zip-worker.js', 'sw.js']) {
  new vm.Script(fs.readFileSync(path.join(root, file), 'utf8'), {filename: file});
}
for (const file of ['offers.mjs', 'suivi.mjs', 'suivi-data.mjs', 'suivi-ecriture.mjs', 'suivi-gestes.mjs', 'suivi-registres.mjs', 'suivi-dossiers.mjs', 'comptes-data.mjs', 'comptes.mjs', 'relay-client.mjs', 'offer-messages.mjs']) {
  const result = spawnSync(process.execPath, ['--check', path.join(root, file)], {stdio: 'inherit', windowsHide: true});
  if (result.error || result.status !== 0) throw result.error || Error('Syntax: ' + file);
}
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
let count = 0;
for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
  if (/\bsrc\s*=/.test(match[1])) continue;
  new vm.Script(match[2], {filename: 'index.html:inline-' + (++count)});
}
if (!count) throw Error('Inline application script missing');
JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
console.log('PASS application JavaScript syntax, inline script and manifest JSON');
