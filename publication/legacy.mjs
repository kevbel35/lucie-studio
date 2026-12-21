// Old folders: source text first, archive second, explicit provisional sheet text last.
// This module never writes to Drive, and never claims the photos have been reviewed.
const string=v=>String(v??'').trim();
const clean=v=>string(v).replace(/^\uFEFF/,'').trim();
export const ARCHIVE_ID='11rbPQE6ICCArCAg-IiXNrnciPGQY2NNoZf7q6osF9hM';
export function parseArchive(text){
  const result=new Map();const blocks=String(text).replace(/\r\n?/g,'\n').split(/(?=^Article\s+\d+\s*:)/m);
  for(const block of blocks){const n=/^Article\s+(\d+)\s*:/.exec(block)?.[1];if(!n)continue;const match=/^Titre proposé\s*\n([\s\S]*?)\nDescription proposée\s*\n([\s\S]*)$/m.exec(block);if(!match)continue;const title=clean(match[1]),description=clean(match[2]);if(!title||!description)continue;const number=String(Number(n));if(result.has(number)){result.set(number,null);continue;}result.set(number,{title,description});}
  return result;
}
export function legacyManifest(entry,files,archive,txt={}){
  const row=entry?.meta||{}, number=string(entry?.number);if(!/^\d+$/.test(number))throw Error('Numéro de migration absent.');
  const prior=archive?.get?.(number),sheetTitle=[row.brand,row.item].map(clean).filter(Boolean).join(' — ');
  const sheetDescription=[clean(row.item),row.brand?'Marque : '+clean(row.brand):'',row.size?'Taille indiquée dans le suivi : '+clean(row.size):'',row.condition?'État indiqué dans le suivi : '+clean(row.condition):''].filter(Boolean).join('\n\n');
  const title=clean(txt.title)||prior?.title||sheetTitle||clean(entry.name).replace(/^Article\s+\d+\s*[—–-]?\s*/i,'');
  let description=clean(txt.description)||prior?.description||sheetDescription;
  if(!title||!description)throw Error('Aucun texte source exploitable. Prépare le titre et la description manuellement.');
  if(!/envoi\s+rapide/i.test(description))description+='\n\nEnvoi rapide et soigné ! 📦';
  if(!/#RefPerso\d+/i.test(description))description+='\n\n#RefPerso'+number;
  const photos=files.filter(f=>['image/jpeg','image/png','image/webp'].includes(f.mimeType)).map(f=>f.name).sort((a,b)=>a.localeCompare(b,'fr',{numeric:true,sensitivity:'base'}));
  const price=typeof row.price==='number'&&Number.isFinite(row.price)&&row.price>0&&row.price<=100000&&Math.abs(row.price*100-Math.round(row.price*100))<1e-6?row.price:null;
  const source=clean(txt.description)?'description.txt du dossier':prior?.description?'archive des republications du 6 décembre 2026':'données du tableau de suivi uniquement';
  return {schema_version:1,article_number:Number(number),title,description,price_eur:price,brand:clean(row.brand),size:clean(row.size),condition:clean(row.condition),category:clean(row.category),photos,preparation:{requires_review:true,warnings:[`Ancien dossier sans JSON : texte issu de ${source}. Vérifie toutes les informations, défauts, mesures et photos ; l’ordre des photos est proposé d’après leurs noms.`]}};
}
export async function readArchive(session,fetcher=fetch){
  if(!session?.token||session.expiresAt<=Date.now())return new Map();
  try{const u='https://www.googleapis.com/drive/v3/files/'+ARCHIVE_ID+'/export?mimeType=text%2Fplain';const r=await fetcher(u,{headers:{Authorization:'Bearer '+session.token},credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)});if(!r.ok)return new Map();const text=await r.text();return text.length<=1000000?parseArchive(text):new Map();}catch{return new Map();}
}
