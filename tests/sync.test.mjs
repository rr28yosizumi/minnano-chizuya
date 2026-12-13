import assert from 'node:assert/strict';
import {test} from 'node:test';
import {planSync, checkData} from '../scripts/catalog-data.mjs';

const row = id => [id, '地図'+id, '基本地図','日本','地図','説明','注意','https://example.org/'+id,'https://example.org/', 'タグ'];
const catalog = (...ids) => ({checked:'2026-12-13', entries:ids.map(row)});
const batch = id => ({revision:'sites-'+id, ids:[id]});
const local = {catalog:catalog('a'),arrivals:[batch('a')],recommendations:{a:'手書きの紹介文'}};
const remote = {catalog:catalog('a','b','c'), arrivals:[batch('c'),batch('b'),batch('a')]};

test('同期は入荷順・手書きの台詞を維持し、再実行で重複しない',()=>{
  const plan = planSync(local,remote);
  assert.deepEqual(plan.data.arrivals,remote.arrivals);
  assert.equal(plan.data.recommendations.a,local.recommendations.a);
  assert.deepEqual(plan.generated,['b','c']);
  assert.deepEqual(planSync(plan.data,remote).data,plan.data);
  assert.equal(local.catalog.entries.length,1);
});
test('手動追加分だけを先頭に置き、長いタイトルの台詞を収める',()=>{
  const input = structuredClone(local);
  input.catalog.entries.push(row('b'));
  input.catalog.entries[1][1]='とても長い名前の地図'.repeat(6);
  const {data} = planSync(input,null,'2026-12-13');
  assert.deepEqual(data.arrivals,[{revision:'local-2026-12-13',ids:['b']},batch('a')]);
  assert.ok(data.recommendations.b.length <= 28);
  assert.deepEqual(planSync(data,null,'2026-12-14').data,data);
});
test('変更したIDを報告し新着に戻さない',()=>{
  const updated = structuredClone(local);
  updated.catalog.entries[0][5]='新しい説明';
  const result=planSync(local,updated);
  assert.deepEqual(result.changed,['a']);
  assert.deepEqual(result.added,[]);
});
test('配信元の削除・履歴不整合・重複を拒否する',()=>{
  assert.throws(()=>planSync(local,{catalog:catalog('b'),arrivals:[batch('b')]}),/削除候補/);
  assert.throws(()=>planSync(local,{...remote,arrivals:[batch('a')]}),/一致しません/);
  assert.throws(()=>planSync(local,{...remote,arrivals:[batch('a'),batch('a')]}),/重複/);
});
test('台詞の不足、入荷漏れ、無効な地図リンクを検出する',()=>{
  assert.throws(()=>checkData({...local,recommendations:{}}),/紹介文/);
  assert.throws(()=>checkData({...local,arrivals:[]}),/入荷履歴/);
  const bad=structuredClone(local);
  bad.catalog.entries[0][7]='javascript:void(0)';
  assert.throws(()=>checkData(bad),/URL形式/);
});
