// Small photos taken while a purchase is noted, only to recognise the article later. They are never listing photos:
// their own database on the phone, their own folder in Drive, away from what ChatGPT processes.
const FULL=900,QUALITY=.7,FOLDER='Lucie Studio - Photos repères',FOLDER_KEY='lucieReperes',DRIVE_FOLDER='application/vnd.google-apps.folder',PAUSE=6e4,LANES=3;
const waits=m=>m.gone||m.n!==null&&m.sent!==m.n;
export function createReperes({G,changed}){
  // One line per photo: { id, n, at, size, file, sent, gone }. « sent » is the number Drive knows, null before the first sending.
  const metas=new Map(),making=new Map(),urls=new Map(),fetching=new Map(),remote=new Map();
  let db=null;
  const storage=LucieCore.keepOpen(()=>new Promise((resolve,reject)=>{
    const r=indexedDB.open('LucieReperes',1);r.onupgradeneeded=()=>{r.result.createObjectStore('fiches',{keyPath:'id'});r.result.createObjectStore('images')};r.onsuccess=()=>resolve(db=r.result);r.onerror=()=>reject(r.error);
  }),()=>db);
  let listed=false,running=null,again=false,rest=0,folder=null,trouble='';
  const request=(mode,run)=>storage.use(db=>new Promise((resolve,reject)=>{
    const tx=db.transaction(['fiches','images'],mode);let value;
    tx.oncomplete=()=>resolve(value);tx.onerror=tx.onabort=()=>reject(tx.error);run(tx.objectStore('fiches'),tx.objectStore('images'),r=>{r.onsuccess=()=>{value=r.result}});
  }));
  const ready=storage.start().then(async()=>{
    const old=Date.now()-7*864e5;
    for(const m of await request('readonly',(s,i,take)=>take(s.getAll()))){
      // Taken for a purchase that was given up: nothing refers to it any more.
      if(m.n===null&&m.at<old)await request('readwrite',(s,i)=>{s.delete(m.id);i.delete(m.id)});else metas.set(m.id,m);
    }
    changed();
  });
  ready.catch(()=>{});
  const put=m=>request('readwrite',s=>s.put(m));
  const drop=id=>{metas.delete(id);return request('readwrite',(s,i)=>{s.delete(id);i.delete(id)})};
  const bytesOf=id=>request('readonly',(s,i,take)=>take(i.get(id)));
  const local=n=>{let best=null;for(const m of metas.values())if(m.n===n&&!m.gone&&(!best||m.at>best.at))best=m;return best};

  // ---- Taking one ----
  const input=document.createElement('input');Object.assign(input,{type:'file',accept:'image/*',className:'capture-input',tabIndex:-1});input.setAttribute('capture','environment');input.setAttribute('aria-label','Prendre une photo repère');document.body.append(input);
  // Must run inside the tap: iPhone refuses to open the camera later.
  function shoot(taken){input.value='';input.onchange=()=>{const f=input.files[0];if(f)taken(f)};input.click()}
  async function reduce(blob){
    const image=await bitmap(blob);
    try{const big=await shrink(image,FULL),tile=await shrink(big,360),full=await canvasBlob(big,'image/jpeg',QUALITY),small=await canvasBlob(tile,'image/jpeg',.75);big.width=tile.width=0;return {full:await full.arrayBuffer(),small:await small.arrayBuffer()}}finally{image.close?.()}
  }
  async function store(m,images){await request('readwrite',(s,i)=>{s.put(m);i.put(images,m.id)});metas.set(m.id,m)}
  // The identifier is known at once, so the photo follows its article even if « Noter » is tapped before it is ready.
  function add(file){
    const id=crypto.randomUUID();
    making.set(id,(async()=>{await ready;const images=await reduce(file);await store({id,n:null,at:Date.now(),size:images.full.byteLength,file:null,sent:null},images);return true})()
      .catch(()=>{toast('Cette photo n’a pas pu être gardée. Reprends-la.',true);return false}).finally(()=>{making.delete(id);changed()}));
    return id;
  }
  const settled=async id=>{await ready;await making.get(id);return metas.get(id)};
  async function removeMeta(m){
    if(!m)return;
    // What is, or may be, in Drive leaves it at the next connection.
    if(m.file){m.gone=true;await request('readwrite',(s,i)=>{s.put(m);i.delete(m.id)})}else await drop(m.id);
  }
  const guarded=run=>run().catch(()=>toast('La photo repère n’a pas pu être mise à jour.',true)).finally(()=>{changed();sync()});
  // The article has its number: the photo belongs to it, and replaces the former one.
  const assign=(id,n)=>guarded(async()=>{const m=await settled(id);if(!m)return;const old=[...metas.values()].filter(x=>x.n===n&&!x.gone&&x!==m);m.n=n;m.at=Date.now();await put(m);for(const x of old)await removeMeta(x)});
  const discard=id=>id?guarded(async()=>removeMeta(await settled(id))):undefined;
  // « before »: a purchase cancelled then noted again under the same number keeps its new photo.
  const remove=(n,before=Infinity)=>guarded(async()=>{await ready;if(remote.get(n)?.at<=before)remote.delete(n);for(const m of [...metas.values()])if(m.n===n&&!m.gone&&m.at<=before)await removeMeta(m)});
  const move=(from,to)=>guarded(async()=>{await ready;const m=local(from);if(m){m.n=to;m.at=Date.now();await put(m)}});

  // ---- Showing one ----
  async function urlOf(id,big=false){
    if(!id)return null;const key=id+(big?':g':':p');if(urls.has(key))return urls.get(key);
    try{if(!await settled(id))return null;const images=await bytesOf(id);if(!images)return null;if(!urls.has(key))urls.set(key,URL.createObjectURL(new Blob([big?images.full:images.small],{type:'image/jpeg'})));return urls.get(key)}catch{return null}
  }
  async function find(n){
    try{await ready}catch{return null}
    const m=local(n),far=remote.get(n);
    if(far&&(!m||far.at>m.at)&&G.valid()){const id=await bring(n,far);if(id)return id}
    return m?.id||null;
  }
  // On a new phone, a photo comes back from Drive when its article is shown, a few at a time.
  let lanes=0;const queue=[];
  const lane=async run=>{if(lanes>=LANES)await new Promise(go=>queue.push(go));else lanes++;try{return await run()}finally{const next=queue.shift();if(next)next();else lanes--}};
  function bring(n,far){
    if(!fetching.has(n))fetching.set(n,lane(async()=>{
      const full=await (await G.drive('drive/v3/files/'+encodeURIComponent(far.file)+'?alt=media',{raw:true})).arrayBuffer(),image=await bitmap(new Blob([full],{type:'image/jpeg'}));let small;
      try{small=await (await canvasBlob(await shrink(image,360),'image/jpeg',.75)).arrayBuffer()}finally{image.close?.()}
      const old=local(n);await store({id:far.id,n,at:far.at,size:full.byteLength,file:far.file,sent:n},{full,small});remote.delete(n);if(old)await removeMeta(old);return far.id;
    }).catch(()=>null).finally(()=>fetching.delete(n)));
    return fetching.get(n);
  }

  // ---- Drive ----
  const json=(method,body)=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const search=(q,fields,page)=>G.drive('drive/v3/files?'+new URLSearchParams({q,fields:'nextPageToken,files('+fields+')',pageSize:'1000',...(page?{pageToken:page}:{})}));
  const mark=(key,value)=>"trashed = false and appProperties has { key='"+key+"' and value='"+value+"' }";
  async function list(){
    let page;
    do{
      const found=await search(mark('lucie_repere','1'),'id,appProperties',page);page=found.nextPageToken;
      for(const f of found.files||[]){const p=f.appProperties||{},n=Number(p.lucie_n),at=Number(p.lucie_at)||0;if(n&&p.lucie_id&&!metas.has(p.lucie_id)&&!(remote.get(n)?.at>=at))remote.set(n,{id:p.lucie_id,file:f.id,at})}
    }while(page);
    listed=true;if(remote.size)changed();
  }
  async function openFolder(){
    let id='';try{id=localStorage.getItem(FOLDER_KEY)||''}catch{}
    if(id){const known=await G.drive('drive/v3/files/'+encodeURIComponent(id)+'?fields=id,trashed').catch(e=>{if(e.status===404)return null;throw e});if(known&&!known.trashed)return id}
    id=(await search(mark('lucie_dossier','reperes'),'id')).files?.[0]?.id
      ||(await G.drive('drive/v3/files?fields=id',json('POST',{name:FOLDER,mimeType:DRIVE_FOLDER,description:'Petites photos pour reconnaître les articles. Ne pas traiter, ne pas publier.',appProperties:{lucie_dossier:'reperes'}}))).id;
    try{localStorage.setItem(FOLDER_KEY,id)}catch{}return id;
  }
  const describe=(m,n)=>({name:'Repère '+String(n).padStart(4,'0')+'.jpg',appProperties:{lucie_repere:'1',lucie_id:m.id,lucie_n:String(n),lucie_at:String(m.at)}});
  async function send(m,n){
    const images=await bytesOf(m.id);if(!images)return drop(m.id);
    folder||=await openFolder();
    // The identifier is kept before sending: an answer lost on the way never makes a second file.
    if(!m.file){const {ids}=await G.drive('drive/v3/files/generateIds?count=1&space=drive&type=files');m.file=ids[0];await put(m)}
    const edge='lucie_'+crypto.randomUUID(),body=new Blob(['--'+edge+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify({id:m.file,parents:[folder],...describe(m,n)})+'\r\n--'+edge+'\r\nContent-Type: image/jpeg\r\n\r\n',images.full,'\r\n--'+edge+'--\r\n']);
    try{await G.drive('upload/drive/v3/files?uploadType=multipart&fields=id',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+edge},body:await body.arrayBuffer()})}catch(e){if(e.status!==409)throw e}
  }
  const change=(m,body)=>G.drive('drive/v3/files/'+encodeURIComponent(m.file)+'?fields=id',json('PATCH',body)).catch(e=>{if(e.status!==404)throw e});
  async function work(){
    await ready;const failed=new Set();folder=null;
    if(!listed)await list();
    for(let m;m=[...metas.values()].find(x=>waits(x)&&!failed.has(x.id));){
      try{
        if(m.gone){await change(m,{trashed:true});await drop(m.id);continue}
        const n=m.n;if(m.sent===null)await send(m,n);else await change(m,describe(m,n));
        if(metas.has(m.id)){m.sent=n;await put(m)}
      }catch(e){if(e.network||e.session||e.stop||e.throttled)throw e;failed.add(m.id);trouble=e.message}
    }
  }
  const pending=()=>[...metas.values()].filter(waits).length;
  function sync(now=false){
    if(running){again=true;return running}
    if(!G.valid()||navigator.onLine===false||!now&&Date.now()<rest||listed&&!pending())return Promise.resolve();
    trouble='';
    const alone=run=>navigator.locks?navigator.locks.request('lucie-reperes',run):run();
    // Nothing is lost on a failure: the photos stay here and leave later.
    return running=alone(work).catch(e=>{trouble=e.message}).finally(()=>{running=null;rest=trouble?Date.now()+PAUSE:0;changed();if(again){again=false;sync()}});
  }
  return {
    ready,shoot,add,assign,discard,remove,move,urlOf,find,sync,
    // What a drawn card depends on, to know when to draw it again.
    mark:n=>local(n)?.id||(remote.has(n)?'drive':''),has:id=>making.has(id)||metas.has(id),
    summary(){const kept=[...metas.values()].filter(m=>m.n!==null&&!m.gone);let link='';try{link=localStorage.getItem(FOLDER_KEY)||''}catch{}return {count:kept.length,size:kept.reduce((s,m)=>s+m.size,0),pending:kept.filter(waits).length,trouble,link:link&&'https://drive.google.com/drive/folders/'+encodeURIComponent(link)}}
  };
}
