import assert from "node:assert/strict";
import { test } from "node:test";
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
