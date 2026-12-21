export const MAX_PHOTOS = 20;
export const MAX_PHOTO_BYTES = 12 * 1024 * 1024;
export const MAX_TOTAL_PHOTO_BYTES = 24 * 1024 * 1024;
export function vintedURL(value, editOnly = false) {
  try { const u = new URL(value); return u.protocol === 'https:' && u.hostname === 'www.vinted.fr' &&
    (editOnly ? /^\/items\/\d+(?:-[^/]+)?\/edit\/?$/.test(u.pathname) : /^\/items\/(?:new|\d+(?:-[^/]+)?(?:\/edit)?)\/?$/.test(u.pathname)) && !u.username && !u.password; } catch { return false; }
}
export function imageURL(value) {
  try { const u = new URL(value); return u.protocol === 'https:' && /^images\d*\.vinted\.net$/.test(u.hostname) && !u.username && !u.password; } catch { return false; }
}
export function driveURL(value) {
  try { const u = new URL(value); return u.protocol === 'https:' && u.hostname === 'drive.google.com' && !u.username && !u.password; } catch { return false; }
}
export function cleanText(text) { return String(text).replace(/\r\n?/g, '\n').split('\n').map(l=>l.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim(); }
export function priceNumber(value) {
  const s = String(value ?? '').replace(/[€\s\u00a0\u202f]/g, '').replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(s) || Number(s) <= 0 || Number(s)>100000) throw new Error('Prix invalide. Saisis un montant positif avec deux décimales au maximum.');
  return Number(s).toFixed(2);
}
// CSV exports Google Sheets : guillemets, retours à la ligne et séparateurs FR.
export function parseCSV(text) {
  text=String(text).replace(/^\uFEFF/, '');
  const line=text.split(/\r?\n/,1)[0];
  const counts = [',',';','\t'].map(c=>[c, [...line].filter(x=>x===c).length]).sort((a,b)=>b[1]-a[1]);
  const sep=counts[0][0], rows=[]; let row=[], cell='', quoted=false;
  for(let i=0;i<text.length;i++) {
    const c=text[i];
    if(c==='"') { if(quoted && text[i+1]==='"') {cell+='"';i++;} else if(quoted || cell==='') quoted=!quoted; else cell+=c; }
    else if(c===sep && !quoted) {row.push(cell);cell='';}
    else if((c==='\n'||c==='\r')&&!quoted) {if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(Boolean))rows.push(row);row=[];cell='';}
    else cell+=c;
  }
  if(quoted)throw new Error('CSV incomplet : guillemet non fermé.');
  row.push(cell);if(row.some(Boolean))rows.push(row);return rows;
}
export function fromCSV(text) {
  const rows=parseCSV(text), hi=rows.findIndex(r=>r.includes('Titre à relire') && r.includes('Description à relire'));
  if(hi<0)throw new Error('Exporte l’onglet « Préparation republication » en CSV, puis importe-le ici.');
  const h=rows[hi], val=(r,k)=>r[h.indexOf(k)]||'';
  return rows.slice(hi+1).filter(r=>val(r,'N°') && val(r,'Titre à relire') && !['TRUE','VRAI'].includes(val(r,'Clôturé').toUpperCase()) && (!val(r,'Plateforme')||val(r,'Plateforme')==='Vinted')).map(r=>({
    article:val(r,'N°'), title:val(r,'Titre à relire'),description:val(r,'Description à relire'),price:val(r,'Prix (€)'),
    source:vintedURL(val(r,'Ancienne annonce'))?val(r,'Ancienne annonce'):'',
    drive:driveURL(val(r,'Photos Drive'))?val(r,'Photos Drive'):'', details:{}, photos:[], status:'À préparer'
  }));
}
export function validateRecord(r) {
  if(!r || typeof r!=='object' || typeof r.title!=='string' || !r.title.trim() || r.title.length>500 || typeof r.description!=='string' || r.description.length>20000) throw new Error('Fiche invalide : titre ou description.');
  if(!Array.isArray(r.photos)||r.photos.length>MAX_PHOTOS)throw new Error('Photos invalides (20 maximum).');
  let total=0;
  const photos=r.photos.map((p,i)=>{
    if(typeof p.data!=='string'||!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p.data)||p.data.length>MAX_PHOTO_BYTES*1.38)throw new Error('Photo '+(i+1)+' invalide ou trop volumineuse.');
    total+=Math.ceil(p.data.split(',')[1].length*3/4);
    if(total>MAX_TOTAL_PHOTO_BYTES)throw new Error('Photos trop volumineuses : 24 Mo maximum par fiche.');
    return {data:p.data,name:'photo-'+(i+1)+'.'+(p.data.startsWith('data:image/png')?'png':p.data.startsWith('data:image/webp')?'webp':'jpg')};
  });
  const details={};for(const k of ['categoryPath','category','brand','size','condition','color','material','package'])if(typeof r.details?.[k]==='string')details[k]=r.details[k].slice(0,500);
  return {stockTracked:r.stockTracked===true,reviewRequired:r.reviewRequired===true,reviewNote:typeof r.reviewNote==='string'?r.reviewNote.slice(0,2000):'',article:String(r.article||'').slice(0,40),title:r.title,description:r.description,price:String(r.price||''),source:vintedURL(r.source)?r.source:'',drive:driveURL(r.drive)?r.drive:'',details,photos,status:['À préparer','Prérempli','Publié manuellement'].includes(r.status)?r.status:'À préparer'};
}
