import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { CatalogRepository } from "../dist/domain.mjs";
import { createSelector, japanDay } from "../dist/daily.mjs";
import { createFeed } from "../dist/feed.mjs";
const entries = Array.from({length: 30}, (_, i) => ({
  id: String(i), category: "category-" + i % 5, region: "region-" + i % 3,
  type: i % 3 === 0 ? "自治体GIS" : i % 3 === 1 ? "3D" : "クイズ",
  tags: "theme-" + i % 5, url: i % 3 === 0 ? "https://sonicweb-asp.jp/" + i : "https://example.org/" + i
}));
test("feed starts with the daily book, avoids duplicates and exhausts even narrow pools", () => {
  const feed = createFeed(entries, {order:["0", "invalid", "0"], random:()=>.5});
  while (feed.next()) {}
  assert.equal(feed.sequence[0], "0");
  assert.equal(new Set(feed.sequence).size, entries.length);
  assert.equal(feed.next(), undefined);
  const first = feed.sequence.slice(0, 15).map(id=>entries[Number(id)]);
  for (let i=1; i<first.length; i++) assert.notEqual(first[i].category, first[i-1].category);
  for (let i=1; i<first.length; i++) assert.notEqual(first[i].type, first[i-1].type);
});
test("restore validates saved IDs and continues without repeating", () => {
  const feed = createFeed(entries, {order:["1","2","removed","1"], random:()=>0});
  assert.deepEqual(feed.sequence, ["1","2"]);
  assert.ok(!["1","2"].includes(feed.next().id));
});
test("single-category catalogs still return every site", () => {
  const same = entries.slice(0, 5).map(e=>({...e,category:"same",type:"自治体GIS"}));
  const feed = createFeed(same);
  while(feed.next()) {}
  assert.equal(feed.sequence.length, same.length);
});

function maxRun(sequence, byId) {
  let previous, run = 0, max = 0;
  for (const id of sequence) {
    const category = byId.get(id).category;
    run = category === previous ? run + 1 : 1;
    max = Math.max(max, run);
    previous = category;
  }
  return max;
}
function seeded(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}
test("real catalog preserves diverse categories through the final item", () => {
  const read = name => JSON.parse(readFileSync(new URL("../dist/data/" + name + ".json", import.meta.url)));
  const {entries} = new CatalogRepository().parse(read("catalog"));
  const arrivals = read("arrivals"), config = read("daily");
  const first = createSelector(entries, arrivals, config)(japanDay(Date.parse("2026-12-20T12:00:00Z")))[0].id;
  const byId = new Map(entries.map(e=>[e.id,e]));
  const counts = new Map();
  for (const e of entries) counts.set(e.category, (counts.get(e.category) || 0) + 1);
  // With a fixed first book, other categories lose the slot before that book.
  const firstCategory = byId.get(first).category;
  const limit = Math.max(1, Math.ceil(counts.get(firstCategory) / (entries.length - counts.get(firstCategory) + 1)),
    ...[...counts].filter(([category]) => category !== firstCategory).map(([,count]) => Math.ceil(count / (entries.length-count))));
  for (let seed=1; seed<=5; seed++) {
    const feed = createFeed(entries, {order:[first], fresh:arrivals.flatMap(g=>g.ids).slice(0,24), seasonal:config.seasons.winter, random:seeded(seed)});
    while (feed.next()) {}
    assert.equal(new Set(feed.sequence).size, entries.length);
    assert.ok(maxRun(feed.sequence, byId) <= limit, "category run exceeds feasible bound");
  }
});
test("unavoidably skewed catalog distributes the dominant category throughout", () => {
  const skewed = Array.from({length: 12}, (_,i)=>({...entries[i],category:i<10?"major":"minor"}));
  for (let seed=1; seed<=5; seed++) {
    const feed=createFeed(skewed,{order:["0"],random:seeded(seed)});
    while(feed.next()) {}
    assert.equal(feed.sequence.length,12);
    assert.equal(maxRun(feed.sequence,new Map(skewed.map(e=>[e.id,e]))),4);
  }
});
