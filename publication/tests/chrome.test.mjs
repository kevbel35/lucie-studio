import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
test('manifest Chrome : service worker, panneau, permissions et ressources',()=>{
 const m=JSON.parse(readFileSync(new URL('../manifest.json',import.meta.url)));
 assert.equal(m.version,'0.11.0');assert.ok(m.permissions.includes('sidePanel'));
 assert.ok(m.permissions.includes('identity'));assert.ok(m.permissions.includes('storage'));
 assert.equal(m.background.service_worker,'background.js');assert.equal(m.sidebar_action,undefined);assert.equal(m.browser_specific_settings,undefined);
 for(const path of [m.background.service_worker,m.side_panel.default_path])assert.ok(existsSync(new URL('../'+path,import.meta.url)));
});
