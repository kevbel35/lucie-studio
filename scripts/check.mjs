import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {ROOT, STUDIO_ASSETS, PUBLICATION_RUNTIME} from './layout.mjs';
for (const file of STUDIO_ASSETS) assert.deepEqual(fs.readFileSync(path.join(ROOT, file)), fs.readFileSync(path.join(ROOT, 'studio', file)), 'Stale Pages mirror; run npm run sync:pages: ' + file);
for (const file of PUBLICATION_RUNTIME) {
  const absolute = path.join(ROOT, 'publication', file);
  assert.ok(fs.existsSync(absolute), file);
  if (/\.(m?js)$/.test(file)) {
    const result = spawnSync(process.execPath, ['--check', absolute], {stdio: 'inherit', windowsHide: true});
    if (result.error || result.status !== 0) throw result.error || Error('Syntax: ' + file);
    const code = fs.readFileSync(absolute, 'utf8');
    for (const match of code.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) {
      assert.ok(match[1].startsWith('./'), 'Extension must be standalone: ' + match[1]);
      assert.ok(fs.existsSync(path.resolve(path.dirname(absolute), match[1])), match[1]);
    }
  }
}
// Retained historical src copies must not drift from the files actually shipped.
for (const file of ['core.mjs', 'dom.js', 'background.js']) assert.deepEqual(fs.readFileSync(path.join(ROOT, 'publication', file)), fs.readFileSync(path.join(ROOT, 'publication/src', file)), 'Historical duplicate differs: ' + file);
for (const file of ['relay-client.mjs', 'offer-messages.mjs', 'lucie-ui.js', 'lucie.css']) assert.deepEqual(fs.readFileSync(path.join(ROOT, 'studio', file)), fs.readFileSync(path.join(ROOT, 'publication', file)), 'The two copies differ: ' + file);
const syntax = spawnSync(process.execPath, [path.join(ROOT, 'studio/tests/check-syntax.cjs')], {stdio: 'inherit', windowsHide: true});
if (syntax.error || syntax.status !== 0) throw syntax.error || Error('Studio syntax failed');
console.log('PASS root Pages mirrors, standalone extension paths and production syntax');
