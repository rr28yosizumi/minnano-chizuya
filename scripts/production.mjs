import {readFile} from 'node:fs/promises';

export const files = [
  'index.html', 'navigation.svg',
  'shop.css', 'interior.css', 'home.css', 'books.css', 'reader.css',
  'shop.mjs', 'domain.mjs', 'lyuka.mjs', 'reader.mjs', 'daily.mjs', 'feed.mjs'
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
  return names;
}
