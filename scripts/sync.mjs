import { readFile, writeFile, rename } from 'node:fs/promises';
import { parseArgs, isDeepStrictEqual } from 'node:util';
import { planSync } from './catalog-data.mjs';

const {values} = parseArgs({options: {sites: {type:'boolean'}, apply: {type:'boolean'}}});
const root = new URL('../dist/data/', import.meta.url);
const source = new URL('https://map-atlas.r-28bigtree.chatgpt.site/data/');
const pathFor = key => new URL(key + '.json', root);
const local = {};
for (const key of ['catalog','arrivals','recommendations']) {
  local[key] = JSON.parse(await readFile(pathFor(key), 'utf8'));
}
async function download(name) {
  const url = new URL(name + '.json', source);
  const response = await fetch(url, {redirect:'error', signal:AbortSignal.timeout(30000)});
  if (!response.ok) throw Error(name + ': HTTP ' + response.status);
  return response.json();
}
const remote = values.sites ? {catalog:await download('catalog'), arrivals:await download('arrivals')} : null;
const date = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Tokyo'}).format(new Date());
const {data, added, changed, generated} = planSync(local, remote, date);
const updates = Object.keys(local).filter(key=>!isDeepStrictEqual(local[key],data[key]));
console.log(JSON.stringify({count:data.catalog.entries.length, added, changed, generated, updates},null,2));
if (!values.apply) console.log('確認のみ。反映するには --apply を指定してください。');
else if (updates.length) {
  // Validate the entire input before writing. Each rename replaces a complete JSON file.
  const staged = [];
  for (const key of updates) {
    const file = pathFor(key);
    const tmp = new URL(file.href + '.' + process.pid + '.tmp');
    await writeFile(tmp, JSON.stringify(data[key],null,2) + '\n', {flag:'wx'});
    staged.push({tmp,file});
  }
  for (const {tmp,file} of staged) await rename(tmp,file);
  await import('./build.mjs');
}
