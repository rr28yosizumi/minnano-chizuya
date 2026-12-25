import {previewFor} from '../dist/library.mjs';
import {readFile} from 'node:fs/promises';

export const files = [
  'index.html', 'navigation.svg',
  'shop.css', 'interior.css', 'home.css', 'books.css', 'reader.css',
  'shop.mjs', 'library.mjs', 'technology.mjs', 'domain.mjs', 'lyuka.mjs', 'reader.mjs', 'daily.mjs', 'feed.mjs'
];

// Include static URLs and the two sets of images whose names are built at runtime.
export async function requiredImages(read = path => readFile(new URL('../dist/' + path, import.meta.url),'utf8')) {
  const names = new Set();
  for (const file of files) {
    const source = await read(file);
    if (!source.trim()) throw Error('空の配信ファイル: ' + file);
    for (const match of source.matchAll(/([\w-]+\.webp)\b/g)) names.add(match[1]);
  }
  for (let i=0; i<12; i++) {
    names.add('category-' + i + '.webp');
    names.add('plate-' + i + '.webp');
  }
  const rights = JSON.parse(await read('data/preview-images.json'));
  if (!Array.isArray(rights)) throw Error('画像台帳の形式');
  // Both Pages (dist) and the clean export use this check. New books may lack previews.
  const previews = JSON.parse(await read('data/previews.json'));
  const catalog = JSON.parse(await read('data/catalog.json'));
  const urls = new Map(catalog.entries.map(([id,,,,,,,url]) => [id,url]));
  const allowed = new Set(['id','url','status','fetchedAt','title','description','image']);
  const fields = new Set(['id','url','file','mode','publicDisplay','status','basis','attribution',
    'licenseUrl','sourceUrl','reviewedOn','observedAt','allowHotlink','thirdPartyCleared']);
  if (!Array.isArray(previews)) throw Error('プレビュー形式');
  for (const rec of previews) {
    const entry = {id:rec.id, url:urls.get(rec.id)};
    const meta = previewFor(previews,entry,rights);
    if (!entry.url || !meta || Object.keys(rec).some(k => !allowed.has(k)) ||
        (rec.image != null && rec.image !== meta.image) ||
        (rec.description != null && rec.description !== meta.description) ||
        (rec.title != null && rec.title !== meta.title) ||
        [rec.title, rec.description].some(s => /<[^>]*>|https?:\/\//i.test(s || '')))
      throw Error('未確認のプレビュー情報: ' + rec.id);
    if (meta.image) names.add(meta.image);
  }
  for (const item of rights) {
    const meta = previewFor(previews,{id:item.id, url:urls.get(item.id)},rights);
    if (Object.keys(item).some(k => !fields.has(k)) ||
        !(item.mode === 'external' ? meta?.external && meta.external === item.sourceUrl :
          meta?.image && meta.image === item.file))
      throw Error('未承認の画像台帳: ' + item.id);
  }
  return names;
}
