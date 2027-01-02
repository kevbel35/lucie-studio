import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {ROOT, STUDIO_ASSETS, PUBLICATION_FILES, PUBLICATION_RUNTIME} from '../scripts/layout.mjs';
const read = file => fs.readFileSync(path.join(ROOT, file));

test('Pages artifact exposes Studio at the existing root URL and excludes other apps/data', () => {
  assert.deepEqual(fs.readdirSync(path.join(ROOT, 'dist/pages')).sort(), [...STUDIO_ASSETS, '.nojekyll'].sort());
  for (const file of STUDIO_ASSETS) {assert.deepEqual(read('dist/pages/' + file), read('studio/' + file)); assert.deepEqual(read(file), read('studio/' + file));}
  const manifest = JSON.parse(read('dist/pages/manifest.webmanifest'));
  assert.equal(manifest.id, './'); assert.equal(manifest.scope, './'); assert.equal(manifest.start_url, './');
  const sw = read('dist/pages/sw.js').toString();
  assert.match(sw, /lucie-studio-1\.13\.0/); assert.doesNotMatch(sw, /deleteDatabase|localStorage\.clear|skipWaiting/);
});

test('branch Pages publishing never excludes a Studio runtime file (Jekyll matches by prefix)', () => {
  const excluded = [...read('_config.yml').toString().matchAll(/^  - (.+?)\r?$/gm)].map(match => match[1]);
  assert.ok(excluded.includes('studio/'));
  for (const file of STUDIO_ASSETS) assert.deepEqual(excluded.filter(pattern => file.startsWith(pattern)), [], file);
});

test('extension artifact is standalone with unchanged MV3 identity, permissions and relative entry points', () => {
  assert.deepEqual(fs.readdirSync(path.join(ROOT, 'dist/publication')).sort(), [...PUBLICATION_FILES].sort());
  for (const file of PUBLICATION_RUNTIME) assert.deepEqual(read('dist/publication/' + file), read('publication/' + file));
  const manifest = JSON.parse(read('dist/publication/manifest.json'));
  assert.equal(manifest.version, '1.10.0'); assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.key, undefined); assert.equal(manifest.background.service_worker, 'background.js');
  assert.equal(manifest.side_panel.default_path, 'atelier.html'); assert.equal(manifest.minimum_chrome_version, '120');
  assert.deepEqual(manifest.permissions, ['scripting', 'identity', 'storage', 'sidePanel']);
  assert.match(read('dist/publication/db.mjs').toString(), /indexedDB.open\('lucie-republication',1\)/);
  const html = read('dist/publication/atelier.html').toString();
  for (const [, file] of html.matchAll(/(?:src|href)="([^"#:]+)"/g)) {
    if (/^https?:/.test(file)) continue;
    assert.ok(fs.existsSync(path.join(ROOT, 'dist/publication', file)), 'Missing extension asset: ' + file);
  }
});

// Files deliberately changed or added since the 0.7.0 import; everything else must stay identical.
const CHANGED_SINCE_IMPORT = ['variant.mjs', 'repost.mjs', 'repost-dom.js', 'manifest.json', 'stock.mjs', 'atelier.mjs', 'atelier.html', 'style.css', 'today.mjs', 'negotiation.mjs', 'send-log.mjs', 'google-session.mjs', 'relay.mjs', 'inbox-dom.js', 'inbox.mjs', 'messaging.mjs', 'messaging-panel.mjs', 'delivery.mjs', 'online.mjs', 'closet-dom.js', 'offer-messages.mjs', 'offer-dom.js', 'relay-client.mjs', 'dom.js', 'db.mjs', 'ui.mjs', 'follow.mjs', 'lucie-ui.js', 'lucie.css'];
test('the original Publication runtime is imported byte for byte, except listed fixes', () => {
  const baseline = JSON.parse(read('docs/publication-import-baseline.json'));
  // Hash all imported runtime and legacy copies. Documentation/test paths may evolve.
  return import('node:crypto').then(({createHash}) => {
    for (const file of PUBLICATION_RUNTIME.filter(name => !CHANGED_SINCE_IMPORT.includes(name))) {
      assert.equal(createHash('sha256').update(read('publication/' + file)).digest('hex'), baseline.find(item => item.path === file).sha256, file);
    }
  });
});

test('Pages production deployment requires explicit dispatch and a main-branch validation', () => {
  const workflow = read('.github/workflows/pages.yml').toString();
  assert.match(workflow, /workflow_dispatch:/); assert.doesNotMatch(workflow, /^\s+(push|pull_request):/m);
  assert.match(workflow, /inputs\.confirm_production/); assert.match(workflow, /refs\/heads\/main/);
  assert.match(workflow, /needs: validate/); assert.match(workflow, /path: dist\/pages/);
});
