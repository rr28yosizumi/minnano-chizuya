// The hosting output is authored directly in dist. Verify the exact files being shipped.
import assert from 'node:assert/strict';
import {readFile,stat,writeFile} from 'node:fs/promises';
import {checkData} from './catalog-data.mjs';
import {requiredImages} from './production.mjs';
import {createSelector,japanDay} from '../dist/daily.mjs';
import {buildCatalogExports} from './export-catalog.mjs';
const read = path => readFile(new URL('../dist/'+path,import.meta.url),'utf8');
const json = async path => JSON.parse(await read(path));
const data = {
  catalog: await json('data/catalog.json'),
  arrivals: await json('data/arrivals.json'),
  recommendations: await json('data/recommendations.json')
};
const catalog = checkData(data);
createSelector(catalog.entries, data.arrivals, await json('data/daily.json'))(japanDay());
const manifest=await json('assets/asset-manifest.json');
const files = new Set();
for(const asset of manifest) {
  for(const field of ['assetId','filename','purpose','dimensions','format','transparent','referenceImage','generationPrompt','dependencies','attribution','license','status'])
    assert(Object.hasOwn(asset,field),asset.filename+' missing '+field);
  assert(/^[\w.-]+\.webp$/.test(asset.filename),'Invalid filename '+asset.filename);
  assert(!files.has(asset.filename),'Duplicate asset '+asset.filename);
  files.add(asset.filename);
  assert((await stat(new URL('../dist/assets/'+asset.filename,import.meta.url))).size>0,asset.filename);
}
const dialogue=await json('data/dialogue.json');
for(const state of ['welcome','idle','thinking','recommend','happy','explain','surprise','apology']) assert(dialogue[state]?.trim(),state);
for(const name of await requiredImages()) assert(files.has(name),'Missing asset: '+name);
const {html,json:exportJson}=buildCatalogExports(catalog);
const license = await readFile(new URL('../LICENSE',import.meta.url),'utf8');
const scope = 'このサイトのコードとデータにはMITライセンスを適用します。キャラクター「リュカ」とすべての画像素材は対象外です。';
await Promise.all([
  writeFile(new URL('../dist/LICENSE.txt',import.meta.url),scope+'\n\n'+license.replaceAll('\r\n','\n')),
  writeFile(new URL('../dist/site-list.html',import.meta.url),html),
  writeFile(new URL('../dist/site-list.json',import.meta.url),exportJson)
]);
console.log('Static output verified:',catalog.entries.length,'maps,',catalog.categories.length,'categories,',files.size,'assets.');
