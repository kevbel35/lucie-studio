// Petites variations du texte d’une annonce republiée, sans IA et sans réseau.
// Seules des tournures connues changent. Taille, marque, état, défauts, matière et mesures sont comparés avant et après :
// au moindre écart, le texte d’origine est rendu tel quel.
const M='Jean Pantalon Chino Manteau Blouson Blazer Gilet Pull T-shirt Sweat Coupe-vent Bonnet Lot Portefeuille Réveil Mitigeur Maillot Short Polo Débardeur Top Sac Jogging Legging Cardigan Trench Bermuda Costume Foulard Pyjama Jouet Livre Jeu Imperméable Ensemble'.split(' ');
const F='Veste Chemise Combinaison Doudoune Parka Figurine Robe Jupe Casquette Ceinture Écharpe Salopette Tunique Cravate Montre Peluche'.split(' ');
const P='Chaussures Baskets Bottes Bottines Sandales Mocassins Gants Lunettes'.split(' ');
const NOUNS=new Map([...M.map(n=>[n,['un',/^[AEIOUÉ]/.test(n)?'cet':'ce']]),...F.map(n=>[n,['une','cette']]),...P.map(n=>[n,['des','ces']])].map(([n,a])=>[n.toLowerCase(),a]));
const CLOSING=['Envoi rapide et soigné ! 📦','Envoi soigné et rapide ! 📦','Envoi rapide, colis soigné ! 📦','Colis soigné et envoi rapide ! 📦'];
const POINT=['À savoir :','À noter :','À signaler :'];
const PHOTO=[', voir photo',', à voir en photo',', voir les photos'];
const upper=s=>s[0].toUpperCase()+s.slice(1),lower=s=>s[0].toLowerCase()+s.slice(1);
const other=(forms,now,random)=>{const left=forms.filter(f=>f!==now);return left[Math.floor(random()*left.length)]??now;};

function opening(s,random){
 const bare=s.replace(/^(?:Je vends (?:ce|cet|cette|ces)|Voici (?:un|une|des)) (?=\p{L})/u,''),noun=bare.match(/^[\p{L}-]+/u)?.[0].toLowerCase(),words=NOUNS.get(noun);
 return words?other([upper(bare),`Voici ${words[0]} ${lower(bare)}`,`Je vends ${words[1]} ${lower(bare)}`],s,random):s;
}
const STATE=/^(?:(?:Article )?en )?((?:très bon|bon) état(?: général)?|état satisfaisant)\.$/i;
const SIZE=/^(?:C’est une taille|Taille(?: :)?) ((?!.*indiqu)[A-Z0-9][^:;.]*)\.$/;
function sentence(s,random){
 let m=s.match(STATE);if(m){const x=m[1].toLowerCase();return other([upper(x)+'.',`En ${x}.`,`Article en ${x}.`],s,random);}
 if((m=s.match(SIZE)))return other([`Taille ${m[1]}.`,`Taille : ${m[1]}.`,...(/^[\w -]{1,9}$/.test(m[1])?[`C’est une taille ${m[1]}.`]:[])],s,random);
 if((m=s.match(/^Pointure(?: :)? (.+)\.$/)))return other([`Pointure ${m[1]}.`,`Pointure : ${m[1]}.`],s,random);
 const point=POINT.find(p=>s.startsWith(p));if(point)s=other(POINT,point,random)+s.slice(point.length);
 const seen=s.match(/, (?:voir photos?|à voir en photo|voir les photos)(?=\.$)/);
 if(seen)return s.slice(0,seen.index)+other(PHOTO,seen[0].replace(/photos$/,x=>seen[0].includes('les')?x:'photo'),random)+'.';
 if((m=s.match(/^(.+?)(?: (?:à voir )?en photo| à voir sur les photos|, à voir sur les photos| sur les photos)\.$/))){
  // « est visible en photo » et « voir mesures en photo » ont déjà leur verbe.
  const plain=!/\b(?:visibles?|voir|est|mesurée?s?)\b|[:.\d]/i.test(m[1]);
  return other(plain?[`${m[1]} en photo.`,`${m[1]} à voir en photo.`,`${m[1]} à voir sur les photos.`]:[`${m[1]} en photo.`,`${m[1]} sur les photos.`],s,random);
 }
 return s;
}
// Coupe aux phrases, pas après « Dr. », « Dn. » ou un sigle.
const split=line=>line.split(/(?<=[.!?])(?<!\b(?:Dr|Dn|St|Mr|Mme|Réf|Ref)\.|[A-Z]\.[A-Z]\.)(\s+)(?=[\p{Lu}\d#])/u);

const NEUTRAL=new Set('je vends ce cet cette ces voici un une des en article c est à a voir sur les photo photos savoir noter signaler'.split(' '));
// Tout ce qui n’est pas une tournure : nombres, mesures, mots, mots-dièse. Une « photo » en plus ou en moins ne change aucun fait.
export function facts(text){
 const body=String(text).split('\n').filter(l=>!CLOSING.includes(l.trim())).join('\n').toLowerCase();
 return (body.match(/#[\p{L}\d_]+|\d+(?:[.,]\d+)*|[\p{L}]+|[%€/+]/gu)||[]).filter(w=>!NEUTRAL.has(w)).sort().join('|');
}
function varyDescription(text,random){
 let first=true;const parts=[];
 text.split(/(\n)/).forEach(line=>{
  if(line==='\n'||!line.trim()){parts.push({text:line,changed:false});return;}
  if(CLOSING.includes(line.trim())){parts.push({text:other(CLOSING,line.trim(),random),changed:true});return;}
  split(line).forEach(s=>{
   if(!s.trim()){parts.push({text:s,changed:false});return;}
   const now=first?opening(s,random):sentence(s,random);first=false;parts.push({text:now,changed:now!==s});
  });
 });
 return parts;
}
// Le titre sert à la recherche : seul le mot « taille » peut apparaître ou disparaître devant la taille finale.
function varyTitle(title,details,description){
 const m=title.match(/^(.*[\p{L}\d]) (taille )?((?:X{0,3}[SL]|M)|W\d{2}(?: L\d{2})?|\d{2})$/u);
 if(!m||/taille|pointure/i.test(m[1])||/\b(?:EU|EUR|US|UK|FR|IT)$/.test(m[1])||/pointure/i.test(description))return title;
 if(/^\d/.test(m[3])&&String(details?.size||'').trim()!==m[3])return title;
 if(/^L\d/.test(m[3]))return title;
 const next=`${m[1]} ${m[2]?'':'taille '}${m[3]}`;return next.length>100?title:next;
}
const withoutSize=t=>facts(t).split('|').filter(w=>w!=='taille').join('|');

export function vary({title='',description='',details={}},random=Math.random){
 const wanted=String(description).replace(/\r\n?/g,'\n');
 let parts=varyDescription(wanted,random),text=parts.map(p=>p.text).join('');
 if(facts(text)!==facts(wanted)){parts=[{text:wanted,changed:false}];text=wanted;}
 let name=varyTitle(title,details,wanted);if(withoutSize(name)!==withoutSize(title))name=title;
 return {title:name,description:text,parts,changes:parts.filter(p=>p.changed).length+(name!==title?1:0)};
}
// Une autre version que celles déjà vues, toujours calculée depuis le même texte de départ.
export function another(base,seen=[],random=Math.random){
 let v=vary(base,random);for(let i=0;i<30&&seen.includes(v.description);i++)v=vary(base,random);return v;
}

// Découpe `now` en morceaux, `changed` pour les mots absents de `was` (plus longue suite commune).
export function marks(was,now){
 const a=was.match(/\S+/g)||[],b=now.match(/^\s+|\S+\s*/g)||[],same=(x,y)=>x===y.trim(),n=Array.from({length:a.length+1},()=>new Array(b.length+1).fill(0)),out=[];
 for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)n[i][j]=same(a[i],b[j])?n[i+1][j+1]+1:Math.max(n[i+1][j],n[i][j+1]);
 for(let i=0,j=0;j<b.length;){
  const kept=i<a.length&&same(a[i],b[j]);if(!kept&&i<a.length&&n[i+1][j]>=n[i][j+1]){i++;continue;}
  const last=out.at(-1);if(last?.changed===!kept)last.text+=b[j];else out.push({text:b[j],changed:!kept});if(kept)i++;j++;
 }
 return out;
}
