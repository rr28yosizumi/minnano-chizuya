import assert from 'node:assert/strict';
import { CatalogRepository } from '../dist/domain.mjs';

export function validateCatalog(data) {
  const catalog = new CatalogRepository().parse(data);
  assert(catalog.entries.length, '空のカタログです');
  for (const {id, url, source} of catalog.entries) {
    assert(/^[A-Za-z0-9_.-]+$/.test(id) && !Object.hasOwn(Object.prototype, id), '不正な地図ID: ' + id);
    assert([url,source].every(link => link.startsWith('https://')), 'HTTPSが必要です: ' + id);
  }
  return catalog;
}

export function checkHistory(history, ids) {
  assert(Array.isArray(history), '入荷履歴が配列ではありません');
  const seen = new Set();
  for (const group of history) {
    assert(typeof group.revision === 'string' && group.revision.trim() && Array.isArray(group.ids) && group.ids.length, '入荷履歴の形式が不正です');
    for (const id of group.ids) {
      assert(ids.has(id), 'カタログにない入荷ID: ' + id);
      assert(!seen.has(id), '入荷IDが重複しています: ' + id);
      seen.add(id);
    }
  }
  return seen;
}

export function checkData({catalog, arrivals, recommendations}) {
  const parsed = validateCatalog(catalog);
  const ids = new Set(parsed.entries.map(e => e.id));
  const seen = checkHistory(arrivals, ids);
  for (const id of ids) {
    assert(seen.has(id), '入荷履歴にありません: ' + id);
    const line = recommendations[id];
    assert(typeof line === 'string' && line.trim() && line.length <= 28, '紹介文は1〜28文字です: ' + id);
  }
  for (const id of Object.keys(recommendations)) assert(ids.has(id), '不要な紹介文: ' + id);
  return parsed;
}

// Preserve the order of existing batches even when a remote catalog arrives in a single commit.
export function planSync(local, remote, date) {
  const before = validateCatalog(local.catalog).entries;
  const catalog = remote?.catalog ?? local.catalog;
  const entries = validateCatalog(catalog).entries;
  const ids = new Set(entries.map(e => e.id));
  const old = new Map(before.map(e => [e.id, e]));
  const removed = before.filter(e => !ids.has(e.id)).map(e => e.id);
  assert(!removed.length, '削除候補があります。手動で確認してください: ' + removed.join(', '));
  const seen = checkHistory(local.arrivals, ids);
  const missing = entries.filter(e => !seen.has(e.id));
  const groups = [];
  if (remote) {
    const incoming = checkHistory(remote.arrivals, ids);
    assert.equal(incoming.size, ids.size, '配信元のカタログと履歴が一致しません');
    for (const {revision, ids: batch} of remote.arrivals) {
      const fresh = batch.filter(id => !seen.has(id));
      if (fresh.length) groups.push({revision, ids: fresh});
    }
  } else if (missing.length) {
    groups.push({revision: 'local-' + date, ids: missing.map(e => e.id)});
  }
  const recommendations = {...local.recommendations};
  const generated = [];
  for (const {id, title} of entries) {
    if (Object.hasOwn(recommendations, id)) continue;
    const name = title.split('｜')[0].trim() || title;
    const short = name.length <= 16 ? name : name.slice(0,15).replace(/[\uD800-\uDBFF]$/, '') + '…';
    recommendations[id] = '「' + short + '」を開いてみませんか？';
    generated.push(id);
  }
  const data = {catalog, arrivals: [...groups, ...local.arrivals], recommendations};
  checkData(data);
  const changed = entries.filter(e => old.has(e.id) && JSON.stringify(old.get(e.id)) !== JSON.stringify(e)).map(e => e.id);
  return {data, added: missing.map(e=>e.id), changed, generated};
}
