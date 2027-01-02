const path = require('node:path'), fs = require('node:fs'), {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const {chromium} = require('playwright');
const localChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const env = {...process.env, LUCIE_PLAYWRIGHT: '1', LUCIE_BROWSER: 'chromium', LUCIE_BATCH_ARTICLES: '30',
  CHROME_PATH: process.env.CHROME_PATH || (fs.existsSync(localChrome) ? localChrome : chromium.executablePath())};
const tasks = [['scripts/build.mjs'], ['studio/tests/browser.cjs'], ['studio/tests/webkit.cjs'], ['studio/tests/scale-browser.cjs'],
  ['--test', 'studio/tests/draft-browser.cjs'], ['--test', 'studio/tests/capture-browser.cjs'], ['--test', 'tests/suivi-browser.cjs'], ['--test', 'tests/republier-browser.cjs'], ['--test', 'tests/gestes-browser.cjs'], ['--test', 'tests/dossiers-browser.cjs'], ['--test', 'tests/reperes-browser.cjs'], ['--test', 'tests/comptes-browser.cjs'], ['tests/compatibility-browser.cjs'], ['tests/extension-browser.cjs'], ['tests/fill-browser.cjs'], ['tests/offers-browser.cjs']];
for (const args of tasks) {
  const result = spawnSync(process.execPath, args, {cwd: root, env, stdio: 'inherit', windowsHide: true, timeout: 300000});
  // Name the failing suite in the public GitHub check, not only in its log.
  if (process.env.GITHUB_ACTIONS && (result.error || result.status !== 0)) console.log('::error title=Browser suite failed::' + args.join(' '));
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
