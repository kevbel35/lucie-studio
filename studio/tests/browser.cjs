// Chromium integration tests. Optional Playwright transport for environments where
// direct CDP/WebSocket startup fails. Always an isolated profile and mock Drive.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{spawn}=require('node:child_process'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'), chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.webmanifest':'application/manifest+json','.png':'image/png'};
let upgrade=false;
const server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/\/$/,'/index.html'));if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return}fs.readFile(file,(e,b)=>{res.writeHead(e?404:200,{'Content-Type':mime[path.extname(file)]||'text/plain','Cache-Control':'no-cache'});res.end(e?'Missing':upgrade&&path.basename(file)==='sw.js'?b.toString().replace(/lucie-studio-\d[\d.]*/,'lucie-studio-test-upgrade'):b)})});
let proc,ws,pwBrowser;const errors=[];
// Fail explicitly if a browser/CDP connection closes instead of hanging forever.
const deadline=setTimeout(()=>{console.error('Browser suite timed out after 120 seconds');ws?.close();proc?.kill();pwBrowser?.close();server.close();process.exitCode=1;},120000);
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
let send;
if(process.env.LUCIE_PLAYWRIGHT==='1'){
  const {chromium}=require('playwright');
  pwBrowser=await chromium.launch({executablePath:chrome,headless:true,timeout:20000,args:process.env.LUCIE_SOFTWARE_RENDERING==='1'?['--disable-gpu','--in-process-gpu']:[]});
  const context=await pwBrowser.newContext(),page=await context.newPage(),session=await context.newCDPSession(page);
  session.on('Runtime.exceptionThrown',params=>errors.push(params.exceptionDetails.text+' '+(params.exceptionDetails.exception?.description||'')));
  send=async(method,params={})=>{let timer;try{return await Promise.race([session.send(method,params),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('CDP timed out: '+method)),15000)})])}finally{clearTimeout(timer)}};
}else{
const profile=path.join(root,'.test-profile-'+Date.now());fs.mkdirSync(profile);proc=spawn(chrome,['--headless=new','--no-first-run','--no-default-browser-check',...(process.env.LUCIE_SOFTWARE_RENDERING==='1'?['--disable-gpu','--in-process-gpu']:[]),'--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});
proc.on('error',error=>console.error('Chrome launch:',error.message));
let browserLog='';proc.stderr.on('data',chunk=>{browserLog=(browserLog+chunk).slice(-6000)});
proc.on('exit',code=>{if(code)console.error('Chrome exited:',code,browserLog)});
let debug;for(let i=0;i<100;i++){try{debug=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];break}catch{}await sleep(100)}assert.ok(debug,'Chrome started');
const targets=await (await fetch('http://127.0.0.1:'+debug+'/json',{signal:AbortSignal.timeout(10000)})).json();ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('CDP connection timed out')),10000);ws.onopen=()=>{clearTimeout(timeout);resolve()};ws.onerror=()=>{clearTimeout(timeout);reject(Error('CDP connection failed'))};});
let sequence=0;const waiting=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=waiting.get(m.id);waiting.delete(m.id);if(p)(m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result))}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text+' '+(m.params.exceptionDetails.exception?.description||''))};
send=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;const timeout=setTimeout(()=>{waiting.delete(id);reject(Error('CDP timed out: '+method))},15000);waiting.set(id,{resolve:value=>{clearTimeout(timeout);resolve(value)},reject:error=>{clearTimeout(timeout);reject(error)}});ws.send(JSON.stringify({id,method,params}))});
}
async function ev(expression){const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
// A question asked while the page reloads has no answer yet: ask again.
async function until(expression){for(let i=0;i<100;i++){if(await ev(expression).catch(e=>{if(!/navigated or closed|context was destroyed/i.test(e.message))throw e}))return;await sleep(50)}throw Error('Timed out: '+expression)}
await send('Runtime.enable');await send('Network.enable');await send('Network.setBlockedURLs',{urls:['https://accounts.google.com/*','https://www.googleapis.com/*','*://*.vinted.*/*']});await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await send('Page.navigate',{url:'http://localhost:'+port+'/'});await until('!!window.draftReady');await ev('window.draftReady');
// Import a File and detach its stored bytes from the original picker handle.
const imported=await ev(`(async()=>{
  const bytes=await (await fetch('./icon-192.png')).arrayBuffer();
  const file=new File([bytes],'camera.png',{type:'image/png'});
  await addFiles([file]);clearTimeout(saveTimer);await persist();
  const original=(await dbGet()).photos[0].original;
  return {isFile:original instanceof File,size:original.size,expected:bytes.byteLength};
})()`);
assert.equal(imported.isFile,false);
assert.equal(await ev("document.getElementById('photosInput').onchange===importPickerPhotos"),true);
assert.equal(imported.size,imported.expected);
console.log('PASS camera import stores independent original bytes');

// Seed real v0.3 database names and blob records, then reload into v0.4.
await ev(`(async()=>{const b=await fetch('./icon-192.png').then(r=>r.blob());const data={fields:{article:'219',maxSize:'2000',quality:'.9'},photos:[{id:1,name:'original.png',role:'face',original:b,blob:b}],lastId:1};await new Promise((ok,no)=>{const r=indexedDB.open('LucieStudioQueue',1);r.onsuccess=()=>{const tx=r.result.transaction('jobs','readwrite');tx.objectStore('jobs').put([{n:218,data:{...data,fields:{...data.fields,article:'218'}},selected:false,link:'https://drive.google.com/drive/folders/previous'}],'queue');tx.oncomplete=ok;tx.onerror=no}});await dbPut(data);localStorage.setItem('lucieDriveConfig',JSON.stringify({client:'test.apps.googleusercontent.com',parent:'https://drive.google.com/drive/folders/destination'}));})()`);
await send('Page.reload',{ignoreCache:true});await until('!!window.draftReady');await ev('window.draftReady');await until("document.querySelectorAll('.queueRow').length===1");
assert.equal(await ev('number()'),219);assert.equal(await ev('photos.length'),1);assert.equal(await ev("document.getElementById('oauthClient').value"),'test.apps.googleusercontent.com');
await ev("document.getElementById('queueNext').click()");await until("number()===220&&!document.getElementById('queueNext').disabled");assert.equal(await ev("document.querySelectorAll('.queueRow').length"),2);assert.equal(await ev('photos.length'),0);
console.log('PASS legacy draft, queue, config and originals; enqueue increments after commit');
await ev("studioNavigate('queue')");assert.equal(await ev("document.getElementById('queuePanel').hidden"),false);assert.equal(await ev("document.getElementById('step0').hidden"),true);
await until("Array.from(document.querySelectorAll('.queueThumbs img')).every(img=>img.complete&&img.naturalWidth>0&&img.naturalWidth<=180)");
const act=async(n,name)=>ev(`(()=>{const rows=[...document.querySelectorAll('.queueRow')].reverse();rows[${n}].querySelector('.queueOpen').click();[...document.querySelectorAll('#sheet button')].find(b=>b.textContent.startsWith('${name}')).click()})()`);
await ev("document.getElementById('selectMode').click()");await until("document.getElementById('queueCount').textContent.includes('0 sélectionnée')");
const selectedCount=()=>ev("document.querySelectorAll('.queueRow input:checked').length");
await ev("window.keepQueueRow=document.querySelector('.queueRow');window.oldQueuePut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value,key){if(this.name==='jobs'&&(key==='queue'||String(key).startsWith('jobData:')))throw Error('A selection must not rewrite photo records');return oldQueuePut.apply(this,arguments)}");
await ev("document.getElementById('selectAll').click()");
await until("document.getElementById('queueCount').textContent.includes('2 sélectionnée')");
assert.equal(await selectedCount(),2);
assert.match(await ev("document.getElementById('driveUpload').textContent"),/\(1\)$/);
await ev("document.getElementById('selectNone').click()");
await until("document.getElementById('queueCount').textContent.includes('0 sélectionnée')");
assert.equal(await selectedCount(),0);
await ev("[...document.querySelectorAll('.queueRow input')].at(-2).click()");
await until("document.getElementById('queueCount').textContent.includes('1 sélectionnée')");
assert.equal(await selectedCount(),1);
assert.equal(await ev("document.querySelector('.queueRow')===keepQueueRow"),true);
await ev("IDBObjectStore.prototype.put=oldQueuePut");
console.log('PASS selection preserves rendered thumbnails and avoids rewriting original photos');
await act(1,'Ouvrir');await until('photos.length===1');await ev("set('processingMode','replace_partial');set('processingNotes','');document.getElementById('queueNext').click()");await until("!document.getElementById('queueNext').disabled");assert.equal(await ev("document.querySelectorAll('.queueRow').length"),2);assert.equal(await ev('photos.length'),1);
await ev("set('processingNotes','La photo 1 remplace la couverture');document.getElementById('queueNext').click()");await until("document.querySelectorAll('.queueRow').length===3&&!document.getElementById('queueNext').disabled");
console.log('PASS partial replacement validation and repeated article numbers keep separate requests');
await act(1,'Ouvrir');await until('photos.length===1');
await ev("window.confirm=()=>true;window.originalPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value,key){if(this.name==='jobs'&&String(key).startsWith('jobData:'))throw new DOMException('Full','QuotaExceededError');return originalPut.call(this,value,key)};document.getElementById('queueNext').click()");await until("!document.getElementById('queueNext').disabled");assert.equal(await ev('photos.length'),1);assert.equal(await ev('number()'),219);assert.equal(await ev("document.querySelectorAll('.queueRow').length"),3);await ev('IDBObjectStore.prototype.put=originalPut');console.log('PASS failed queue save retains current capture and number');
// OAuth callback mock and Drive semantics including server success followed by response loss.
await ev("IDBObjectStore.prototype.put=function(value,key){if(this.name==='jobs'&&(key==='queue'||String(key).startsWith('jobData:')))throw Error('An upload must not rewrite photo records');return oldQueuePut.apply(this,arguments)}");
await ev(String.raw`(async()=>{window.expectedPng=new Uint8Array(await (await fetch('./icon-192.png')).arrayBuffer());window.mockFiles={};window.mockDeleted=new Set();window.mockCount=0;window.mockLost=false;window.mockUnavailable=true;window.mockFailures=0;window.google={accounts:{oauth2:{initTokenClient:opts=>({requestAccessToken:()=>opts.callback({access_token:'test-only-token',expires_in:3600})})}}};window.originalFetch=fetch;window.fetch=async (url,opts={})=>{if(!String(url).startsWith('https://www.googleapis.com/'))return originalFetch(url,opts);const u=new URL(url),id=u.pathname.split('/').pop();const json=(o,status=200)=>new Response(JSON.stringify(o),{status,headers:{'Content-Type':'application/json'}});if(id==='destination')return json({id,mimeType:'application/vnd.google-apps.folder',capabilities:{canAddChildren:true}});if(id==='generateIds')return json({ids:Array.from({length:Number(u.searchParams.get('count'))},()=> 'mock-'+(++mockCount))});if(u.pathname==='/drive/v3/files'&&opts.method!=='POST'){const query=u.searchParams.get('q');return json({files:Object.values(mockFiles).filter(f=>!f.trashed&&f.mimeType==='application/vnd.google-apps.folder'&&query.includes(f.appProperties.lucie_request))});}if(opts.method==='POST'){let meta,size;if(u.pathname.startsWith('/upload/')){if(!(opts.body instanceof Uint8Array))throw new TypeError('Expected a byte-backed upload body');const b=new TextDecoder().decode(opts.body),parts=b.split('\r\n\r\n');meta=JSON.parse(parts[1].split('\r\n--')[0]);size=opts.body.byteLength;const headerLength=new TextEncoder().encode(parts[0]+'\r\n\r\n'+parts[1]+'\r\n\r\n').length;const boundary=opts.headers['Content-Type'].split('boundary=')[1];size-=headerLength+new TextEncoder().encode('\r\n--'+boundary+'--\r\n').length;if(meta.name.endsWith('.png')){const png=opts.body.subarray(headerLength,headerLength+size);if(png.length!==expectedPng.length||!png.every((byte,i)=>byte===expectedPng[i]))return json({},422);}}else meta=JSON.parse(opts.body);if(mockUnavailable&&meta.id==='mock-6'){mockFailures++;return json({},503)}if(mockFiles[meta.id]||mockDeleted.has(meta.id))return json({},409);mockFiles[meta.id]={...meta,size,trashed:false};if(size&&!mockLost){mockLost=true;throw Error('lost response')}return json({id:meta.id})}return mockFiles[id]?json(mockFiles[id]):json({},404)};document.getElementById('driveConnect').click();})()`);
await until("document.getElementById('driveState').textContent.includes('Connecté')");
await ev("window.blobArrayBuffer=Blob.prototype.arrayBuffer;window.fallbackReads=0;Blob.prototype.arrayBuffer=function(){if(this.type==='image/png'){fallbackReads++;return Promise.reject(new DOMException('File unavailable','NotReadableError'))}return blobArrayBuffer.call(this)}");await ev("document.getElementById('driveUpload').click()");await until("!document.getElementById('driveUpload').disabled");assert.ok(await ev("document.getElementById('transferStatus').textContent.includes('reprendre')"));assert.equal(await ev('mockFailures'),3);assert.match(await ev("document.getElementById('queueList').textContent"),/219-01-face\.png — Drive : erreur 503/);assert.equal(await ev('mockLost'),true);assert.equal(await ev("document.querySelectorAll('.queueRow[data-kind=sent]').length"),2);const generated=await ev('mockCount');
await ev("mockUnavailable=false;document.getElementById('driveUpload').click()");await until("!document.getElementById('driveUpload').disabled");assert.equal(await ev('mockCount'),generated);assert.equal(await ev("document.querySelectorAll('.queueRow[data-kind=sent]').length"),3);assert.equal(await ev("Object.values(mockFiles).filter(f=>f.name==='instructions.json').length"),2);
assert.equal(await ev("Object.values(mockFiles).filter(f=>f.mimeType==='application/vnd.google-apps.folder').length"),2);
const uploads=await ev("Object.values(mockFiles).filter(f=>f.size!==undefined)");
for(const id of new Set(uploads.map(f=>f.parents[0]))){
  const names=uploads.filter(f=>f.parents[0]===id).map(f=>f.name.slice(-4));
  assert.equal(names.at(-1),'json');assert.deepEqual(names.sort(),['.png','.txt','json']);
}
assert.ok(await ev(`(async()=>{const probe=new Blob([expectedPng],{type:'image/png'});const read=new Uint8Array(await LucieCore.readOriginalBytes(probe));return read.every((v,i)=>v===expectedPng[i])&&fallbackReads>0})()`));
await ev('Blob.prototype.arrayBuffer=blobArrayBuffer');
console.log('PASS recovered original bytes via FileReader when Blob.arrayBuffer failed');
console.log('PASS automatic retry after response loss, retry limit, manual resume and instructions uploaded last');
 
// Delete the remote folders while the original requests still show as sent locally.
await ev(`(async()=>{
  mockFiles['mock-1'].trashed=true;
  const {id,...copy}=mockFiles['mock-5'];
  mockFiles['active-copy']={...copy,id:'active-copy'};
  delete mockFiles['mock-5'];mockDeleted.add('mock-5');
})()`);
await ev("document.getElementById('driveUpload').click()");
await until("!document.getElementById('driveUpload').disabled");
assert.equal(await ev('mockCount'),generated+4);
assert.equal(await ev("document.querySelectorAll('.queueRow[data-kind=sent]').length"),2);
assert.match(await ev("document.getElementById('queueList').textContent"),/Un dossier Drive actif existe/);
assert.equal(await ev("mockFiles['mock-1'].trashed"),true);
await ev("delete mockFiles['active-copy'];document.getElementById('driveUpload').click()");
await until("!document.getElementById('driveUpload').disabled");
assert.equal(await ev('mockCount'),generated+8);
assert.equal(await ev("document.querySelectorAll('.queueRow[data-kind=sent]').length"),3);
assert.equal(await ev("Object.values(mockFiles).filter(f=>f.name==='instructions.json'&&mockFiles[f.parents[0]]&&!mockFiles[f.parents[0]].trashed).length"),2);
await ev("IDBObjectStore.prototype.put=oldQueuePut");
console.log('PASS grouped upload and recovery update metadata without rewriting photos');
const storage=await ev(`new Promise((resolve,reject)=>{
 const request=indexedDB.open('LucieStudioQueue',1);
 request.onsuccess=()=>{
   const db=request.result,tx=db.transaction('jobs','readonly'),store=tx.objectStore('jobs'),keys=store.getAllKeys(),state=store.get('queueState');
   state.onsuccess=()=>{
     const rows=state.result.rows.filter(row=>row.stored);
     const data=store.get('jobData:'+rows[0].id);
     data.onsuccess=()=>resolve({keys:keys.result,stored:rows.length,bytes:data.result.photos[0].original.bytes instanceof ArrayBuffer,originalSize:data.result.photos[0].original.bytes.byteLength});
   };
   tx.oncomplete=()=>db.close();tx.onerror=()=>reject(tx.error);
 };
 request.onerror=()=>reject(request.error);
})`);
assert.equal(storage.stored,2);
assert.equal(storage.bytes,true);
assert.ok(storage.originalSize>0);
assert.equal(storage.keys.filter(key=>String(key).startsWith('jobData:')).length,2);
console.log('PASS new requests store independent binary records without rewriting legacy photos');
await ev("studioNavigate('capture')");assert.equal(await ev('document.documentElement.scrollWidth<=window.innerWidth'),true);
const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(root,'.test-mobile.png'),Buffer.from(shot.data,'base64'));
const readStoredQueue=()=>ev(`new Promise((resolve,reject)=>{
  const db=indexedDB.open('LucieStudioQueue',1);
  db.onerror=()=>reject(db.error);
  db.onsuccess=()=>{
    const connection=db.result;
    const tx=connection.transaction('jobs','readonly'),store=tx.objectStore('jobs');
    const queue=store.get('queue'),state=store.get('queueState');
    tx.oncomplete=()=>{connection.close();resolve({jobs:queue.result?.map(({id,link})=>({id,link})),state:state.result?.rows.map(({id,link,selected})=>({id,link,selected}))})};
    tx.onerror=()=>reject(tx.error);
  };
})`);
const beforeOffline=await readStoredQueue(),sentFiles=await ev('mockFiles');
assert.equal(beforeOffline.state.filter(row=>row.link).length,3);
await until("navigator.serviceWorker.getRegistration().then(r=>!!r?.active)");
async function reloadQueue(){
  const previousOrigin=await ev('performance.timeOrigin');
  await send('Page.reload');
  await until(`performance.timeOrigin!==${previousOrigin}&&!!navigator.serviceWorker.controller&&!!window.draftReady&&document.querySelectorAll('.queueRow').length===3`);
}
await reloadQueue();
await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
await reloadQueue();
assert.equal(await ev("document.querySelector('.pill').textContent"),'v1.11.0');
assert.deepEqual(await readStoredQueue(),beforeOffline);
assert.equal(await ev("document.querySelectorAll('.queueRow[data-kind=sent]').length"),3);
assert.equal(await selectedCount(),2);
console.log('PASS offline application shell and persistent queue metadata after reload');assert.deepEqual(errors,[]);console.log('PASS no JavaScript runtime exceptions');
await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});upgrade=true;
await ev('navigator.serviceWorker.getRegistration().then(r=>r.update())');await until('navigator.serviceWorker.getRegistration().then(r=>!!r.waiting)');
assert.equal(await ev("document.querySelectorAll('.queueRow').length"),3);assert.equal(await ev('photos.length'),1);console.log('PASS update waits without reloading or deleting active capture/queue');
await ev("studioNavigate('queue');window.confirm=()=>false;document.getElementById('removeSent').click()");
await until("!document.getElementById('removeSent').disabled");
assert.equal(await ev("document.querySelectorAll('.queueRow').length"),3);
await ev("window.asked='';window.confirm=text=>{asked=text;return true};document.getElementById('removeSent').click()");
await until("!document.getElementById('removeSent').disabled&&document.getElementById('toast').textContent.includes('Rien n’a été supprimé')");
assert.equal(await ev("document.querySelectorAll('.queueRow').length"),3);
assert.equal(await ev('asked'),'');
console.log('PASS unreachable Drive: no sent article is cleaned from the device');
await ev('window.mockFiles='+JSON.stringify(sentFiles)+';window.fetch=async url=>{const id=new URL(url).pathname.split("/").pop();return new Response(JSON.stringify(id==="files"?{files:[]}:mockFiles[id]||{}),{status:id==="files"||mockFiles[id]?200:404})};document.getElementById("removeSent").click()');
await until("document.querySelectorAll('.queueRow').length===1&&!document.getElementById('removeSent').disabled");
assert.match(await ev('asked'),/Supprimer 2 demande.*1 envoi\(s\) non vérifié/);
// The v0.3 deposit has no file list: only an explicit removal, with a warning, deletes it.
await act(0,'Retirer');
await until("document.querySelectorAll('.queueRow').length===0");
assert.match(await ev('asked'),/non vérifiée\(s\) dans Drive/);
assert.equal(await ev('photos.length'),1);
assert.deepEqual(errors,[]);
console.log('PASS cancelling or confirming local cleanup preserves the current capture');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{clearTimeout(deadline);ws?.close();proc?.kill();await pwBrowser?.close();server.close()});
