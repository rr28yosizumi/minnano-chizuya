import { matchesTech } from "./technology.mjs";
export const normalize = (s) =>
  String(s)
    .normalize("NFKC")
    .toLocaleLowerCase("ja")
    .replace(/[‐‑–—]/g, "-");
export function safeURL(value) {
  try {
    const u = new URL(value);
    return ["http:", "https:"].includes(u.protocol) && !u.username && !u.password
      ? value
      : null;
  } catch {
    return null;
  }
}
export const platformLabels = Object.freeze({
  web: "Web地図",
  ios: "iPhone・iPadアプリ",
  android: "Androidアプリ",
  desktop: "PCアプリ",
});
export const platformFilters = Object.freeze({
  web: "Web地図",
  mobile: "スマホアプリ",
  desktop: "PCアプリ",
  unknown: "未記録",
});
export function platformLinkLabel(key, url) {
  const host = new URL(url).hostname;
  if (key === "web") return "Web地図を開く";
  if (host === "apps.apple.com") return "App Store（iOS）";
  if (host === "play.google.com") return "Google Play（Android）";
  return platformLabels[key] + "の公式案内";
}
export class CatalogRepository {
  parse(data) {
    if (!Array.isArray(data?.entries) || typeof data.checked !== "string")
      throw Error("カタログ形式");
    const platformIndex = data.platforms ?? {};
    if (typeof platformIndex !== "object" || Array.isArray(platformIndex))
      throw Error("提供形態の形式");
    const ids = new Set();
    const entries = data.entries.map((row) => {
      if (
        !Array.isArray(row) ||
        row.length !== 10 ||
        row.some((v) => typeof v !== "string" || !v.trim())
      )
        throw Error("項目形式");
      const [
        id,
        title,
        category,
        region,
        type,
        description,
        caution,
        url,
        source,
        tags,
      ] = row;
      if (ids.has(id) || !safeURL(url) || !safeURL(source))
        throw Error("ID・URL形式");
      ids.add(id);
      const manifest = Object.hasOwn(platformIndex, id) ? platformIndex[id] : {};
      if (!manifest || typeof manifest !== "object" || Array.isArray(manifest))
        throw Error("提供形態の形式");
      const platforms = {};
      for (const [key, link] of Object.entries(manifest)) {
        if (!Object.hasOwn(platformLabels, key) || typeof link !== "string" || !link.startsWith("https://") || !safeURL(link))
          throw Error("提供形態・URL形式");
        platforms[key] = link;
      }
      const formatTerms = Object.keys(platforms).map((key) => platformLabels[key]);
      if (platforms.ios || platforms.android) formatTerms.push("スマホアプリ");
      return {
        id,
        title,
        category,
        region,
        type,
        description,
        caution,
        url,
        source,
        tags,
        platforms,
        text: normalize([...row.filter((_, i) => i !== 7 && i !== 8), ...formatTerms].join(" ")),
      };
    });
    if (Object.keys(platformIndex).some(id => !ids.has(id))) throw Error("提供形態のID");
    return {
      checked: data.checked,
      entries,
      categories: [...new Set(entries.map((x) => x.category))],
      regions: [...new Set(entries.map((x) => x.region))],
    };
  }
  async load(path) {
    const r = await fetch(path);
    if (!r.ok) throw Error("読み込み失敗");
    return this.parse(await r.json());
  }
}
export class SearchService {
  filter(
    entries,
    { q = "", category = "", region = "", platform = "", tech = "", favorites = false },
    saved = new Set(),
  ) {
    const terms = normalize(q).trim().split(/\s+/);
    return entries.filter(
      (e) =>
        matchesTech(e, tech) &&
        (!category || category === e.category) &&
        (!region || region === e.region) &&
        (!platform || (platform === "unknown" ? !Object.keys(e.platforms ?? {}).length
          : platform === "mobile"
          ? (e.platforms?.ios || e.platforms?.android)
          : (Object.hasOwn(platformFilters, platform) && e.platforms?.[platform]))) &&
        (!favorites || saved.has(e.id)) &&
        terms.every((t) => e.text.includes(t)),
    );
  }
}
export class FavoriteRepository {
  constructor(storage) {
    this.storage = storage;
    this.key = "map-atlas-favorites-v1";
    this.ids = this.read();
  }
  read() {
    try {
      const ids = JSON.parse(this.storage.getItem(this.key));
      return new Set(
        Array.isArray(ids) ? ids.filter((v) => typeof v === "string") : [],
      );
    } catch {
      return new Set();
    }
  }
  toggle(id) {
    if (this.ids.has(id)) this.ids.delete(id);
    else this.ids.add(id);
    try {
      this.storage.setItem(this.key, JSON.stringify([...this.ids]));
      return true;
    } catch {
      return false;
    }
  }
}
export const purposes = [
  { label: "旅先を歩く", category: "街並み・3D", tags: ["街", "都市", "歩道"] },
  {
    label: "昔の風景を知る",
    category: "歴史・古地図",
    tags: ["歴史", "古地図", "年代"],
  },
  {
    label: "空と海を眺める",
    category: "気象・海洋",
    tags: ["海", "雲", "気象"],
  },
  {
    label: "地形を読み解く",
    category: "基本地図",
    tags: ["地形", "標高", "等高線"],
  },
  {
    label: "自分の地図を作る",
    category: "地図づくり・開発",
    tags: ["編集", "作成", "可視化"],
  },
  {
    label: "地図で遊ぶ",
    category: "地図で遊ぶ",
    tags: ["ゲーム", "クイズ", "パズル"],
  },
];
export class RecommendationService {
  recommend(entries, purpose, region) {
    return entries
      .filter((e) => !region || e.region === region)
      .map((e) => {
        const tags = purpose.tags.filter((t) => e.tags.includes(t));
        const category = e.category === purpose.category;
        const reasons = [
          ...(category ? [e.category + "の分類"] : []),
          ...tags.map((t) => "「" + t + "」タグ"),
          ...(region ? [region + "が対象"] : []),
        ];
        return {
          entry: e,
          score: (category ? 5 : 0) + tags.length,
          reason: reasons.join("、"),
        };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);
  }
}
export class DialogueService {
  constructor(lines) {
    this.lines = lines;
  }
  select(state) {
    return this.lines[state] || this.lines.idle;
  }
}
export class CharacterController {
  constructor(dialogue) {
    this.dialogue = dialogue;
    this.state = "welcome";
  }
  change(state) {
    this.state = state;
    return this.dialogue.select(state);
  }
}
export class AssetRegistry {
  constructor(manifest) {
    this.files = new Map(
      manifest.map((e) => [e.filename, "assets/" + e.filename]),
    );
  }
  get(file) {
    return this.files.get(file);
  }
}
export class AnimationController {
  open(element) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    element.classList.add("unroll");
    element.inert = true;
    const finish = () => {
      element.inert = false;
      element.classList.remove("unroll");
    };
    const timer = setTimeout(finish, 660);
    element.addEventListener(
      "animationend",
      (e) => {
        if (e.animationName === "revealPaper") {
          clearTimeout(timer);
          finish();
        }
      },
      { once: false },
    );
  }
}
