// Requires a Chromium build supporting extension side-loading (Playwright Chromium).
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),extension=path.join(root,'dist/publication');
let context;
(async()=>{
  const profile=fs.mkdtempSync(path.join(root,'.test-extension-'));
  context=await chromium.launchPersistentContext(profile,{
    ...(process.env.EXTENSION_CHROMIUM_PATH?{executablePath:process.env.EXTENSION_CHROMIUM_PATH}:{channel:'chromium'}),headless:true,timeout:20000,
    args:['--disable-extensions-except='+extension,'--load-extension='+extension,...(process.env.LUCIE_SOFTWARE_RENDERING==='1'?['--disable-gpu','--in-process-gpu']:[])]
  });
  await context.route('**/*',route=>route.request().url().startsWith('chrome-extension://')?route.continue():route.abort());
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker',{timeout:15000});
  const id=new URL(worker.url()).hostname;
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('chrome-extension://'+id+'/atelier.html');
  await page.waitForFunction(()=>document.getElementById('googleRedirect').value.includes('chromiumapp.org'));
  assert.equal(await page.locator('#googleRedirect').inputValue(),'https://'+id+'.chromiumapp.org/');
  const manifest=await worker.evaluate(()=>chrome.runtime.getManifest());
  assert.equal(manifest.version,'0.11.0');assert.equal(manifest.side_panel.default_path,'atelier.html');
  assert.deepEqual(errors,[]);
  console.log('PASS real isolated MV3 installation, service worker, extension page and identity redirect');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await context?.close();});
