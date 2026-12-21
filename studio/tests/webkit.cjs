// Integration regression on WebKit, the engine used by Safari.
const {webkit,chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const articleCount=Number(process.env.LUCIE_BATCH_ARTICLES||4);
assert.ok(Number.isInteger(articleCount)&&articleCount>=1&&articleCount<=100,'LUCIE_BATCH_ARTICLES must be between 1 and 100');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webmanifest':'application/manifest+json','.png':'image/png'};
const server=http.createServer((req,res)=>{
  const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/\/$/,'/index.html'));
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return}
  fs.readFile(file,(error,bytes)=>{res.writeHead(error?404:200,{'Content-Type':mime[path.extname(file)]||'text/plain'});res.end(error?'Missing':bytes)});
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const engine=process.env.LUCIE_BROWSER==='chromium'?chromium:webkit;
  const browser=await engine.launch({timeout:20000,...(engine===chromium?{executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:process.env.LUCIE_SOFTWARE_RENDERING==='1'?['--disable-gpu','--in-process-gpu']:[]}:{} )});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true});
    const origin='http://localhost:'+server.address().port;
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin+'/');
    await page.evaluate(()=>window.draftReady);
    await page.waitForFunction(()=>document.querySelector('#queueCount').textContent.includes('0 demande'));
    for(let n=301;n<301+articleCount;n++){
      await page.evaluate(async n=>{
        set('article',n);
        const data=await (await fetch('./icon-192.png')).arrayBuffer();
        await addFiles(Array.from({length:6},(_,i)=>new File([data],i+'.png',{type:'image/png'})));
        document.querySelector('#queueNext').click();
      },n);
      await page.waitForFunction(n=>number()===n+1&&!document.querySelector('#queueNext').disabled,n);
    }
    await page.reload();
    await page.evaluate(()=>window.draftReady);
    await page.waitForFunction(count=>document.querySelectorAll('.queueRow').length===count,articleCount);
    await page.evaluate(async()=>{
      const originalFetch=fetch;
      const png=new Uint8Array(await (await originalFetch('./icon-192.png')).arrayBuffer());
      let count=0;
      const files={};
      window.sentFiles=files;
      window.google={accounts:{oauth2:{initTokenClient:opts=>({requestAccessToken:()=>opts.callback({access_token:'test',expires_in:3600})})}}};
      set('oauthClient','mock.apps.googleusercontent.com');set('driveParent','destination');
      window.fetch=async(url,opts={})=>{
        if(!String(url).startsWith('https://www.googleapis.com/'))return originalFetch(url,opts);
        const u=new URL(url),id=u.pathname.split('/').pop();
        const json=(o,status=200)=>new Response(JSON.stringify(o),{status,headers:{'Content-Type':'application/json'}});
        if(id==='destination')return json({id,mimeType:'application/vnd.google-apps.folder',capabilities:{canAddChildren:true}});
        if(id==='generateIds')return json({ids:Array.from({length:Number(u.searchParams.get('count'))},()=> 'mock-'+(++count))});
        if(id==='files'&&opts.method!=='POST')return json({files:Object.values(files).filter(f=>u.searchParams.get('q').startsWith("'"+f.parents[0]+"'"))});
        if(opts.method==='POST'){
          let meta,size;
          if(opts.body instanceof Uint8Array){
            const decoded=new TextDecoder().decode(opts.body);
            const parts=decoded.split('\r\n\r\n');
            meta=JSON.parse(parts[1].split('\r\n--')[0]);
            const headerLength=new TextEncoder().encode(parts[0]+'\r\n\r\n'+parts[1]+'\r\n\r\n').length;
            const boundary=opts.headers['Content-Type'].split('boundary=')[1];
            size=opts.body.byteLength-headerLength-new TextEncoder().encode('\r\n--'+boundary+'--\r\n').length;
            if(meta.name.endsWith('.png')){
              const actual=opts.body.subarray(headerLength,headerLength+size);
              if(actual.length!==png.length||!actual.every((byte,i)=>byte===png[i]))return json({},422);
            }
          }else meta=JSON.parse(opts.body);
          if(files[meta.id])return json({},409);
          files[meta.id]={...meta,size,trashed:false};
          return json({id:meta.id});
        }
        return files[id]?json(files[id]):json({},404);
      };
      const put=IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put=function(value,key){if(this.name==='jobs'&&(key==='queue'||String(key).startsWith('jobData:')))throw Error('Unexpected original rewrite');return put.apply(this,arguments)};
      const read=Blob.prototype.arrayBuffer;
      Blob.prototype.arrayBuffer=function(){if(this.type==='image/png')return Promise.reject(Error('Simulated inaccessible Blob'));return read.call(this)};
      document.querySelector('#driveConnect').click();
    });
    await page.waitForFunction(()=>document.querySelector('#driveState').textContent.includes('Connecté'));
    await page.evaluate(()=>document.querySelector('#driveUpload').click());
    await page.waitForFunction(()=>!document.querySelector('#driveUpload').disabled,{},{timeout:60000});
    assert.equal(await page.locator('.queueRow a').count(),articleCount);
    assert.equal(await page.evaluate(()=>Object.values(sentFiles).filter(f=>f.name.endsWith('.png')).length),articleCount*6);
    assert.equal(await page.evaluate(()=>Object.values(sentFiles).filter(f=>f.name==='instructions.json').length),articleCount);
    console.log('PASS '+(engine===webkit?'WebKit':'Chromium')+': '+articleCount+' requests, '+articleCount*6+' original photos, exact bytes after reload and no rewrite of photo records');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>server.close());
