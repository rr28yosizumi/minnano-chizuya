const DAY = 86400000;
const JST = 9 * 3600000;
const EPOCH = Date.UTC(2026, 11, 1) / DAY;
const GAP = 7;
const seasons = ['winter', 'spring', 'summer', 'autumn'];
export const themes = ['リュカのイチオシ', '季節の地図', '新しく入荷した地図', '世界を旅する地図', '知的好奇心を刺激する地図', '思いがけない一冊'];

export function japanDay(now = +new Date()) {
  return Math.floor((now + JST) / DAY);
}
export function untilMidnight(now = +new Date()) {
  return (japanDay(now) + 1) * DAY - JST - now;
}

function seed(day, slot) {
  // Integer mixing gives every visitor the same starting position for each draw.
  let x = Math.imul(day, 6) + slot;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

export function createSelector(entries, arrivals, config) {
  const byId = new Map(entries.map(e => [e.id, e]));
  function resolve(ids) {
    if (!Array.isArray(ids) || !ids.length) throw Error('選書候補が空です');
    return ids.map(id => {
      if (!byId.has(id)) throw Error('選書候補のIDを確認してください: ' + id);
      return byId.get(id);
    });
  }
  const pins = new Map();
  for (const [date, id] of Object.entries(config.dates)) {
    const timestamp = Date.parse(date + 'T00:00:00Z');
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0,10) !== date)
      throw Error('選書日の形式は YYYY-MM-DD です: ' + date);
    pins.set(timestamp / DAY, resolve([id])[0]);
  }
  const seasonal = seasons.map(key => resolve(config.seasons[key]));
  const picks = resolve(config.favorites);
  const recent = resolve(arrivals.flatMap(g => g.ids).slice(0, 24));
  const travel = entries.filter(e => e.region === '世界' &&
    (['歴史・古地図','街並み・3D'].includes(e.category) || /旅行|観光|街歩き|世界遺産|鉄道|ストリートビュー/.test(e.tags)));
  const science = entries.filter(e =>
    ['宇宙','地理・シミュレーション','環境・衛星'].includes(e.category) || /科学|統計/.test(e.tags));

  // Replay the same sequence on each device. Only the last appearance per ID is retained.
  let last = new Map();
  let through = EPOCH - 1;
  let lineup;
  function choose(day) {
    const month = new Date(day * DAY).getUTCMonth();
    const pools = [picks, seasonal[Math.floor(((month + 1) % 12) / 3)], recent, travel, science, entries];
    const categories = new Set();
    const reserved = new Set();
    for (let i = 1; i <= GAP; i++) if (pins.has(day+i)) reserved.add(pins.get(day+i));
    // Give the wildcard first choice after the editor every fifth day: otherwise
    // specialist shelves can monopolise a category such as historical maps.
    const order = day % 5 === 0 ? [0,5,1,2,3,4] : [0,1,2,3,4,5];
    const previous = new Map();
    const result = [];
    for (const slot of order) {
      const pool = pools[slot];
      function find(candidates, relax) {
        let selected, oldest = Infinity;
        const start = seed(day, slot) % candidates.length;
        for (let i = 0; i < candidates.length; i++) {
          const e = candidates[(start+i) % candidates.length];
          const when = last.get(e) ?? -Infinity;
          if (when === day || when >= oldest) continue;
          if (relax < 2 && (when >= day-GAP || reserved.has(e))) continue;
          if (relax === 0 && categories.has(e.category)) continue;
          selected = e;
          oldest = when;
          if (when === -Infinity) break;
        }
        return selected;
      }
      // Keep the theme even if the only eligible category is already represented.
      const pinned = slot === 0 && pins.get(day);
      const entry = pinned || find(pool,0) || find(pool,1) || find(entries,0) ||
        find(entries,1) || find(pool,2) || find(entries,2);
      if (!entry) throw Error('今日のおすすめには6件以上の地図が必要です');
      previous.set(entry, last.get(entry));
      last.set(entry,day);
      categories.add(entry.category);
      result[slot] = entry;
    }
    if (categories.size === pools.length) return result;

    // If two themes drew the same category, look for a category assignment
    // that keeps every theme and observes the same cooldown and reservations.
    const pinned = pins.get(day);
    const options = pools.map((pool, slot) => {
      if (slot === 0 && pinned) return [pinned];
      const byCategory = new Map();
      const start = seed(day, slot) % pool.length;
      for (let i = 0; i < pool.length; i++) {
        const e = pool[(start+i) % pool.length];
        const when = (previous.has(e) ? previous.get(e) : last.get(e)) ?? -Infinity;
        if (when >= day-GAP || reserved.has(e)) continue;
        if (!byCategory.has(e.category) || when < byCategory.get(e.category).when)
          byCategory.set(e.category, {e, when});
      }
      return [...byCategory.values()].sort((a,b) => a.when-b.when).map(({e}) => e);
    });
    const retry = [], used = new Set();
    function assign(index) {
      if (index === order.length) return true;
      const slot = order[index];
      for (const e of options[slot]) {
        if (used.has(e.category)) continue;
        used.add(e.category);
        retry[slot] = e;
        if (assign(index+1)) return true;
        used.delete(e.category);
      }
      return false;
    }
    if (!assign(0)) return result;
    for (const [e, when] of previous) {
      if (when === undefined) last.delete(e);
      else last.set(e,when);
    }
    for (const e of retry) last.set(e,day);
    return retry;
  }
  return function select(day) {
    if (day < through || day < EPOCH) {
      last = new Map();
      through = Math.min(day,EPOCH) - 1;
    }
    while (through < day) lineup = choose(++through);
    return lineup;
  };
}
