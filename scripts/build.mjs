import fs from 'node:fs';
import path from 'node:path';
import {ROOT, STUDIO_ASSETS, PUBLICATION_FILES} from './layout.mjs';

// Only write allowlisted distribution paths. Never touch an installed extension.
function prepare(name, allowed) {
  const dist = path.join(ROOT, 'dist'), target = path.join(dist, name);
  for (const dir of [dist, target]) {
    if (fs.existsSync(dir) && fs.lstatSync(dir).isSymbolicLink()) throw Error('Refusing linked output: ' + dir);
    fs.mkdirSync(dir, {recursive: true});
  }
  for (const entry of fs.readdirSync(target, {withFileTypes: true})) {
    if (!allowed.includes(entry.name) || !entry.isFile() || entry.isSymbolicLink()) throw Error('Unexpected artifact entry: ' + entry.name);
  }
  return target;
}
const pages = prepare('pages', [...STUDIO_ASSETS, '.nojekyll']);
for (const file of STUDIO_ASSETS) fs.copyFileSync(path.join(ROOT, 'studio', file), path.join(pages, file));
fs.writeFileSync(path.join(pages, '.nojekyll'), '');
const publication = prepare('publication', PUBLICATION_FILES);
for (const file of PUBLICATION_FILES) fs.copyFileSync(path.join(ROOT, 'publication', file), path.join(publication, file));
if (process.argv.includes('--sync-root')) {
  for (const file of STUDIO_ASSETS) {
    const target = path.join(ROOT, file);
    if (fs.existsSync(target) && fs.lstatSync(target).isSymbolicLink()) throw Error('Refusing linked root asset: ' + file);
    fs.copyFileSync(path.join(ROOT, 'studio', file), target);
  }
}
console.log('Built dist/pages (existing Pages URL) and dist/publication (standalone extension).');
