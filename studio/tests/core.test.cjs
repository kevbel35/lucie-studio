const {test}=require('node:test');
const assert=require('node:assert/strict');
const C=require('../core.js');
test('Drive accepts empty, ID, folders URL and open?id; rejects lookalikes and file links',()=>{
  for(const s of ['abc_123','https://drive.google.com/drive/folders/abc_123?usp=sharing','https://drive.google.com/drive/u/0/folders/abc_123','https://drive.google.com/open?id=abc_123'])assert.equal(C.driveId(s),'abc_123');
  assert.equal(C.driveId(''),'root');
  for(const s of ['https://evil.test/folders/abc','https://drive.google.com.evil.test/folders/abc','https://drive.google.com/file/d/abc/view','http://drive.google.com/drive/folders/abc'])assert.throws(()=>C.driveId(s));
});
test('all four modes preserve originals and identify partial replacement',()=>{
  for(const mode of Object.keys(C.MODES)){const original=new Blob(['original'],{type:'image/heic'});const j={id:'request-1',n:219,createdAt:'2026-12-08T00:00:00Z',data:{fields:{processingMode:mode,processingNotes:'Photo 1 remplace la couverture'},photos:[{original,blob:new Blob(['converted']),role:'face',name:'IMG.HEIC'}]}};assert.equal(C.rawFiles(j)[0].blob,original);assert.equal(C.rawFiles(j)[0].name,'219-01-face.heic');const i=C.instructions(j);assert.equal(i.mode,mode);assert.equal(i.preserve_originals,true);assert.equal(i.photos[0].position,1);assert.equal(i.publish_to_vinted,false);}
  assert.throws(()=>C.validate('replace_partial','  '));assert.throws(()=>C.validate('unknown','test'));
});
test('legacy jobs default to new without changing image bytes',()=>{const blob=new Blob(['abc'],{type:'image/jpeg'});const j={data:{fields:{},photos:[{blob,role:'face'}]},n:1};assert.equal(C.modeOf(j),'new');assert.equal(C.rawFiles(j)[0].blob,blob)});
