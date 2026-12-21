import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {ROOT} from './layout.mjs';
const files = ['studio/tests/core.test.cjs', 'studio/tests/storage.test.cjs', 'studio/tests/drive.test.cjs'];
for (const dir of ['publication/tests', 'tests']) {
  for (const file of fs.readdirSync(path.join(ROOT, dir)).sort()) if (/\.test\.(cjs|mjs)$/.test(file)) files.push(dir + '/' + file);
}
for (const args of [['scripts/build.mjs'], ['scripts/check.mjs'], ['--test', ...files]]) {
  const result = spawnSync(process.execPath, args, {cwd: ROOT, stdio: 'inherit', windowsHide: true});
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
