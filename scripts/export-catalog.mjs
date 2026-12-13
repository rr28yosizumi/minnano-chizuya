import assert from 'node:assert/strict';
import {platformLabels} from '../dist/domain.mjs';

const esc = value => String(value).replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[c]);

export function buildCatalogExports(catalog) {
  // A public allowlist: never include browser favorites, application state or credentials.
  const entries = catalog.entries.map(({id,title,category,region,type,description,url,platforms={}}) => {
    const link = new URL(url);
    assert.equal(link.protocol,'https:',id);
    assert.equal(link.username+link.password,'',id);
    return {id,title,url,hostname:link.hostname,category,region,type,description,...(Object.keys(platforms).length ? {platforms} : {})};
  });
  const data = {schemaVersion:1, checked:catalog.checked, count:entries.length, entries};
  const groups = catalog.categories.map((label,i) => ({
    id:'category-'+(i+1), label, entries:entries.filter(e=>e.category===label)
  }));
  const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#263e36">
<title>登録サイト全件一覧｜みんなの地図屋さん</title>
<link rel="alternate" type="application/json" href="site-list.json" title="登録サイト全件一覧 JSON">
<style>
  :root { color-scheme: light; background: #fcf6e8; color:#26271f; font: 100%/1.65 system-ui,sans-serif; }
  body { margin: 0; }
  header { color: #fff6d9; background: #263e36; padding: 1.4rem max(1rem,calc((100% - 64rem)/2)); }
  header h1 { margin: 0.35rem 0; line-height: 1.25; }
  header a { color: inherit; }
  main { max-width:64rem; margin:auto; padding:1rem; }
  a { color:#19574a; overflow-wrap:anywhere; }
  nav ul { display:flex; flex-wrap:wrap; gap:.35rem 1.2rem; list-style:none; padding:0; }
  section { border-top:1px solid #d6c9ae; margin-top:1.6rem; }
  section li { padding:.2rem 0; }
  li small { font-size:.9rem; color:#5b5040; margin-inline-start:.6rem; }
  a:focus-visible { outline:3px solid #b7511c; outline-offset:3px; }
</style>
</head>
<body>
<header><a href="./">みんなの地図屋さん</a><h1>登録サイト全件一覧</h1>
<p>全${entries.length}件・${groups.length}カテゴリ ／ カタログ確認日：<time datetime="${esc(catalog.checked)}">${esc(catalog.checked)}</time></p></header>
<main>
<p><a href="site-list.json">AI向けの全件JSONを開く</a> ｜ <a href="./?page=maps">地図を検索する</a></p>
<nav aria-label="カテゴリ"><ul>${groups.map(g=>`<li><a href="#${g.id}">${esc(g.label)}（${g.entries.length}）</a></li>`).join('')}</ul></nav>
${groups.map(g=>`<section id="${g.id}"><h2>${esc(g.label)}（${g.entries.length}）</h2><ul>
${g.entries.map(e=>`<li data-id="${esc(e.id)}"><a href="${esc(e.url)}">${esc(e.title)}</a><small>${esc(e.region)} · ${esc(e.hostname)}${Object.keys(e.platforms ?? {}).map(key => ` · ${esc(platformLabels[key])}`).join('')}</small></li>`).join('\n')}
</ul></section>`).join('\n')}
</main>
</body>
</html>
`;
  return {html, json:JSON.stringify(data,null,2)+'\n'};
}
