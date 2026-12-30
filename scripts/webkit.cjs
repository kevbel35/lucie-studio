const {spawnSync} = require('node:child_process'), path = require('node:path');
const root = path.resolve(__dirname, '..');
for (const args of [['studio/tests/webkit.cjs'], ['studio/tests/scale-browser.cjs'], ['--test', 'tests/reperes-browser.cjs']]) {
  const result = spawnSync(process.execPath, args, {cwd: root, env: {...process.env, LUCIE_BROWSER: 'webkit', LUCIE_BATCH_ARTICLES: '30'}, stdio: 'inherit', windowsHide: true, timeout: 180000});
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
