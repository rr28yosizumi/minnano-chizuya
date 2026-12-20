import { normalize } from "./domain.mjs";

function classify(e) {
  const value = normalize([e.title, e.type, e.tags, e.url].join(" "));
  if (/sonicweb-asp/.test(value)) return "sonicweb";
  if (/alandis/.test(value)) return "alandis";
  return "";
}
function kind(e) {
  const value = normalize([e.title, e.type, e.tags, e.url].join(" "));
  if (/自治体|都市計画|道路台帳|公開型gis|sonicweb|alandis/.test(value)) return "municipal";
  if (/クイズ|quiz|パズル/.test(value)) return "quiz";
  if (/追跡|船舶|航空機|flight tracking|ais|ads-b/.test(value)) return "tracking";
  if (/3d|三次元|立体/.test(value)) return "3d";
  if (/古地図|歴史地図/.test(value)) return "historical";
  return "";
}
function tokens(e) {
  return new Set(normalize(e.tags ?? "").split(/[\s、,・/]+/).filter(t => t.length > 1));
}
function overlap(a, b) {
  let count = 0;
  for (const t of a) if (b.has(t)) count++;
  return count / Math.max(1, a.size + b.size - count);
}

// Draw without replacement. Hard constraints relax only if the remaining pool is narrow.
export function createFeed(entries, { recent = [], fresh = [], seasonal = [], random = Math.random, order = [] } = {}) {
  const meta = new Map(entries.map(e => [e.id, { e, kind: kind(e), platform: classify(e), tags: tokens(e) }]));
  const seen = new Set();
  const sequence = [];
  const recentSet = new Set(recent), freshSet = new Set(fresh), seasonalSet = new Set(seasonal);
  function add(id) {
    if (!meta.has(id) || seen.has(id)) return;
    seen.add(id);
    sequence.push(id);
    return meta.get(id).e;
  }
  for (const id of order) add(id);
  function next() {
    const last = sequence.slice(-5).map(id => meta.get(id));
    const previous = last.at(-1);
    const remaining = [...meta.values()].filter(m => !seen.has(m.e.id));
    if (!remaining.length) return;
    // Keep enough separators for the largest remaining categories. For a category
    // with n books and k other books, k+1 slots can hold its runs; an existing
    // trailing run consumes space in the first slot. Choose only categories
    // that preserve the smallest attainable maximum run length.
    const counts = new Map();
    for (const m of remaining) counts.set(m.e.category, (counts.get(m.e.category) ?? 0) + 1);
    const previousCategory = previous?.e.category;
    let trailing = 0;
    for (let i = sequence.length - 1; i >= 0 && meta.get(sequence[i]).e.category === previousCategory; i--) trailing++;
    const limit = Math.max(trailing, ...[...counts].map(([category, count]) =>
      Math.ceil((count + (category === previousCategory ? trailing : 0)) / (remaining.length - count + 1))));
    const feasible = new Set([...counts.keys()].filter(chosen => {
      const run = chosen === previousCategory ? trailing + 1 : 1;
      if (run > limit) return false;
      return [...counts].every(([category, count]) => {
        const left = count - Number(category === chosen);
        return left + (category === chosen ? run : 0) <= limit * (remaining.length - left);
      });
    }));
    const candidates = remaining.filter(m => feasible.has(m.e.category));
    const sameKind = m => m.kind && last.slice(-3).some(p => p.kind === m.kind);
    const samePlatform = m => m.platform && last.some(p => p.platform === m.platform);
    const sameCategory = m => previous?.e.category === m.e.category;
    const samePreviousKind = m => m.kind && previous?.kind === m.kind;
    const pools = [
      candidates.filter(m => !sameCategory(m) && !sameKind(m) && !samePlatform(m)),
      candidates.filter(m => !sameCategory(m) && !sameKind(m)),
      candidates.filter(m => !sameCategory(m) && !samePreviousKind(m) && !samePlatform(m)),
      candidates.filter(m => !sameCategory(m) && !samePreviousKind(m)),
      candidates.filter(m => !samePreviousKind(m)),
      candidates.filter(m => !sameCategory(m)),
      candidates.filter(m => !sameKind(m)),
      candidates
    ];
    const pool = pools.find(p => p.length) ?? remaining;
    // Sample by freshness and diversity within the feasible categories.
    let total = 0;
    const weights = pool.map(m => {
      const similarity = Math.max(0, ...last.map(p => overlap(m.tags, p.tags)));
      const weight = (recentSet.has(m.e.id) ? .35 : 1) *
        (freshSet.has(m.e.id) ? 1.4 : 1) *
        (seasonalSet.has(m.e.id) ? 1.2 : 1) *
        (previous?.e.region === m.e.region ? .8 : 1) *
        (samePlatform(m) ? .35 : 1) * (sameKind(m) ? .35 : 1) *
        (1 - .8 * similarity);
      total += weight;
      return weight;
    });
    let draw = random() * total;
    for (let i = 0; i < pool.length - 1; i++) {
      draw -= weights[i];
      if (draw < 0) return add(pool[i].e.id);
    }
    return add(pool.at(-1).e.id);
  }
  return { next, add, sequence };
}
