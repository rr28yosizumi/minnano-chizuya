import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CatalogRepository} from '../dist/domain.mjs';
import {createSelector, japanDay, untilMidnight} from '../dist/daily.mjs';

const read = name => JSON.parse(readFileSync(new URL('../dist/data/'+name+'.json',import.meta.url)));
const entries = new CatalogRepository().parse(read('catalog')).entries;
const arrivals = read('arrivals');
const config = {...read('daily'),dates:{}};
const start = japanDay(Date.UTC(2026,11,13));
const selector = (settings=config) => createSelector(entries,arrivals,settings);

test('日本時間の年越しで日付が変わる',()=>{
  const midnight = Date.parse('2026-12-31T15:00:00Z');
  assert.equal(japanDay(midnight),japanDay(midnight-1)+1);
  assert.equal(untilMidnight(midnight-1),1);
  assert.equal(untilMidnight(midnight),86400000);
});
test('同じ日の6冊は訪問履歴に依存しない',()=>{
  const get = selector();
  const initial = get(start);
  get(start+26);
  assert.deepEqual(get(start),initial);
  assert.deepEqual(selector()(start),initial);
});
test('日付指定は最優先で、その前後7日には自動選出しない',()=>{
  const get = selector({...config,dates:{'2026-12-13':'gsi'}});
  for(let d=start-7;d<=start+7;d++) {
    const books=get(d);
    if(d===start) assert.equal(books[0].id,'gsi');
    else assert.ok(!books.some(e=>e.id==='gsi'));
  }
  assert.throws(()=>selector({...config,dates:{'2027-02-29':'gsi'}}),/YYYY/);
  assert.throws(()=>selector({...config,dates:{'2027-01-01':'not-in-catalog'}}),/ID/);
});
test('年間のテーマ・新着順・カテゴリ分散・再登場間隔',()=>{
  const get=selector(), last=new Map();
  const newest=new Set(arrivals.flatMap(g=>g.ids).slice(0,24));
  for(let d=start;d<start+365;d++) {
    const picks=get(d);
    assert.equal(new Set(picks.map(e=>e.id)).size,6);
    assert.equal(new Set(picks.map(e=>e.category)).size,6);
    const month=new Date(d*86400000).getUTCMonth()+1;
    const season=month<=2||month===12?'winter':month<=5?'spring':month<=8?'summer':'autumn';
    assert.ok(config.favorites.includes(picks[0].id));
    assert.ok(config.seasons[season].includes(picks[1].id));
    assert.ok(newest.has(picks[2].id));
    assert.equal(picks[3].region,'世界');
    assert.ok(['宇宙','地理・シミュレーション','環境・衛星'].includes(picks[4].category) || /科学|統計/.test(picks[4].tags));
    for(const e of picks) {
      if(last.has(e.id)) assert.ok(d-last.get(e.id)>7,e.id);
      last.set(e.id,d);
    }
  }
  assert.ok(last.size>600);
});
test('候補が少ない場合も同じ日に同じ本を重ねない',()=>{
  const get=selector({...config,favorites:['gsi']});
  for(let d=start;d<start+10;d++) assert.equal(new Set(get(d).map(e=>e.id)).size,6);
});

test('自治体GISの追加後も、季節と新着で異なるカテゴリを選べる',()=>{
  const day = japanDay(Date.UTC(2027,10,28));
  const books = selector()(day);
  assert.equal(new Set(books.map(e=>e.category)).size,6);
  assert.ok(config.seasons.autumn.includes(books[1].id));
  assert.ok(arrivals.flatMap(g=>g.ids).slice(0,24).includes(books[2].id));
});
