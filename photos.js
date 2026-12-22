'use strict';
// Photos of the capture: small previews, grid, import, order and ZIP.
// Loaded before the inline script of index.html, whose helpers ($, E, photos, busy…) are read when a function runs.

// ---- Previews: one decode per photo gives the tile of the grid and the thumbnail of the queue ----
const TILE=360,THUMB=180,previews=new WeakMap();
let previewTail=Promise.resolve();
async function shrink(source,max){
  const w=source.width||source.naturalWidth,h=source.height||source.naturalHeight,scale=Math.min(1,max/Math.max(w,h)),c=E('canvas');
  c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));
  const ctx=c.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(source,0,0,c.width,c.height);return c;
}
async function makePreview(image){
  const tile=await shrink(image,TILE),small=await shrink(tile,THUMB);
  const [tileBlob,smallBlob]=await Promise.all([canvasBlob(tile,'image/jpeg',.82),canvasBlob(small,'image/jpeg',.78)]);
  tile.width=small.width=0;return {tile:tileBlob,small:smallBlob};
}
// Previews of an old draft are made one after the other, so that the screen stays free.
function previewOf(blob){
  if(!previews.has(blob)){
    const made=previewTail.then(async()=>{const im=await bitmap(blob);try{return await makePreview(im)}finally{im.close?.()}});
    previewTail=made.catch(()=>{});previews.set(blob,made);made.catch(()=>previews.delete(blob));
  }
  return previews.get(blob);
}
window.previewOf=previewOf;

// ---- Grid: a card is kept as long as its photo, and only what changed is redrawn ----
const cards=new Map();
let importing=[];
const advancedTools=()=>document.body.classList.contains('advanced-capture');
function photoCard(p){
  const card=E('article'),area=E('div'),img=E('img'),tag=E('span');
  card.className='photo';card.photo=p;area.className='image';tag.className='tile-label';
  img.alt='';img.draggable=false;img.tabIndex=0;img.setAttribute('role','button');img.title='Voir en grand';
  img.onclick=()=>{if(card.moved){card.moved=false;return}window.openViewer?.(p)};
  img.onkeydown=e=>{
    if(e.key==='Enter'||e.key===' '){e.preventDefault();window.openViewer?.(p);return}
    const d={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[e.key];
    if(d&&(e.altKey||e.ctrlKey)){e.preventDefault();move(photos.indexOf(p),d);card.view.img.focus()}
  };
  area.append(img,tag);card.append(area);card.view={img,tag};holdToMove(card,p);return card;
}
function dropCard(p,card){if(card.url)URL.revokeObjectURL(card.url);card.remove();cards.delete(p)}
function showPreview(p,card){
  if(card.blob===p.blob)return;
  const blob=card.blob=p.blob;card.classList.add('loading');
  previewOf(blob).then(({tile})=>tile,()=>blob).then(source=>{
    if(cards.get(p)!==card||card.blob!==blob)return;
    if(card.url)URL.revokeObjectURL(card.url);
    card.view.img.src=card.url=URL.createObjectURL(source);card.classList.remove('loading');
  });
}
// Retouching, replacing and going back to the original: only in the photo tools of the settings.
function toolsFor(p,i){
  const inside=E('div'),actions=E('div'),small=E('small'),locked=busy;inside.className='inside';actions.className='tools';
  actions.append(button('Avancer','Déplacer à gauche',()=>move(photos.indexOf(p),-1),locked||i===0),button('Reculer','Déplacer à droite',()=>move(photos.indexOf(p),1),locked||i===photos.length-1),
    button('Tourner','Tourner de 90°',()=>rotate(p),locked),button('Supprimer','Supprimer la photo',()=>removePhoto(p),locked),
    button('Retoucher','Retouche locale du fond',()=>openEditor(p),locked),button('Remplacer','Remplacer par une photo retouchée',()=>{replaceId=p.id;$('replacement').click()},locked),
    button('Original','Revenir à l’original',()=>{revoke(p);p.blob=p.original;p.rotation=0;touchPhotos()},locked||p.blob===p.original));
  small.textContent=nameFor(p,i)+' · '+fmt(p.blob.size);inside.append(actions,small);return inside;
}
function renderPhotos(){
  const box=$('photos'),kept=new Set(photos),advanced=advancedTools();
  for(const [p,card] of cards)if(!kept.has(p))dropCard(p,card);
  photos.forEach((p,i)=>{
    let card=cards.get(p);if(!card)cards.set(p,card=photoCard(p));
    if(box.children[i]!==card)box.insertBefore(card,box.children[i]||null);
    const cover=i===0,text=cover?'Couverture':freeMode()?String(i+1):labels[p.role];
    if(card.view.tag.textContent!==text)card.view.tag.textContent=text;
    card.classList.toggle('cover',cover);card.view.img.alt=`Photo ${i+1} : ${labels[p.role]}`;
    showPreview(p,card);
    card.querySelector('.inside')?.remove();if(advanced)card.append(toolsFor(p,i));
  });
  for(const extra of [...box.children].slice(photos.length))if(!extra.classList.contains('waiting')&&extra.id!=='galleryTile')extra.remove();
  $('galleryTile').hidden=photos.length+importing.length>=MAX;box.append(...importing,$('galleryTile'));
}
// Hold a photo, then slide it to its place. A short move still scrolls the page.
const HOLD=320;
function holdToMove(card,photo){
  let timer=null,held=false,start=null;
  const order=()=>[...$('photos').children].map(c=>c.photo).filter(Boolean);
  const release=()=>{clearTimeout(timer);timer=null;start=null};
  const finish=cancelled=>{
    if(!held)return release();
    held=false;release();card.classList.remove('dragging');document.body.classList.remove('moving-photo');
    const next=order();
    // Photos can only change place: never drop one that was added or removed meanwhile.
    if(!cancelled&&next.length===photos.length&&next.every(p=>photos.includes(p))&&next.some((p,i)=>p!==photos[i])){photos=next;touchPhotos()}else renderPhotos();
  };
  card.addEventListener('pointerdown',e=>{
    if(e.button||busy&&!importing.length||e.target.closest('.inside'))return;
    card.moved=false;start={x:e.clientX,y:e.clientY,id:e.pointerId};
    timer=setTimeout(()=>{held=true;card.moved=true;try{card.setPointerCapture(start.id)}catch{}card.classList.add('dragging');document.body.classList.add('moving-photo');navigator.vibrate?.(12)},HOLD);
  });
  card.addEventListener('pointermove',e=>{
    if(!start)return;
    if(!held){if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>9)release();return}
    if(e.clientY<110)window.scrollBy(0,-14);else if(e.clientY>innerHeight-190)window.scrollBy(0,14);
    const over=document.elementFromPoint(e.clientX,e.clientY)?.closest('#photos .photo');
    if(!over||over===card)return;
    // Move the neighbours, not the held card: moving it would end the finger capture.
    const forward=card.compareDocumentPosition(over)&Node.DOCUMENT_POSITION_FOLLOWING;
    if(forward)while(card.previousElementSibling!==over)card.before(card.nextElementSibling);
    else while(card.nextElementSibling!==over)card.after(card.previousElementSibling);
  });
  // Without this, iPhone scrolls the page instead of moving the held photo.
  card.addEventListener('touchmove',e=>{if(held)e.preventDefault()},{passive:false});
  card.addEventListener('contextmenu',e=>{if(start||held)e.preventDefault()});
  card.addEventListener('pointerup',()=>finish(false));card.addEventListener('pointercancel',()=>finish(true));
}

// ---- Import: a place for each photo at once, two decodes at a time, always in the order chosen ----
let importTail=Promise.resolve();
window.photosReady=()=>importTail;
function addFiles(files){
  const input=Array.from(files);if(!input.length)return Promise.resolve();
  if(busy&&!importing.length)return Promise.resolve();
  const usable=[];let skipped=0,room=MAX-photos.length-importing.length;
  for(const f of input)if(room>0&&canImport(f)&&f.size)usable.push(f),room--;else skipped++;
  const places=usable.map(()=>{const w=E('div');w.className='photo waiting';w.setAttribute('role','img');w.setAttribute('aria-label','Photo en cours de lecture');return w});
  importing.push(...places);busy=true;renderPhotos();refresh();
  return importTail=importTail.catch(()=>{}).then(()=>importFiles(usable,places,skipped));
}
async function readPhoto(f){
  const type=f.type||(/\.png$/i.test(f.name)?'image/png':/\.webp$/i.test(f.name)?'image/webp':fileOK(f)?'image/jpeg':'');
  const original=new Blob([await LucieCore.readOriginalBytes(f)],{type});
  const im=await bitmap(original);let preview;
  try{preview=await makePreview(im).catch(()=>null)}finally{im.close?.()}
  const blob=fileOK(f)?original:await transform(original,{quality:.96});
  if(preview)previews.set(blob,Promise.resolve(preview));
  return {name:f.name,original,blob,rotation:0,url:null};
}
async function importFiles(files,places,skipped){
  try{
    // The saved draft must be back before anything is added to it.
    await window.draftReady;
    const reads=[];
    for(let i=0;i<files.length;i++){
      for(let k=i;k<Math.min(files.length,i+2);k++)reads[k]||=readPhoto(files[k]).catch(()=>null);
      const read=await reads[i];reads[i]=null;
      importing.splice(importing.indexOf(places[i]),1);places[i].remove();
      if(read&&photos.length<MAX)photos.push({id:++lastId,...read,role:autoRole(photos.length)});else skipped++;
      renderPhotos();$('photoCount').textContent=photos.length+' / '+MAX;
    }
  }finally{
    for(const place of places){const at=importing.indexOf(place);if(at>=0)importing.splice(at,1);place.remove()}
    busy=importing.length>0;touchPhotos();
  }
  // Announce the photos only once they are committed to IndexedDB.
  if(!await persist())toast('Photos non enregistrées sur cet appareil. Garde Lucie ouverte et exporte-les.',true);
  else if(skipped)toast(`${skipped} fichier(s) ignoré(s) : format, limite de ${MAX} photos ou image illisible.`,true);
}

// ---- ZIP store format, CRC32, UTF-8 filenames. No dependencies or network ----
// Files are read one by one; their checksum is computed by a worker and nothing is kept in the page's memory.
let zipWorker=null,zipAsk=0;const zipAnswers=new Map();
const crcTable=()=>crcTable.kept||=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
function crcHere(bytes){const table=crcTable();let c=0xffffffff;for(const b of bytes)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0}
function crcOf(bytes){
  if(typeof Worker!=='function')return Promise.resolve(crcHere(bytes));
  if(!zipWorker){
    zipWorker=new Worker('./zip-worker.js');
    zipWorker.onmessage=({data})=>{zipAnswers.get(data.id)?.ok(data.crc);zipAnswers.delete(data.id)};
    zipWorker.onerror=()=>{for(const {no} of zipAnswers.values())no(Error('worker'));zipAnswers.clear();zipWorker=null};
  }
  return new Promise((ok,no)=>{const id=++zipAsk;zipAnswers.set(id,{ok,no});zipWorker.postMessage({id,bytes:bytes.buffer})}).catch(()=>crcHere(bytes));
}
function bytesHeader(n,fn){const a=new Uint8Array(n),v=new DataView(a.buffer);fn(v);return a}
async function makeZip(files){
  const local=[],central=[];let off=0,cs=0,count=0;
  for await(const f of files){
    const n=enc.encode(f.name),a=new Uint8Array(await LucieCore.readOriginalBytes(f.blob)),c=await crcOf(a),size=a.length;
    const h=bytesHeader(30,v=>{v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint32(14,c,true);v.setUint32(18,size,true);v.setUint32(22,size,true);v.setUint16(26,n.length,true)});
    const ch=bytesHeader(46,v=>{v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint16(8,0x800,true);v.setUint32(16,c,true);v.setUint32(20,size,true);v.setUint32(24,size,true);v.setUint16(28,n.length,true);v.setUint32(42,off,true)});
    local.push(new Blob([h,n,a]));central.push(ch,n);off+=h.length+n.length+size;cs+=ch.length+n.length;count++;
    if(off>0xf0000000)throw Error('Trop de photos pour un seul ZIP : sélectionne moins d’articles.');
  }
  const end=bytesHeader(22,v=>{v.setUint32(0,0x06054b50,true);v.setUint16(8,count,true);v.setUint16(10,count,true);v.setUint32(12,cs,true);v.setUint32(16,off,true)});
  return new Blob([...local,...central,end],{type:'application/zip'});
}
