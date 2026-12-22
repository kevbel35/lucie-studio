'use strict';
// CRC32 des fichiers du ZIP, hors du fil de l’écran.
const TABLE=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
self.onmessage=({data})=>{
  const bytes=new Uint8Array(data.bytes);let c=0xffffffff;
  for(let i=0;i<bytes.length;i++)c=TABLE[(c^bytes[i])&255]^(c>>>8);
  self.postMessage({id:data.id,crc:(c^0xffffffff)>>>0});
};
