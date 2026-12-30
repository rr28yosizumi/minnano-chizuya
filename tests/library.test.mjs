import test from "node:test";
import assert from "node:assert/strict";
import raw from "../dist/data/catalog.json" with { type: "json" };
import arrivals from "../dist/data/arrivals.json" with { type: "json" };
import previews from "../dist/data/previews.json" with { type: "json" };
import { CatalogRepository, SearchService } from "../dist/domain.mjs";
import { counts, formats, historyStats, previewFor } from "../dist/library.mjs";

const { entries } = new CatalogRepository().parse(raw);
const search = new SearchService();
const sum = rows => rows.reduce((n, [, count]) => n + count, 0);

test("ledger rows match the filtered catalog", () => {
  for (const key of ["category", "region", "platform"]) {
    const rows = key === "platform" ? formats(entries) : counts(entries, key);
    if (key !== "platform") assert.equal(sum(rows), entries.length);
    for (const [value, n] of rows)
      assert.equal(search.filter(entries, { [key]: value }).length, n);
  }
  const sample = [{ text: "", region: "日本", platforms: { ios: "a", android: "b", web: "c" } },
    { text: "", region: "世界", platforms: {} }];
  assert.deepEqual(Object.fromEntries(formats(sample)), { web: 1, mobile: 1, desktop: 0, unknown: 1 });
  assert.equal(search.filter(sample, { region: "日本", platform: "unknown" }).length, 0);
  assert.equal(sum(formats([])), 0);
  assert.deepEqual(counts([], "category"), []);
  assert.throws(() => new CatalogRepository().parse({ checked: "", entries: [raw.entries[0], raw.entries[0]] }));
});

test("arrival dates are explicit, valid and counted once", () => {
  const all = historyStats(entries, arrivals);
  assert.equal(sum(all.months) + all.unknown + all.absent, entries.length);
  const stats = historyStats(entries.slice(0, 4), ["local-2024-02-29", "abc123", "x-2026-02-30"]
    .map((revision, i) => ({ revision, ids: [entries[i].id, entries[i].id, "gone"] })));
  assert.deepEqual(stats.months, [["2024-02", 1]]);
  assert.equal(stats.unknown, 2);
  assert.equal(stats.absent, 1);
  assert.deepEqual(historyStats([], []).recent, []);
});

test("preview data fails closed without losing the book", () => {
  for (const row of previews) assert.ok(previewFor(previews, entries.find(e => e.id === row.id)));
  const entry = entries[0];
  const row = { id: entry.id, url: entry.url, status: "ok", fetchedAt: "2025-01-01T00:00:00Z",
    title: "<script>test</script>", description: "a".repeat(241), image: "https://example.org/x" };
  assert.deepEqual(previewFor([row], entry), { title: row.title, description: "", image: null, date: "2025-01-01" });
  for (const input of [null, [], [null], [row, row], [{ ...row, status: "denied" }],
    [{ ...row, fetchedAt: "bad" }], [{ ...row, url: "javascript:void(0)" }], [{ ...row, title: {} }]])
    assert.equal(previewFor(input, entry), null);
  assert.equal(previewFor([{ ...row, status: "missing" }], entry).title, "");
});

test("external previews require independent, current, same-origin approval", () => {
  const e = {id:"sample", url:"https://maps.example.org/"};
  const rec = {...e, fetchedAt:"2026-03-01T10:00:00Z", status:"pending", description:"not approved"};
  const item = {...e, mode:"external", observedAt:rec.fetchedAt, reviewedOn:"2026-03-02",
    status:"approved", publicDisplay:true, allowHotlink:true, thirdPartyCleared:true,
    sourceUrl:e.url+"art/cover.png", licenseUrl:e.url+"terms", basis:"Test", attribution:"Test"};
  const ok = previewFor([rec],e,[item]);
  assert.equal(ok.external,item.sourceUrl);
  assert.equal(ok.description,"");
  for (const patch of [{allowHotlink:false},{thirdPartyCleared:false},{publicDisplay:false},
    {status:"unknown"},{url:"https://else.example.org/"},{observedAt:"old"},{id:"other"},
    {reviewedOn:"2026-02-28"},{basis:""},{attribution:""},{mode:"local"},{licenseUrl:"http://example.org/"}])
    assert.equal(previewFor([rec],e,[{...item,...patch}]).external, undefined);
  for (const sourceUrl of ["https://127.0.0.1/a.png","http://maps.example.org/x.png","data:image/png;base64,",
    "https://someone@maps.example.org/a.jpg","https://other.org/a.png","https://maps.example.org:444/x.png",
    ...["../a.png","%2e%2e/a.png","x.svg","x.png?secret=1","x.jpg#x","x.js","a.png/../x.jpg"].map(s=>e.url+s)])
    assert.equal(previewFor([rec],e,[{...item,sourceUrl}]).external,undefined);
  assert.equal(previewFor([rec],e,[item,item]).external,undefined);
  assert.equal(previewFor([{...rec,status:"missing"}],e,[item]).external,undefined);
  assert.equal(previewFor([],e,[item]),null);
});

test("pending or restricted text never includes unreviewed descriptions", () => {
  const e = entries[0];
  const rec = { id:e.id, url:e.url, title:"Site", description:"private",
    status:"pending", fetchedAt:"2026-12-25T00:00:00Z" };
  assert.equal(previewFor([rec], e).description, "");
  for (const status of ["restricted", "unchecked", "unavailable"]) {
    const result = previewFor([{...rec, status}], e);
    assert.ok(result.label && !result.title && !result.description && !result.image && !result.date);
  }
  assert.equal(previewFor([{ ...rec, status:["ok"] }], e), null);
});

import {bindTechnology,classification,license,matchesTech,techFilters,survey,methods} from "../dist/technology.mjs";
import technologies from "../dist/data/technology.json" with {type:"json"};

test("technology ledger respects URL changes, missing rows and duplicate tags", async () => {
  const entry = entries.find(e => e.id === "plateau-past-future-for-action");
  const row = technologies.find(r => r.id === entry.id);
  const next = {...entry,id:"new-book"};
  const changed = {...entry,url:entry.url+"?edition=2"};
  const copy = {...entry};
  await bindTechnology([copy,next,changed],technologies);
  assert.equal(copy.technology.state,"confirmed");
  assert.equal(next.technology.state,"unknown");
  assert.equal(changed.technology.state,"unknown");
  assert.ok(matchesTech(copy,"maplibre") && matchesTech(copy,"deck"));
  await bindTechnology([copy],[row,row]);
  assert.equal(copy.technology.state,"unknown");
  const f = row.facts[0];
  for (const facts of [[f,f],[{...f,tag:"MapLibre-like"}],[{...f,kind:"script"}],
    [{...f,source:"https://example.org/?key=secret"}],[{...f,source:"javascript:run()"}]])
    assert.equal(classification({...row,facts}).state,"unknown");
  assert.equal(classification({...row,facts:[{...f,tag:"osmData",version:null}]}).state,"unknown");
  assert.equal(license({tag:"mapbox"}),"undecided");
  assert.equal(license({tag:"mapbox",version:"3.x"}),"proprietary");
  assert.equal(license({tag:"mapbox",version:"1.8.1"}),"oss");
});

test("every technology filter reconciles with the ledger and intersects other filters",async () => {
  const books = entries.map(e => ({...e}));
  await bindTechnology(books,technologies);
  for (const row of technologies) assert.ok(classification(row).date,row.id);
  for (const key of Object.keys(techFilters)) {
    const expected = books.filter(e => matchesTech(e,key));
    assert.deepEqual(search.filter(books,{tech:key}),expected);
    assert.deepEqual(search.filter(books,{tech:key,region:"日本"}),expected.filter(e=>e.region==="日本"));
  }
  for(const row of survey(books,methods)) {
    assert.equal(row.count,row.confirmed+row.estimated);
    assert.equal(search.filter(books,{tech:row.key}).length,row.count);
  }
  assert.equal(survey([],methods).reduce((n,x)=>n+x.count,0),0);
});

test("one reviewed local asset must match the book and the preview", () => {
  const e = entries[0];
  const record = {id:e.id, url:e.url, status:"ok", fetchedAt:"2026-12-25T00:00:00Z",
    title:"Name", image:"preview-" + e.id + ".webp"};
  const rights = {id:e.id, url:e.url, status:"approved", publicDisplay:true,
    reviewedOn:"2026-12-25", basis:"Written permission", attribution:"Example",
    sourceUrl:"https://example.org/art.webp", licenseUrl:"https://example.org/license", file:record.image};
  const image = (items, value = record.image) => previewFor([{...record, image:value}], e, items).image;
  assert.equal(image([rights]), record.image);
  for (const ledger of [[], null, [rights, rights], ...[
    {id:"other"}, {url:"https://example.org/"}, {status:"pending"}, {publicDisplay:false},
    {basis:" "}, {attribution:null}, {sourceUrl:"data:image/svg+xml,bad"},
    {licenseUrl:"https://user:pass@example.org/"}, {reviewedOn:"2025-02-29"},
  ].map(patch => [{...rights, ...patch}])]) assert.equal(image(ledger), null);
  for (const file of ["https://example.org/x.jpg", "//example.org/x.webp", "../x.jpg", "preview-gsi.svg",
      "preview-gsi%2f.png", "preview-gsi.jpg?name=evil", "preview-gsi.webp.js", "preview-gsi.jpg/../x.png"])
    assert.equal(image([{...rights,file}],file), null);
});

test("背景地図・データ元と描画方式を別々に集計する", () => {
  const item = id => ({technology:classification(technologies.find(t => t.id === id))});
  const air = item("purpleair-map");
  assert.equal(air.technology.state,"unknown");
  assert.ok(matchesTech(air,"maptiler") && matchesTech(air,"osmData"));
  assert.ok(!matchesTech(air,"mapbox"));
  const signal = item("nperf-japan-coverage");
  assert.ok(matchesTech(signal,"leaflet") && matchesTech(signal,"arcData"));
  assert.ok(!matchesTech(signal,"arcgis"));
  assert.ok(matchesTech(item("wheretaken"),"mapkit"));
  assert.equal(license({tag:"mapkit"}),"proprietary");
});
