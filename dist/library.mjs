import { platformFilters, SearchService } from "./domain.mjs";

export function counts(entries, key) {
  const groups = new Map();
  for (const entry of entries) {
    const value = entry[key];
    groups.set(value, (groups.get(value) || 0) + 1);
  }
  return [...groups].sort((a, b) => b[1] - a[1]);
}

export function formats(entries) {
  const search = new SearchService();
  return Object.keys(platformFilters).map(platform =>
    [platform, search.filter(entries, { platform }).length]);
}

export function historyStats(entries, arrivals) {
  const remaining = new Map(entries.map(e => [e.id, e]));
  const recent = [], dates = [];
  let unknown = 0;
  for (const { revision, ids } of arrivals) {
    const day = /(?:^|-)(\d{4}-\d\d-\d\d)$/.exec(revision)?.[1];
    const valid = day && Number.isFinite(Date.parse(day)) &&
      new Date(day).toISOString().startsWith(day);
    for (const id of ids) {
      const entry = remaining.get(id);
      if (!entry) continue;
      remaining.delete(id);
      if (recent.length < 5) recent.push(entry);
      if (valid) dates.push(day);
      else unknown++;
    }
  }
  dates.sort();
  const months = new Map();
  for (const date of dates) {
    const month = date.slice(0, 7);
    months.set(month, (months.get(month) || 0) + 1);
  }
  return { recent, unknown, absent: remaining.size, months: [...months],
    first: dates[0], last: dates.at(-1) };
}

// Rights are reviewed separately. A preview record alone can never enable an image.
function evidenceURL(value) {
  if (typeof value !== "string" || !value.startsWith("https://")) return false;
  try {
    const url = new URL(value);
    return url.href === value && !url.username && !url.password;
  } catch { return false; }
}

export function approvedImage(ledger, entry, file) {
  if (!Array.isArray(ledger) || typeof file !== "string" ||
      !/^preview-[a-z0-9][a-z0-9-]{0,100}\.(webp|png|jpg)$/.test(file) ||
      !file.startsWith("preview-" + entry.id + ".")) return null;
  const matches = ledger.filter(item => item?.id === entry.id || item?.file === file);
  const item = matches[0];
  if (matches.length !== 1 || (item.mode != null && item.mode !== "local") || item.id !== entry.id || item.url !== entry.url ||
      item.file !== file || item.status !== "approved" || item.publicDisplay !== true ||
      !evidenceURL(item.licenseUrl) || !evidenceURL(item.sourceUrl) ||
      ![item.basis, item.attribution].every(s => typeof s === "string" && s.trim() && s.length <= 180) ||
      typeof item.reviewedOn !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(item.reviewedOn) || !Number.isFinite(Date.parse(item.reviewedOn)) ||
      !new Date(item.reviewedOn).toISOString().startsWith(item.reviewedOn)) return null;
  return item;
}

// An approval is tied to one catalog URL, one static image and one metadata check.
function externalImage(ledger, entry, record) {
  if (!Array.isArray(ledger) || !["pending", "ok"].includes(record?.status)) return null;
  const rows = ledger.filter(item => item?.id === entry.id);
  const item = rows[0];
  if (rows.length !== 1 || item.mode !== "external" || item.file != null ||
      item.url !== entry.url || record.id !== entry.id || record.url !== entry.url ||
      item.observedAt !== record.fetchedAt || !item.observedAt ||
      item.allowHotlink !== true || item.thirdPartyCleared !== true ||
      item.status !== "approved" || item.publicDisplay !== true ||
      !evidenceURL(entry.url) || !evidenceURL(item.sourceUrl) || !evidenceURL(item.licenseUrl) ||
      ![item.basis, item.attribution].every(s => typeof s === "string" && s.trim() && s.length <= 180) ||
      typeof item.reviewedOn !== "string" || !/^\d{4}-\d\d-\d\d$/.test(item.reviewedOn) ||
      !Number.isFinite(Date.parse(item.reviewedOn)) ||
      !new Date(item.reviewedOn).toISOString().startsWith(item.reviewedOn) ||
      item.reviewedOn < record.fetchedAt.slice(0, 10)) return null;
  const image = new URL(item.sourceUrl);
  if (image.origin !== new URL(entry.url).origin || image.port || item.sourceUrl.length > 512 ||
      !/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,63}$/.test(image.hostname) ||
      /\.(?:local|internal|localhost|invalid|test|onion|arpa)$/.test(image.hostname) ||
      image.href !== image.origin + image.pathname ||
      !/^(?:\/[A-Za-z0-9_-][A-Za-z0-9_.-]*)+\.(?:png|jpe?g|webp)$/.test(image.pathname)) return null;
  return item;
}

export const previewLabels = Object.freeze({
  missing: "確認したページにOGPの記載なし",
  pending: "OGPあり・説明と画像は掲載保留",
  restricted: "取得条件により掲載を見合わせています。",
  unavailable: "掲載先の情報を取得できませんでした。",
  unchecked: "掲載先の情報は確認待ちです。",
});

export function previewFor(rows, entry, ledger = []) {
  if (!Array.isArray(rows)) return null;
  const matches = rows.filter(row => row?.id === entry.id);
  const row = matches[0];
  if (matches.length !== 1 || row.url !== entry.url || typeof row.status !== 'string' ||
      !(row.status === "ok" || Object.hasOwn(previewLabels, row.status))) return null;
  let label = previewLabels[row.status];
  if (["restricted", "unavailable", "unchecked"].includes(row.status))
    return { label, title: "", description: "", image: null };
  if (
      typeof row.fetchedAt !== "string" ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(row.fetchedAt) ||
      !Number.isFinite(Date.parse(row.fetchedAt)) ||
      new Date(row.fetchedAt).toISOString().replace(".000Z","Z") !== row.fetchedAt)
    return null;
  const field = (value, limit) => typeof value === "string" &&
    value.length <= limit ? value.trim() : "";
  const title = row.status === "missing" ? "" : field(row.title, 120);
  const description = row.status === "ok" ? field(row.description, 240) : "";
  const rights = row.status === "ok" && approvedImage(ledger, entry, row.image);
  const image = rights?.file ?? null;
  const external = externalImage(ledger, entry, row);
  if (external && row.status === "pending") label = "OGPあり・説明は掲載保留";
  if (row.status === "ok" && !title && !description && !image && !external) return null;
  return { title, description, image, date: row.fetchedAt.slice(0, 10),
    ...(label && { label }), ...(rights && { attribution: rights.attribution }),
    ...(external && { external: external.sourceUrl, attribution: external.attribution }) };
}
