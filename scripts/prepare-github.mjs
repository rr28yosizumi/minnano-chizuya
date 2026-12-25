// Export a clean source tree. No Git history, credentials or hosting account settings.
import {readFile,writeFile,copyFile,lstat,mkdir,stat} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {files,requiredImages} from './production.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const output = join(root,'github-ready');
const allowed = [
  'README.md','LICENSE','RIGHTS.md','package.json','.gitignore','.gitattributes',
  '.github/workflows/check.yml','.github/pull_request_template.md',
  ...['new-listing','correction','withdrawal'].map(n=>'.github/ISSUE_TEMPLATE/'+n+'.yml'),
  'scripts/review_technology.py','scripts/collect_technology.py','scripts/collect_previews.py','scripts/review_previews.py','tests/preview_collection.py',
  'docs/library.md','docs/verification.md','docs/wattson-catalog-import.md',
  ...['desktop-home','desktop-maps','desktop-search','desktop-detail','desktop-favorites',
    'desktop-consult','desktop-about','mobile-home','mobile-maps','mobile-detail','tablet-home']
    .map(n=>'docs/visual-baselines/'+n+'.webp'),
  ...['browser.mjs','site.test.mjs','catalog.test.cjs','sync.test.mjs','daily.test.mjs','feed.test.mjs','library.test.mjs'].map(n=>'tests/'+n),
  ...['catalog-data','build','check','export-catalog','prepare-github','production','sync'].map(n=>'scripts/'+n+'.mjs'),
  ...files.map(n=>'dist/'+n),
  'dist/site-list.html','dist/site-list.json','dist/LICENSE.txt',
  ...['technology','preview-images','previews','arrivals','catalog','dialogue','recommendations','daily'].map(n=>'dist/data/'+n+'.json')
];
const manifestPath = 'dist/assets/asset-manifest.json';
const source = JSON.parse(await readFile(join(root,manifestPath),'utf8'));
const images = await requiredImages();
const manifest = source.filter(item=>images.has(item.filename));
for(const filename of images) allowed.push('dist/assets/'+filename);

for (const name of [...allowed,manifestPath]) {
  let file = root;
  for (const part of name.split('/')) {
    file = join(file,part);
    if ((await lstat(file)).isSymbolicLink()) throw Error('リンクは出力できません: '+name);
  }
  if (!(await stat(file)).isFile()) throw Error('ファイルが必要です: '+name);
}
// Never overwrite a prepared checkout or its local edits.
await mkdir(output);
for(const name of allowed) {
  const target = join(output,name);
  await mkdir(dirname(target),{recursive:true});
  await copyFile(join(root,name),target,constants.COPYFILE_EXCL);
}
await writeFile(join(output,manifestPath),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
for(const args of [['scripts/check.mjs'],['scripts/build.mjs'],['--test','tests/catalog.test.cjs','tests/sync.test.mjs','tests/daily.test.mjs','tests/feed.test.mjs','tests/library.test.mjs']]) {
  execFileSync(process.execPath,args,{cwd:output,stdio:'inherit'});
}
for (const file of ['dist/site-list.json','dist/site-list.html','dist/LICENSE.txt']) {
  const original = await readFile(join(root,file));
  if (!original.equals(await readFile(join(output,file)))) throw Error('npm run build が必要です: '+file);
}
console.log('公開候補:',output,allowed.length+1,'files');
