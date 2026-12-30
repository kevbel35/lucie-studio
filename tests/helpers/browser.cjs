const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const {chromium, webkit} = require('playwright');
const root = path.resolve(__dirname, '../..');
const mime = {'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png'};
async function serve(mount, directory) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (!url.pathname.startsWith(mount)) return res.writeHead(404).end();
    const file = path.resolve(directory, '.' + decodeURIComponent(url.pathname.slice(mount.length - 1)).replace(/\/$/, '/index.html'));
    if (!file.startsWith(directory + path.sep)) return res.writeHead(403).end();
    fs.readFile(file, (error, bytes) => {res.writeHead(error?404:200, {'Content-Type':mime[path.extname(file)]||'text/plain'}); res.end(error?'Missing':bytes);});
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {server, origin: 'http://localhost:' + server.address().port};
}
async function launch() {
  if (process.env.LUCIE_BROWSER === 'webkit') return webkit.launch({timeout: 20000});
  return chromium.launch({executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', timeout:20000,
    args: process.env.LUCIE_SOFTWARE_RENDERING==='1'?['--disable-gpu','--in-process-gpu']:[]});
}
// A list in front, or behind « Filtrer ».
const chip = async (page, name) => {const front = page.locator('#stockChips').getByRole('button', {name}); if (await front.count()) return front.click(); await page.click('#stockFilter'); await page.locator('#sheet').getByRole('button', {name}).click();};
module.exports = {chip, root, serve, launch};
