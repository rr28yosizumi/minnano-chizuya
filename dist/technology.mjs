// Entry confidence is exclusive. Technology counts retain each individual finding.
export const methods = {
  maplibre:"MapLibre GL JS", leaflet:"Leaflet", ol:"OpenLayers", cesium:"CesiumJS",
  mapbox:"Mapbox GL JS", google:"Google Maps JavaScript API", embed:"Google Maps Embed",
  arcgis:"ArcGIS Maps SDK for JS", deck:"deck.gl", d3:"D3", three:"Three.js",
  mapkit:"Apple MapKit JS", navara:"Navara", rust:"Cesium-Rust（独自）",
};
export const services = {
  arcPlatform:"ArcGIS", wagmap:"自治体GIS（wagmap.jp）", alandis:"ALANDIS+", googlePlatform:"Google マップ",
  mapboxPlatform:"Mapbox", cesiumIon:"Cesium ion",
};
export const sources = {
  osmData:"OpenStreetMap", gsiData:"地理院タイル", googleData:"Google マップ",
  maptiler:"MapTiler", mapterhorn:"Mapterhorn", arcData:"ArcGIS（背景地図）",
  freeMap:"OpenFreeMap", plateauData:"PLATEAU",
};
export const states = {
  confirmed:"確定", estimated:"推定のみ", unknown:"不明", outside:"対象外", restricted:"調査制限",
};
export const licenses = {
  oss:"OSS", proprietary:"商用・独自規約", customCode:"独自実装", undecided:"区分不明",
};
export const reasons = {
  credit:"地図上の提供元表記", author:"作者・公式の実装説明", init:"地図の初期化", frame:"地図の埋め込み",
  script:"ライブラリ参照", style:"専用スタイル参照", call:"初期化候補", tiles:"タイル参照",
  catalog:"収録時の資料", host:"掲載ホスト",
};
const tags = {...methods,...services,...sources};
const versions = {
  mapbox:["1.8.1","3.x"], maplibre:["3.3.1","5.24.0"], deck:["8.9.30"], three:["r180"],
};
export function license(item) {
  if (item.tag === "mapbox") return item.version === "1.8.1" ? "oss" :
    item.version === "3.x" ? "proprietary" : "undecided";
  if (["google","embed","arcgis","mapkit"].includes(item.tag)) return "proprietary";
  return ["maplibre","leaflet","ol","cesium","deck","d3","three","navara","rust"].includes(item.tag)
    ? "oss" : "undecided";
}

function validSource(s) {
  try {
    const u = new URL(s);
    return u.protocol === "https:" && u.href === s && !u.username && !u.password &&
      !u.search && !u.hash && !u.port && !/[<>]/.test(s);
  } catch { return false; }
}

export function classification(row) {
  const empty = {state:"unknown", facts:[]};
  if (!row || !Array.isArray(row.facts) || !["unknown","outside","restricted"].includes(row.status) ||
      typeof row.date !== "string" || !/^\d{4}-\d\d-\d\d$/.test(row.date) || !Number.isFinite(Date.parse(row.date)) ||
      !new Date(row.date).toISOString().startsWith(row.date)) return empty;
  const seen = new Set();
  for (const f of row.facts) {
    if (!f || typeof f.tag !== "string" || !Object.hasOwn(tags,f.tag) || seen.has(f.tag) ||
        typeof f.kind !== "string" || !Object.hasOwn(reasons,f.kind) || !validSource(f.source) ||
        (f.version !== undefined && !versions[f.tag]?.includes(f.version)) ||
        !["confirmed","estimated"].includes(f.confidence) ||
        (f.confidence === "confirmed" && !["author","init","frame","credit"].includes(f.kind))) return empty;
    seen.add(f.tag);
  }
  const renderers = row.facts.filter(f => Object.hasOwn(methods,f.tag));
  const state = renderers.some(f => f.confidence === "confirmed") ? "confirmed" :
    renderers.length ? "estimated" : row.status;
  return {state, facts:row.facts, date:row.date};
}

// Bind the exact URL (including parameters) without republishing queries or tokens.
export async function bindTechnology(entries, rows) {
  const index = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (typeof row?.id === "string") index.set(row.id,index.has(row.id) ? null : row);
  }
  const enc = new TextEncoder();
  await Promise.all(entries.map(async entry => {
    const row = index.get(entry.id);
    entry.technology = classification(null);
    if (!row || !globalThis.crypto?.subtle) return;
    const bytes = await crypto.subtle.digest("SHA-256",enc.encode(entry.url));
    const key = Array.from(new Uint8Array(bytes),b => b.toString(16).padStart(2,"0")).join("");
    if (key === row.urlHash) entry.technology = classification(row);
  }));
}

export const techFilters = {...states, ...tags, ...licenses};
function inGroup(f,key) {
  return f.tag === key || (Object.hasOwn(methods,f.tag) &&
    (license(f) === key || (key === "customCode" && f.tag === "rust")));
}

export function matchesTech(entry,key) {
  if (!key) return true;
  const {state,facts} = entry.technology ?? classification(null);
  return key === state || facts.some(f => inGroup(f,key));
}

export function survey(entries, labels) {
  return Object.entries(labels).map(([key,name]) => {
    const rows = entries.filter(e => matchesTech(e,key));
    const confirmed = rows.filter(e => e.technology?.facts.some(f =>
      f.confidence === "confirmed" && inGroup(f,key))).length;
    return {key,name,count:rows.length,confirmed,estimated:rows.length-confirmed};
  }).sort((a,b) => b.count-a.count);
}
