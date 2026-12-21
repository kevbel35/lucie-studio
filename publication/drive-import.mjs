import {MAX_PHOTOS, MAX_PHOTO_BYTES, MAX_TOTAL_PHOTO_BYTES, validateRecord} from './core.mjs';

// Only reads the folder explicitly selected by the user. No network or Drive token.
export async function importArticleFolder(files, toDataURL) {
  files=Array.from(files);
  const manifests=files.filter(f=>f.name==='annonce.json');
  if(manifests.length!==1)throw new Error('Choisis le dossier d’un seul article contenant annonce.json.');
  const manifest=manifests[0];
  if(manifest.size>1024*1024)throw new Error('annonce.json dépasse 1 Mo.');
  const data=JSON.parse((await manifest.text()).replace(/^\uFEFF/,''));
  if(data.schema_version!==1)throw new Error('Version de fiche Drive non reconnue.');
  if(typeof data.title!=='string'||!data.title.trim()||typeof data.description!=='string'||!data.description.trim())throw new Error('Titre ou description manquant dans annonce.json.');
  if(!Array.isArray(data.photos)||!data.photos.length||data.photos.length>MAX_PHOTOS)throw new Error('La fiche doit lister de 1 à 20 photos contrôlées. Aucun import de photos non validées.');
  if(data.price_eur!==null && (typeof data.price_eur!=='number'||!Number.isFinite(data.price_eur)||data.price_eur<=0||data.price_eur>100000||Math.abs(data.price_eur*100-Math.round(data.price_eur*100))>1e-6))throw new Error('Prix invalide dans annonce.json (nombre positif ou null).');
  const folder=String(manifest.webkitRelativePath||manifest.name).replace(/[^/]+$/,'');
  const selected=new Map(files.map(f=>[String(f.webkitRelativePath||f.name),f]));
  const names=new Set(), ordered=[];
  let total=0;
  for(const name of data.photos){
    if(typeof name!=='string'||!name||name.includes('/')||name.includes('\\')||name==='.'||name==='..'||names.has(name))throw new Error('Nom de photo invalide ou dupliqué.');
    names.add(name);
    const file=selected.get(folder+name);
    if(!file)throw new Error('Photo manquante : '+name);
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size<=0||file.size>MAX_PHOTO_BYTES)throw new Error('Photo non prise en charge : '+name+' (JPG/PNG/WebP, 12 Mo maximum).');
    total+=file.size;if(total>MAX_TOTAL_PHOTO_BYTES)throw new Error('24 Mo maximum de photos par article.');
    ordered.push(file);
  }
  // Validate metadata and all file references before reading image bytes.
  const details={};
  for(const [key,value] of Object.entries({categoryPath:Array.isArray(data.category_path)?data.category_path.join(" > "):data.category_path,package:data.package,brand:data.brand,size:data.size,condition:data.condition,category:data.category,material:data.material,color:data.color}))if(typeof value==='string')details[key]=value;
  const record=validateRecord({article:String(data.article_number??''),title:data.title,description:data.description,price:data.price_eur===null?'':data.price_eur.toFixed(2),details,photos:[],status:'À préparer',reviewRequired:data.preparation?.requires_review===true,reviewNote:Array.isArray(data.preparation?.warnings)?data.preparation.warnings.filter(x=>typeof x==='string').join(' '):''});
  record.photos=[];
  for(const f of ordered)record.photos.push({name:f.name,data:await toDataURL(f)});
  return validateRecord(record);
}
