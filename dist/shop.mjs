import { bindTechnology, survey, methods, services, sources, states, licenses, license,
  reasons, techFilters, matchesTech } from "./technology.mjs";
import { counts, formats, historyStats, previewFor } from "./library.mjs";
import { openBook, closeBook, restoreShelf } from "./reader.mjs";
import { createPortrait } from "./lyuka.mjs";
import { createSelector, japanDay, untilMidnight } from "./daily.mjs";
import { createFeed } from "./feed.mjs";
import {
  CatalogRepository,
  SearchService,
  FavoriteRepository,
  RecommendationService,
  CharacterController,
  DialogueService,
  AssetRegistry,
  AnimationController,
  purposes,
  platformLabels,
  platformFilters,
  platformLinkLabel,
} from "./domain.mjs";
const main = document.querySelector("main"),
  searcher = new SearchService(),
  advisor = new RecommendationService(),
  motion = new AnimationController();
let storage, previews, imageRights;
try {
  storage = window.localStorage;
} catch {}
const fav = new FavoriteRepository(storage);
const data = async (path) => {
  // Revalidate related JSON files together, including on repeat visits.
  const r = await fetch(path, {cache: "no-cache"});
  if (!r.ok) throw Error(path);
  return r.json();
};
const node = (tag, cls = "", ...children) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...children.filter((x) => x != null));
  return e;
};
function route(page, params = {}) {
  const p = new URLSearchParams();
  if (page !== "home") p.set("page", page);
  for (const [k, v] of Object.entries(params)) if (v) p.set(k, v);
  return p.size ? "?" + p : "./";
}
const anchor = (label, href, cls = "") =>
  Object.assign(node("a", cls, label), { href });
const button = (label, fn, cls = "") => {
  const b = node("button", cls, label);
  b.type = "button";
  b.addEventListener("click", fn);
  return b;
};
function outside(label, url) {
  const a = anchor(label, url, "external");
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.setAttribute("aria-label", label + "（別タブ）");
  return a;
}
function label(name, input) {
  return node("label", "field", node("span", "", name), input);
}
function select(values, current, empty) {
  const s = node("select");
  if (empty) s.add(new Option(empty, ""));
  values.forEach((v) => s.add(new Option(v, v)));
  s.value = current;
  return s;
}
function notify(message) {
  const e = document.querySelector("#notice");
  e.textContent = message;
  clearTimeout(notify.timeout);
  notify.timeout = setTimeout(() => (e.textContent = ""), 2400);
}
const pageSize = 12;
let catalog,
  assets,
  character,
  arrivals,
  recommendations,
  selectDaily,
  seasonalConfig,
  current,
  params,
  shown = pageSize;
const picture = (file, cls, alt = "") => {
  const e = new Image();
  e.className = cls;
  e.alt = alt;
  e.src = assets.get(file);
  e.loading = "lazy";
  return e;
};
const cats = [
  "基本地図",
  "歴史・古地図",
  "気象・海洋",
  "航空・船舶",
  "防災・地震",
  "環境・衛星",
  "インフラ・通信",
  "街並み・3D",
  "宇宙",
  "地理・シミュレーション",
  "地図づくり・開発",
  "地図で遊ぶ",
];
function art(category) {
  const i = cats.indexOf(category),
    file = "category-" + i + ".webp";
  return assets.get(file)
    ? picture(file, "engraving")
    : node("span", "engraving glyph", "✥");
}
function illustratedPlate(category) {
  const file = "plate-" + cats.indexOf(category) + ".webp";
  return assets.get(file)
    ? picture(file, "engraving atlas-plate", category + "の分類挿絵")
    : art(category);
}
let portrait;
function speak(state) {
  const text = character.change(state);
  for (const el of document.querySelectorAll(".speech")) {
    if (el.dataset.state === state) continue;
    el.dataset.state = state;
    portrait.setState(state);
    const line = el.querySelector(".line");
    if (line.textContent !== text) line.textContent = text;
  }
}
function clerk(state, hero = false) {
  portrait = createPortrait(assets, state);
  const name = node("strong", "clerk-name", "地図屋のリュカ");
  const line = node("span", "line", character.change(state));
  const box = node(
    "aside",
    "speech " + (hero ? "hero-clerk" : "inline-clerk"),
    portrait.root,
    node("div", "bubble", name, line),
  );
  box.dataset.state = state;
  return box;
}
function heading(title, meta) {
  return node(
    "div",
    "section-title",
    node(
      "div",
      "section-heading",
      node("span", "floret", "✥"),
      node("h2", "", title),
    ),
    meta || null,
  );
}
function searchForm() {
  const input = node("input");
  input.type = "search";
  input.id = "search";
  input.name = "q";
  input.maxLength = 200;
  input.placeholder = "地図名・キーワードで探す";
  input.setAttribute("aria-label", "地図名・キーワード");
  const page = node("input");
  page.type = "hidden";
  page.name = "page";
  page.value = "maps";
  const go = node("button", "search-go", "検索");
  const f = node(
    "form",
    "hero-search",
    node("span", "magnify"),
    page,
    input,
    go,
  );
  f.action = "./";
  return f;
}
function favorite(e, onToggle) {
  const b = button(
    "",
    () => {
      const persisted = fav.toggle(e.id);
      if (onToggle) {
        refresh();
        onToggle();
      } else if (
        current === "favorites" ||
        document.querySelector("#onlyFav")?.checked
      ) {
        renderListResults();
        (results.querySelector("[data-favorite]") || document.querySelector("#search"))?.focus();
      } else refresh();
      if (current === "home") {
        for (const copy of main.querySelectorAll("[data-favorite]")) {
          if (copy.dataset.favorite === e.id) copy.refreshFavorite();
        }
      }
      if (persisted && fav.ids.has(e.id)) {
        portrait.celebrate(character.dialogue.select("happy"));
      }
      notify(
        persisted
          ? fav.ids.has(e.id)
            ? "地図棚に保存しました"
            : "地図棚から外しました"
          : "この画面のみに保存しました。端末の保存設定をご確認ください。",
      );
    },
    "star",
  );
  b.dataset.favorite = e.id;
  function refresh() {
    const has = fav.ids.has(e.id);
    b.textContent = has ? "♥" : "♡";
    b.setAttribute("aria-pressed", String(has));
    b.setAttribute(
      "aria-label",
      e.title + "をお気に入り" + (has ? "から外す" : "に登録"),
    );
  }
  b.refreshFavorite = refresh;
  refresh();
  return b;
}
function openEntry(e) {
  if (e.platforms.web) return outside("Web地図を開く ↗", e.platforms.web);
  const hasApp = e.platforms.ios || e.platforms.android || e.platforms.desktop;
  return hasApp
    ? anchor("アプリの案内", route("detail", { id: e.id }), "detail-link")
    : outside("サイトを開く ↗", e.url);
}
function entryLinks(e) {
  return [
      ...(Object.keys(e.platforms).length
        ? Object.entries(e.platforms).map(([key, url]) => outside(platformLinkLabel(key, url) + " ↗", url))
        : [outside("サイトを開く ↗", e.url)]),
      outside("出典・仕様を確認 ↗", e.source),
  ];
}

function entryFacts(e, figure) {
  const dl = node("dl", "facts");
  if (e.id === "gsi") {
    const loadTile = button("標準地図を表示", () => {
      loadTile.disabled = true;
      const tile = new Image(256, 256);
      tile.alt = "国土地理院の標準地図タイル";
      tile.referrerPolicy = "no-referrer";
      tile.onload = () =>
        figure.replaceChildren(
          tile,
          node(
            "figcaption",
            "",
            outside("出典：国土地理院（地理院タイル）", e.source),
          ),
        );
      tile.onerror = () => {
        loadTile.disabled = false;
        notify("標準地図を取得できませんでした。");
      };
      tile.src = "https://cyberjapandata.gsi.go.jp/xyz/std/14/14552/6451.png";
    });
    figure.append(loadTile);
  }
  for (const [k, v] of [
    ["データの特性", e.type],
    ["対象地域", e.region],
    ["提供形態", Object.keys(e.platforms).map(key => platformLabels[key]).join("・") || "未確認"],
    ["注意事項", e.caution],
    ["検索タグ", e.tags],
    ["カタログ確認日", catalog.checked],
  ])
    dl.append(node("dt", "", k), node("dd", "", v));
  return dl;
}

const bindings = ["navy","wine","jade","navy","wine","jade","navy","wine","navy","jade","wine","jade"];

function bookVolume(category, name, href, subject, caption, action, label) {
  const index = cats.indexOf(category);
  const cover = anchor("", href, "cover");
  cover.setAttribute("aria-label", label ?? (action ? name + "の詳細" : name + "の地図一覧（" + caption + "）"));
  const title = node("strong", "", name);
  const weight = [...name].reduce((n,c) => n + (c.charCodeAt(0) < 128 ? .58 : 1), 0);
  title.className = weight <= 7 ? "short" : weight > 29 ? "long" : "";
  cover.append(subject, title);
  if (index > 2 || index < 0) {
    const plate = illustratedPlate(category);
    plate.className = "inlay";
    const icon = art(category);
    icon.className = "emblem";
    cover.append(plate, icon);
  }
  cover.append(node("small", "", caption));
  return node("div", "volume " + (bindings[index] || "navy"), node("h3", "", cover), action);
}

function bookCard(e) {
  const href = route("detail", { id: e.id });
  const subject = node("span", "subject", node("span","",e.category), node("span","",e.region));
  const volume = bookVolume(e.category, e.title, href, subject, "分類の挿絵", favorite(e));
  const label = node("div","book-label",node("p","summary",e.description));
  const formats = Object.keys(e.platforms).map(key => platformLabels[key]);
  if (formats.length) label.append(node("div","formats",formats.join(" ・ ")));
  label.append(node("div","book-actions",anchor("詳細",href,"read-book"),openEntry(e),outside("出典 ↗",e.source)));
  const item = node("article","edition-book",volume,node("div","plank"),label);
  item.dataset.entry = e.id;
  return item;
}

let listQuery;
function technologyLedger(entries, categories) {
  const pct = n => (entries.length ? (n * 100 / entries.length).toFixed(1) : "0") + "%";
  const panel = node("section", "tech-ledger", node("h2", "", "地図の描画技術"),
    node("p", "", "全" + entries.length + "冊が分母です。複数の技術を使う地図は項目ごとに1冊と数えます。リンクから一覧を開けます。"));
  const coverage = node("div", "coverage");
  for (const [key,name] of Object.entries(states)) {
    const n = entries.filter(e => matchesTech(e,key)).length;
    const link = anchor(name,route("maps",{tech:key}));
    link.append(node("strong","",n + "冊"),node("small","",pct(n)));
    coverage.append(link);
  }
  panel.append(coverage,node("p","","確定には作者の説明や埋め込みなどの根拠があります。推定のみはライブラリ参照などの手掛かりがある本です。資料集は対象外、取得できなかった本は調査制限に含めます。"));
  function graph(title,labels,all = false) {
    const rows = survey(entries,labels);
    const part = node("section","tech-counts",node("h3","",title));
    const max = rows[0]?.count || 1;
    for (const {key,name,count,confirmed,estimated} of rows) {
      if (!count && !all) continue;
      const line = anchor("",route("maps",{tech:key}),"tech-row");
      const bar = node("span","tech-track");
      for (const n of [confirmed,estimated]) {
        const segment = node("span");
        segment.style.width = n * 100 / max + "%";
        bar.append(segment);
      }
      line.append(node("b","",name),node("span","",count + "冊（" + pct(count) + "）"),
        bar,node("small","","確定 " + confirmed + " ／ 推定 " + estimated));
      part.append(line);
    }
    return part;
  }
  panel.append(node("div","tech-columns",graph("描画エンジン・SDK",methods,true),
    node("div","",graph("描画技術のライセンス区分",licenses,true),
      node("p","","OSSは公開ライセンスのあるライブラリです。サービスの料金・地図データの利用条件とは別です。版で条件が変わる場合、版が不明なら区分不明とします。"),
      graph("提供プラットフォーム",services),graph("背景地図・データ提供元",sources))));
  const trend = node("section","tech-trend",node("h3","","カテゴリごとの描画技術"),
    node("p","","各分類で確定または推定できた冊数と、件数の多い技術を最大3つ表示します。"));
  for (const category of categories) {
    const group = entries.filter(e => e.category === category);
    const total = group.filter(e => ["confirmed","estimated"].includes(e.technology?.state)).length;
    const row = node("div","trend-line",node("b","",category + "　" + total + " / " + group.length + "冊"));
    for (const {key,name,count} of survey(group,methods).filter(x => x.count).slice(0,3))
      row.append(anchor(name + " " + count + "冊",route("maps",{category,tech:key})));
    trend.append(row);
  }
  panel.append(trend);
  return panel;
}

function techDetails(entry) {
  const {state,facts,date} = entry.technology;
  const detail = node("details","tech-info",node("summary","","地図の描画技術　" + states[state]));
  if (!facts.length) detail.append(node("p","","描画技術を確認できる記録はありません。"));
  for (const f of facts) {
    const group = methods[f.tag] ? "描画" : services[f.tag] ? "基盤" : "データ";
    const title = group + " ｜ " + techFilters[f.tag] + (f.version ? " " + f.version : "");
    detail.append(node("p","",node("b","",title),
      (f.confidence === "confirmed" ? "確定" : "推定") +
      (methods[f.tag] ? "・" + licenses[license(f)] : ""), "　",
      outside(reasons[f.kind] + " ↗",f.source)));
  }
  if (date) detail.append(node("small","","調査日 " + date + "（UTC）"));
  return detail;
}

function stats() {
  pageHead("蔵書の記録");
  const { entries, categories } = catalog;
  const { months, recent, first, last, unknown, absent } = historyStats(entries, arrivals);
  function chart(title, rows, key, note) {
    const panel = node("section", "", node("h2", "", title), note && node("p", "", note));
    const max = Math.max(1, ...rows.map(([, n]) => n));
    if (!rows.length) panel.append(node("p", "", "記録なし"));
    for (const [value, n] of rows) {
      const label = key === "platform" ? platformFilters[value] : value;
      const row = key ? anchor(label, route("maps", { [key]: value }), "tally")
        : node("div", "tally", label);
      const bar = node("span", "measure");
      bar.style.setProperty("--share", (100 * n / max) + "%");
      row.append(bar, node("strong", "", n + "冊"));
      panel.append(row);
    }
    return panel;
  }
  main.append(node("div", "wrap ledger",
    node("p", "ledger-total", "蔵書総数 ", node("strong", "", entries.length + "冊"),
      "　全" + categories.length + "カテゴリ"),
    chart("カテゴリ別", counts(entries, "category"), "category", "項目を選ぶと地図一覧が開きます。"),
    node("div", "",
      chart("対象地域", counts(entries, "region"), "region", "「世界」は分類名で、全世界の網羅を示しません。"),
      chart("提供形態", formats(entries), "platform", "複数形態は重複集計。未記録は提供形態の登録がない地図です。")),
    chart("月別の入荷", months, null,
      (first ? "日付確定分 " + first + " 〜 " + last : "確定日なし") +
      "（日付不明 " + unknown + "冊・履歴なし " + absent + "冊を除く）"),
    node("section", "", node("h2", "", "最近入荷した地図"),
      ...(recent.length ? recent.map(e => anchor(e.title, route("detail", { id: e.id }), "new-title")) : ["記録なし"])),
    technologyLedger(entries, categories)));
}

const remoteKey = "map-shop-external-images";
function remotePreference() {
  try { return storage?.getItem(remoteKey) === "yes"; }
  catch { return false; }
}

function previewArt(page, meta, entry) {
  const art = node("div", "preview-art");
  const credit = node("small");
  const option = node("input");
  option.type = "checkbox";
  option.checked = remotePreference();
  const choice = node("label", "preview-choice", option, "許可済みの外部画像を読み込む");
  const hint = node("small", "", "この端末の全ての本に適用します。本を開くと画像の提供元にIPアドレスなどが送信されます。");
  hint.id = "preview-privacy";
  option.setAttribute("aria-describedby", hint.id);
  const status = node("small");
  status.role = "status";
  const remote = meta?.external;
  let loading, failed = false;
  function reset() {
    if (loading) {
      loading.onload = loading.onerror = null;
      loading.removeAttribute("src");
      loading = null;
    }
    art.replaceChildren(illustratedPlate(entry.category));
    credit.textContent = entry.category + "の分類挿絵";
  }
  function display() {
    reset();
    if (!page.closest("dialog[open]") || failed) return;
    if (remote && !option.checked) return;
    if (!remote && !meta?.image) return;
    const image = loading = new Image();
    image.alt = entry.title + "の提供画像";
    image.referrerPolicy = "no-referrer";
    if (remote) image.crossOrigin = "anonymous";
    image.onerror = () => {
      failed = true;
      reset();
      status.textContent = "画像を読み込めなかったため、分類挿絵を表示しています。";
    };
    image.onload = () => {
      if (loading !== image || !page.closest("dialog[open]")) return;
      const link = outside(entry.title + "の掲載先を開く", entry.url);
      link.replaceChildren(image);
      link.referrerPolicy = "no-referrer";
      art.replaceChildren(link);
      credit.textContent = meta.attribution;
    };
    image.src = remote || "assets/" + meta.image;
  }
  option.onchange = () => {
    try { storage.setItem(remoteKey, option.checked ? "yes" : "no"); }
    catch { status.textContent = "この端末では設定を保存できません。"; }
    if (remote) display();
  };
  page.append(art, credit);
  page.startImages = display;
  page.stopImages = reset;
  return node("div", "preview-settings", choice, hint,
    node("small", "", remote ? "画像の提供元　" + new URL(remote).hostname : "この本に許可済みの外部画像はありません。"), status);
}

function previewPage(entry) {
  const meta = previewFor(previews, entry, imageRights);
  const page = node("section", "preview", node("h3", "", "掲載先のプレビュー"));
  page.tabIndex = 0;
  page.setAttribute("aria-label", "掲載先のプレビュー");
  const settings = previewArt(page, meta, entry);
  if (meta?.title || meta?.description) {
    page.append(node("p", "", "提供元が設定したOGP（抜粋）"),
      meta.title && node("strong", "", meta.title),
      meta.description && node("p", "", meta.description));
  } else {
    page.append(node("strong", "", entry.title));
  }
  if (!meta || meta.label) page.append(node("p", "", meta?.label || "掲載先の情報は未収録です。"));
  page.append(node("small", "", "提供元・出典　" + new URL(entry.url).hostname),
    node("small", "", entry.url),
    meta?.date && node("small", "", "取得日 " + meta.date + "（UTC）・地図の動作は未確認"), settings);
  return page;
}

function showBook(trigger) {
  const item = trigger.closest("[data-entry]");
  const entry = catalog.entries.find(e => e.id === item.dataset.entry);
  const figure = node("div", "book-tile");
  const facts = entryFacts(entry,figure);
  const body = [node("b","","リュカの紹介"),node("p","",entry.description),figure,facts,techDetails(entry)];
  const related = catalog.entries.filter(e => e.category === entry.category && e.id !== entry.id).slice(0,3);
  if (related.length) body.push(node("details","related-books",node("summary","","関連する地図"),
    ...related.map(e => anchor(e.title,route("detail",{id:e.id})))));
  const bookmark = favorite(entry, () => item.querySelector("[data-favorite]").refreshFavorite());
  const oldTitle = document.title;
  document.title = entry.title + "｜みんなの地図屋さん";
  openBook(item.querySelector(".volume"),trigger,entry,body,entryLinks(entry),bookmark,previewPage(entry),()=>{
    document.title = oldTitle;
    if (item.closest("#cards") && filters.favorites && !fav.ids.has(entry.id)) {
      const index = Array.from(results.children).indexOf(item);
      renderListResults();
      (results.children[index]?.querySelector(".cover") || results.lastElementChild?.querySelector(".cover")
        || document.querySelector("#search")).focus({preventScroll:true});
    }
  });
}

// Only the mounted homepage owns a timer and global visibility listeners.
let stopCarousel;
function enableRotation(section, advance) {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const control = button("", () => {
    paused = !paused;
    update();
  }, "atlas-play");
  let paused = motion.matches;
  let timer;
  let visible = false;
  let hovering = false;
  let touching = false;
  function update() {
    clearTimeout(timer);
    control.textContent = paused ? "▶" : "Ⅱ";
    control.ariaLabel = paused ? "自動送りを再開" : "自動送りを一時停止";
    control.title = control.ariaLabel;
    if (paused || !visible || document.hidden || hovering || touching ||
        section.querySelector(":focus-visible:not(.atlas-play)") ||
        document.querySelector("#reader").open) return;
    timer = setTimeout(() => {
      advance();
      update();
    }, 8000);
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  });
  observer.observe(section);
  section.append(control);
  const controller = new AbortController();
  const options = {signal: controller.signal};
  section.addEventListener("pointerenter", e => { hovering = e.pointerType === "mouse"; update(); });
  section.addEventListener("pointerleave", () => { hovering = false; update(); });
  section.addEventListener("touchstart", () => { touching = true; update(); }, {passive:true});
  for (const event of ["touchend", "touchcancel"]) {
    section.addEventListener(event, () => { touching = false; update(); });
  }
  section.addEventListener("focusin", update);
  section.addEventListener("focusout", () => queueMicrotask(update));
  document.addEventListener("visibilitychange", update, options);
  document.querySelector("#reader").addEventListener("close", update, options);
  motion.addEventListener("change", () => { paused = motion.matches; update(); }, options);
  update();
  return () => {
    controller.abort();
    observer.disconnect();
    clearTimeout(timer);
  };
}

function showcase(host, clerkPortrait) {
  const line = host.querySelector(".line");
  const rail = node("div", "atlas-rail");
  rail.tabIndex = 0;
  rail.setAttribute("aria-label", "おすすめの地図を横にスクロール");
  const title = node("h2", "atlas-title", "リュカのおすすめ");
  const section = node("section", "atlas-show", title, rail);
  section.setAttribute("aria-label", "リュカのおすすめ");
  section.setAttribute("aria-roledescription", "カルーセル");
  const reader = document.querySelector("#reader");
  const events = new AbortController();
  const options = {signal: events.signal};
  const byId = new Map(catalog.entries.map(e => [e.id, e]));
  const fresh = arrivals.flatMap(group => group.ids).slice(0, 24);
  const sessionKey = "map-atlas-feed-v2", recentKey = "map-atlas-feed-recent-v1";
  let feed, slides = [], displayedDay, selected = -1, introduced = -1, settled, midnight, restoring = false;
  let recent = [];
  try {
    const saved = JSON.parse(storage.getItem(recentKey) || "[]");
    if (Array.isArray(saved)) recent = saved.filter(id => byId.has(id)).slice(-100);
  } catch {}
  function save() {
    try {
      sessionStorage.setItem(sessionKey, JSON.stringify({day: displayedDay, order: feed.sequence, selectedId: feed.sequence[selected]}));
    } catch {}
  }
  function selectSlide(index) {
    if (!slides[index] || selected === index) return;
    if (slides[selected]) {
      slides[selected].inert = true;
      slides[selected].removeAttribute("data-active");
    }
    selected = index;
    slides[index].inert = false;
    prev.disabled = index === 0;
    slides[index].setAttribute("data-active", "");
    save();
  }
  function introduce(index) {
    if (!slides[index] || introduced === index) return;
    introduced = index;
    const entry = byId.get(feed.sequence[index]);
    clerkPortrait.setState(index === 0 || fresh.includes(entry.id) ? "recommend" : "idle");
    line.textContent = recommendations[entry.id] || `「${entry.title.split("｜")[0]}」を開いてみませんか？`;
    recent = [...recent.filter(id => id !== entry.id), entry.id].slice(-100);
    try { storage.setItem(recentKey, JSON.stringify(recent)); } catch {}
    save();
  }
  function makeSlide(entry, i) {
    const book = bookCard(entry);
    const label = book.querySelector(".book-label");
    label.prepend(node("strong", "daily-index", i === 0 ? "今日の一冊" : entry.category));
    const slide = node("div", "atlas-page daily-book", book);
    slides.push(slide);
    slide.inert = true;
    slide.setAttribute("role", "group");
    slide.setAttribute("aria-label", (i + 1) + "冊目　" + entry.title);
    rail.append(slide);
  }
  function appendBatch() {
    const start = slides.length;
    for (let i = start; i < start + 12; i++) {
      const entry = byId.get(feed.sequence[i]) || feed.next();
      if (!entry) break;
      makeSlide(entry, i);
    }
    save();
  }
  let destination;
  function go(index, behavior = "auto") {
    if (index >= catalog.entries.length) return reset(japanDay(), false);
    if (index >= slides.length) appendBatch();
    if (!slides[index]) return;
    destination = index;
    selectSlide(index);
    rail.scrollTo({left: index * rail.clientWidth, behavior});
    scheduleIntroduction();
  }
  const prev = button("‹", () => go(selected - 1), "atlas-prev");
  const next = button("›", () => go(selected + 1), "atlas-next");
  prev.ariaLabel = "前のおすすめ";
  next.ariaLabel = "次のおすすめ";
  section.append(prev, next);
  section.addEventListener("keydown", ev => {
    if (!["ArrowLeft", "ArrowRight"].includes(ev.key)) return;
    ev.preventDefault();
    rail.focus({preventScroll:true});
    go(selected + (ev.key === "ArrowLeft" ? -1 : 1));
  });
  function visibleIndex() {
    return Math.max(0, Math.min(slides.length - 1, Math.round(rail.scrollLeft / rail.clientWidth)));
  }
  function scheduleIntroduction() {
    clearTimeout(settled);
    settled = setTimeout(() => {
      if (!rail.isConnected || reader.open) return;
      destination = undefined;
      selectSlide(visibleIndex());
      introduce(selected);
      if (selected >= slides.length - 3 && slides.length < catalog.entries.length) appendBatch();
    }, 180);
  }
  rail.addEventListener("scroll", () => {
    if (restoring || reader.open) return;
    if (destination == null) selectSlide(visibleIndex());
    scheduleIntroduction();
  }, {passive: true});
  // Capture the clicked cover before the global link handler opens the reader.
  // A partly visible next book may be clicked before scrolling has settled.
  rail.addEventListener("click", ev => {
    const detail = ev.target.closest("a[href]");
    if (!detail || detail.target === "_blank" || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey ||
        new URL(detail.href).searchParams.get("page") !== "detail") return;
    const index = slides.indexOf(detail.closest(".daily-book"));
    if (index < 0) return;
    clearTimeout(settled);
    go(index, "instant");
    clearTimeout(settled);
    introduce(index);
  }, {capture: true});
  const resize = new ResizeObserver(() => {
    if (!restoring && selected >= 0) go(selected, "instant");
  });
  resize.observe(rail);
  function reset(day, restore) {
    restoring = true;
    clearTimeout(settled);
    displayedDay = day;
    let saved;
    try { if (restore) saved = JSON.parse(sessionStorage.getItem(sessionKey)); } catch {}
    const first = selectDaily(day)[0];
    const order = saved?.day === day && Array.isArray(saved.order) && saved.order[0] === first?.id
      ? saved.order : (first ? [first.id] : []);
    const month = new Date(day * 86400000).getUTCMonth();
    const season = ["winter", "spring", "summer", "autumn"][Math.floor(((month + 1) % 12) / 3)];
    feed = createFeed(catalog.entries, {order, recent, fresh, seasonal: seasonalConfig?.[season]});
    const target = order === saved?.order ? Math.max(0, feed.sequence.indexOf(saved.selectedId)) : 0;
    slides = [];
    selected = -1;
    introduced = -1;
    rail.replaceChildren();
    do { appendBatch(); } while (slides.length <= target && slides.length < catalog.entries.length);
    selectSlide(target);
    introduce(target);
    requestAnimationFrame(() => {
      if (!events.signal.aborted) {
        go(target, "instant");
        restoring = false;
      }
    });
  }
  function refreshDay() {
    clearTimeout(midnight);
    const now = +new Date(), day = japanDay(now);
    midnight = setTimeout(refreshDay, untilMidnight(now));
    // A visitor already browsing can finish without losing their place at midnight.
    if (day === displayedDay || reader.open || (displayedDay != null && (document.hidden || selected > 0))) return;
    reset(day, displayedDay == null);
  }
  refreshDay();
  document.addEventListener("visibilitychange", refreshDay, options);
  window.addEventListener("pageshow", refreshDay, options);
  reader.addEventListener("close", refreshDay, options);
  const stopRotation = enableRotation(section, () => go(selected + 1));
  stopCarousel = () => {
    clearTimeout(midnight);
    clearTimeout(settled);
    events.abort();
    stopRotation();
    resize.disconnect();
  };
  return section;
}

function homeShelf(title, kind, items) {
  const shelf = node("div", "home-shelf", ...items);
  const header = heading(title);
  for (const direction of [-1, 1]) {
    const move = button(direction < 0 ? "‹" : "›", () => {
      shelf.scrollBy({left: direction * shelf.clientWidth});
    }, "round");
    move.ariaLabel = title + (direction < 0 ? "を左に移動" : "を右に移動");
    header.append(move);
  }
  return node("section", "wrap shelf-section " + kind, header, shelf);
}

function guideBook(category, title, index, href, caption, label) {
  const subject = node("span", "subject", "第 " + (index + 1) + " 巻");
  const volume = bookVolume(category, title, href, subject, caption, null, label);
  return node("article", "edition-book", volume, node("div", "plank"));
}
function home() {
  main.append(node("section", "home-tools", searchForm(),
    node("div", "hero-actions",
      anchor("地図一覧を見る", route("maps")),
      anchor("リュカに相談する", route("consult")))));
  const guides = purposes.map(({category, label}, i) =>
    guideBook(category, label, i, route("consult", {purpose: String(i)}),
      "リュカに相談する", label + "（リュカに相談する）"));
  const newest = arrivals.flatMap(group => group.ids)
    .map(id => catalog.entries.find(e => e.id === id))
    .filter(Boolean).slice(0, 3);
  main.append(
    homeShelf("新しく入荷した地図", "arrivals", newest.map(bookCard)),
    homeShelf("目的から地図を探す", "guide-shelf purposes", guides),
  );
}
function pageHead(title, back = anchor("店の入口", route("home"), "crumb")) {
  main.append(
    node(
      "div",
      "wrap page-heading",
      back,
      node("h1", "", title),
    ),
  );
}
let filters, view, results;
function list() {
  const saved = current === "favorites";
  pageHead(saved ? "お気に入りの地図棚" : "地図一覧");
  const read = (key, allowed) =>
    allowed.includes(params.get(key)) ? params.get(key) : "";
  filters = {
    q: (params.get("q") || "").slice(0, 200),
    category: read("category", catalog.categories),
    region: read("region", catalog.regions),
    platform: read("platform", Object.keys(platformFilters)),
    tech: read("tech", Object.keys(techFilters)),
    favorites: saved || params.get("favorites") === "1",
  };
  let chosenView = ["list", "cards"].includes(params.get("view"))
    ? params.get("view")
    : "";
  view = chosenView || "cards";
  const input = node("input");
  input.type = "search";
  input.id = "search";
  input.maxLength = 200;
  input.placeholder = "地図名・キーワードで探す";
  input.value = filters.q;
  const region = select(catalog.regions, filters.region, "すべての地域");
  region.id = "region";
  const platform = node("select");
  platform.id = "platform";
  for (const [key, name] of [["", "すべての提供形態"], ...Object.entries(platformFilters)]) {
    const option = node("option", "", name);
    option.value = key;
    platform.append(option);
  }
  platform.value = filters.platform;
  const tech = node("select");
  tech.id = "tech";
  tech.append(node("option","","すべての技術・判定"));
  tech.firstChild.value = "";
  for (const [name, values] of [["判定",states],["描画",methods],["区分",licenses],["基盤",services],["データ",sources]]) {
    const group = node("optgroup");
    group.label = name;
    for (const [key,text] of Object.entries(values))
      group.append(Object.assign(node("option","",text), {value:key}));
    tech.append(group);
  }
  tech.value = filters.tech;
  const techField = label("描画技術・基盤", tech);
  techField.classList.add("tech-field");
  const only = node("input");
  only.type = "checkbox";
  only.id = "onlyFav";
  only.checked = filters.favorites;
  const changes = () => {
    shown = pageSize;
    filters.q = input.value;
    view = chosenView || "cards";
    filters.region = region.value;
    filters.platform = platform.value;
    filters.tech = tech.value;
    filters.favorites = saved || only.checked;
    sync();
    renderListResults();
  };
  const reset = button("条件をリセット", () => {
    filters.category = "";
    input.value = "";
    region.value = "";
    platform.value = "";
    tech.value = "";
    only.checked = saved;
    changes();
    input.focus();
  });
  reset.id = "reset";
  const chips = node("div", "chips");
  for (const cat of ["", ...catalog.categories]) {
    const b = button(
      cat || "すべて",
      () => {
        filters.category = cat;
        changes();
      },
      "chip",
    );
    b.dataset.category = cat;
    chips.append(b);
  }
  const fields = node(
    "div",
    "fields",
    label("キーワード", input),
    label("地域", region),
    label("提供形態", platform),
    saved ? null : node("label", "check", only, " お気に入りのみ"),
    reset,
    techField,
  );
  main.append(node("section", "wrap finder", chips, fields));
  input.oninput = changes;
  region.onchange = changes;
  platform.onchange = changes;
  tech.onchange = changes;
  only.onchange = changes;
  const count = node("p");
  count.id = "count";
  count.setAttribute("role", "status");
  const toggles = node("div", "switch");
  for (const [key, txt] of [
    ["cards", "表紙"],
    ["list", "リスト"],
  ]) {
    const b = button(txt, () => {
      view = key;
      chosenView = key;
      sync();
      renderListResults();
    });
    b.dataset.view = key;
    toggles.append(b);
  }
  results = node("div", "grid");
  results.id = "cards";
  main.append(
    node(
      "section",
      "wrap results",
      node("div", "result-head", count, toggles),
      results,
    ),
  );
  renderListResults();
}
function shelfIndex() {
  const shelf = node(
    "aside",
    "shelf-index",
    node("h2", "", "コレクションボード"),
  );
  const entries = catalog.entries.filter((e) => fav.ids.has(e.id));
  shelf.append(node("p", "", "保存した地図　" + entries.length + " 枚"));
  for (const category of catalog.categories) {
    const total = entries.filter((e) => e.category === category).length;
    if (total)
      shelf.append(
        anchor(
          category + "　" + total,
          route("favorites", { category }),
          "index-category",
        ),
      );
  }
  shelf.append(anchor("地図を探す", route("maps"), "index-category"));
  return shelf;
}
function sync() {
  const { q, category, region, platform, tech, favorites } = filters;
  history.replaceState(
    null,
    "",
    route(current, {
      q,
      category,
      region,
      platform,
      tech,
      favorites: favorites ? "1" : "",
      view: filters.q.trim() || view === "list" ? view : "",
    }),
  );
}
function renderListResults() {
  const rows = searcher.filter(catalog.entries, filters, fav.ids);
  if (
    current === "maps" &&
    !filters.q.trim() &&
    !filters.category &&
    !filters.region &&
    !filters.platform &&
    !filters.tech &&
    !filters.favorites
  ) {
    // The shop window shows one book from each shelf before the rest of the catalogue.
    const shelves = new Map();
    rows.forEach((entry) => {
      if (!shelves.has(entry.category)) shelves.set(entry.category, entry.id);
    });
    const featured = new Set(shelves.values());
    rows.sort(
      (a, b) => Number(featured.has(b.id)) - Number(featured.has(a.id)),
    );
  }
  const title = document.querySelector(".page-heading h1");
  if (title && current === "maps")
    title.textContent = filters.q.trim()
      ? "「" + filters.q.trim() + "」の検索結果"
      : "地図一覧";
  speak(rows.length ? "idle" : "surprise");
  document.querySelector("#count").textContent =
    rows.length + " / " + catalog.entries.length + " 件";
  document
    .querySelectorAll("[data-category]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", b.dataset.category === filters.category),
    );
  document
    .querySelectorAll("[data-view]")
    .forEach((b) => b.setAttribute("aria-pressed", b.dataset.view === view));
  results.className = view === "list" ? "bookcase rows" : "bookcase";
  results.replaceChildren(...rows.slice(0, shown).map(bookCard));
  if (current === "favorites") {
    document.querySelector(".shelf-index")?.remove();
    results.after(shelfIndex());
  }
  if (!rows.length)
    results.append(
      node(
        "p",
        "empty",
        filters.favorites
          ? "条件に合うお気に入りがありません。♡で地図を棚に保存できます。"
          : "条件に合う地図がありません。キーワードや絞り込み条件を変えてください。",
      ),
    );
  document.querySelector("#more")?.remove();
  if (rows.length > shown) {
    const more = button(
      "続きを表示（残り " + (rows.length - shown) + " 件）",
      () => {
        const start = shown;
        shown += pageSize;
        results.append(...rows.slice(start, shown).map(bookCard));
        if (shown >= rows.length) more.remove();
        else more.textContent = "続きを表示（残り " + (rows.length - shown) + " 件）";
        results.children[start]?.querySelector("h3 a")?.focus();
      },
      "primary",
    );
    more.id = "more";
    results.parentElement.append(more);
  }
}
function detail() {
  const e = catalog.entries.find((e) => e.id === params.get("id"));
  if (!e) {
    pageHead("地図が見つかりません");
    main.append(anchor("地図一覧へ", route("maps"), "wrap missing-map"));
    return;
  }
  const back = button(
    "一覧に戻る",
    () => {
      if (history.state?.fromList) history.back();
      else location.href = route("maps");
    },
    "crumb",
  );
  pageHead(e.title, back);
  const paper = node("article", "paper");
  paper.append(
    node(
      "div",
      "card-top",
      node("span", "tag", e.category),
      node("span", "", e.region),
      favorite(e),
    ),
    node(
      "div",
      "detail-overview",
      node(
        "figure",
        "detail-plate",
        illustratedPlate(e.category),
        node("figcaption", "", e.category + "の挿絵"),
      ),
      node(
        "section",
        "overview-copy",
        node("h2", "", "概要"),
        node("p", "lead", e.description),
      ),
    ),
  );
  paper.append(entryFacts(e,paper.querySelector(".detail-plate")), techDetails(e), node("div", "card-links", ...entryLinks(e)));
  const scroll = node("div", "scroll-case", paper);
  main.append(scroll);
  motion.open(scroll);
  const related = catalog.entries.filter(x => x.category === e.category && x.id !== e.id).slice(0, 3);
  if (related.length) main.append(node("section", "wrap lower", heading("関連する地図"),
    node("div", "bookcase", ...related.map(bookCard))));
}
function consult() {
  pageHead("地図の相談");
  const section = node("section", "wrap finder");
  const selected = Number(params.get("purpose"));
  const initial =
    Number.isInteger(selected) && purposes[selected] ? selected : 0;
  const purpose = select(
      purposes.map((p) => p.label),
      purposes[initial].label,
    ),
    region = select(
      catalog.regions,
      params.get("region") || "",
      "すべての地域",
    );
  const result = node("div", "wrap lower");
  const show = (save = true) => {
    const index = purpose.selectedIndex;
    if (save) history.replaceState(
      null,
      "",
      route("consult", { purpose: String(index), region: region.value }),
    );
    const rec = advisor.recommend(
      catalog.entries,
      purposes[index],
      region.value,
    );
    speak(rec.length ? "recommend" : "surprise");
    result.replaceChildren(
      heading("ご案内する地図", node("span", "", rec.length + " 件")),
      rec.length
        ? node("div", "bookcase", ...rec.map(({entry, reason}) => {
            const book = bookCard(entry);
            book.querySelector(".book-label .summary").after(node("p", "reason", "推薦理由　" + reason));
            return book;
          }))
        : node(
            "p",
            "empty",
            "条件に合う地図がありません。地域または目的を変更してください。",
          ),
    );
  };
  section.append(
    node(
      "div",
      "fields",
      label("探す目的", purpose),
      label("地域", region),
      button("おすすめを聞く", () => show(), "primary"),
    ),
  );
  main.append(section, result);
  show(false);
}
function about() {
  pageHead("サイト紹介");
  main.append(
    node(
      "section",
      "wrap paper notes",
      node("h2", "", "世界を知る、地図に出会う。"),
      node(
        "p",
        "",
        "「みんなの地図屋さん」は、作者がこれまでにブックマークしてきた地図サイトを整理し、公開しているリンク集です。日本や世界の地図を目的や地域から探せるようにしました。",
      ),
      node(
        "p",
        "",
        "このサイトの構築には生成AIを活用しています。掲載している各地図サイトの紹介文も、生成AIを使って作成しています。",
      ),
      node("h2", "", "看板娘の紹介"),
      node(
        "p",
        "",
        "港町の地図屋で働くリュカは、旅と地図が好きな店員です。地図の相談で目的を伝えると、分類やタグに合う本を選んでくれます。",
      ),
      node("h2", "", "お店の使い方"),
      node(
        "p",
        "",
        "古書の表紙や「詳細」を選ぶと説明と注意事項が開きます。「地図を開く」で提供元へ移動できます。♡で保存した地図は、このブラウザーのお気に入りの棚に並びます。",
      ),
      node("h2", "", "選書の参考"),
      node(
        "p",
        "",
        outside(
          "WaTTson (T.Tokunaga)｜Web上の地図サービス・WebGISなどのまとめ",
          "https://note.com/wattson496/n/n3bae5aa0c9e7",
        ),
        "を参考に、未掲載だった地図を各提供元の情報と照合して追加しました。",
      ),
      node("h2", "", "お問い合わせ"),
      node(
        "p",
        "",
        "サイトへのご質問、不具合の報告、ご要望は ",
        outside("GitHub Issues", "https://github.com/rr28yosizumi/minnano-chizuya/issues"),
        " に投稿してください。同じ内容の投稿が見当たらない場合は、",
        outside("新しい Issue を作成", "https://github.com/rr28yosizumi/minnano-chizuya/issues/new/choose"),
        "してください。",
      ),
      node("p", "", "ご質問・不具合の報告・ご要望には、空の Issue をお使いください。不具合の場合は、操作手順と実際に起きたことをお知らせください。"),
      node("p", "", "掲載に関するご依頼には、「新規掲載」「掲載内容の訂正」「掲載取り下げ」から該当するテンプレートを選び、対象の地図サイト名、URL、参考になる公開資料をお知らせください。"),
      node("p", "", "投稿内容は公開されます。連絡先や本人確認資料などの個人情報は投稿しないでください。"),
      node(
        "p",
        "",
        "各地図の内容・更新状況・利用許諾については、地図詳細の「出典・仕様を確認」から提供元の案内をご確認ください。",
      ),
      node("h2", "", "免責・利用条件"),
      node(
        "p",
        "",
        "地図の精度・対象時刻・更新頻度は提供元ごとに異なります。防災上の判断は気象庁・自治体の最新情報を優先してください。閲覧条件と、転載・再配布などデータの二次利用条件は個別に提供元でご確認ください。",
      ),
    ),
  );
}
function render() {
  stopCarousel?.();
  stopCarousel = null;
  params = new URLSearchParams(location.search);
  if (params.get("page") === "guide" || (!params.has("page") && location.hash === "#guide")) {
    params.set("page", "maps");
    history.replaceState(history.state, "", "?" + params.toString());
  }
  current =
    params.get("page") ||
    (location.hash === "#search" ||
      ["q", "category", "region", "platform", "tech", "favorites"].some((k) => params.has(k))
      ? "maps"
      : "home");
  const pages = {
    home,
    stats,
    maps: list,
    favorites: list,
    detail,
    consult,
    about,
  };
  if (!Object.hasOwn(pages, current)) current = "home";
  portrait?.destroy();
  main.replaceChildren();
  document.body.dataset.page = current;
  shown = Math.max(pageSize, Number(history.state?.shown) || pageSize);
  pages[current]();
  const pageState = {
    home: "welcome",
    stats: "idle",
    maps: "idle",
    favorites: "happy",
    detail: "explain",
    consult: "thinking",
    about: "welcome",
  };
  const state =
    current === "consult"
      ? character.state
      : current === "maps" && !results.querySelector("article")
        ? "surprise"
        : pageState[current];
  const book = node("div", "shop-book", ...main.children);
  if (current === "about") {
    const paper = book.querySelector(".notes");
    const sections = [];
    for (const item of Array.from(paper.children)) {
      if (item.tagName === "H2")
        sections.push(node("section", "about-panel", item));
      else sections.at(-1).append(item);
    }
    paper.replaceChildren(...sections);
    const portrait = picture(
      "lyuka-v2-360.webp",
      "profile-portrait",
      "頬杖をつくリュカ",
    );
    sections[1].querySelector("h2").after(portrait);
    const steps = node("ol", "visit-steps");
    for (const [title, category] of [
      ["古書を選ぶ", "歴史・古地図"],
      ["説明と注意を読む", "基本地図"],
      ["地図を開く", "地理・シミュレーション"],
    ]) {
      steps.append(node("li", "", art(category), node("strong", "", title)));
    }
    sections[2].querySelector("h2").after(steps);
    const faq = node(
      "section",
      "about-panel",
      node("h2", "", "よくあるご質問"),
    );
    for (const [question, answer] of [
      [
        "お気に入りはどこに保存されますか？",
        "保存した地図は、この端末の同じブラウザーで「お気に入り」を開くと確認できます。",
      ],
      [
        "地図の利用条件はどこで確認できますか？",
        "各地図の「出典」から提供元の説明へ進めます。閲覧と二次利用の条件をご確認ください。",
      ],
    ])
      faq.append(
        node(
          "details",
          "",
          node("summary", "", question),
          node("p", "", answer),
        ),
      );
    paper.insertBefore(faq, sections.at(-1));
  }
  const host = clerk(state, current === "home");
  host.classList.add("shop-host");
  if (current === "home") {
    const counter = node("section", "atlas-counter", node("h1", "atlas-heading", "みんなの地図屋さん"));
    host.querySelector(".clerk-name").textContent = "リュカ";
    counter.append(showcase(host, portrait), host);
    main.append(node("div", "shop-window", counter), book);
  } else {
    main.append(node("div", "shop-layout", host, book));
  }
  document.querySelectorAll("[data-page]").forEach((a) => {
    if (a.dataset.page === current) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  document.title =
    (current === "home"
      ? "世界を知る、地図に出会う。"
      : main.querySelector("h1")?.textContent) + "｜みんなの地図屋さん";
}
const mode = document.querySelector("#character-mode");
// Measure wrapping menus and mobile safe areas without polling on scroll.
const chromeSizes = new ResizeObserver(entries => {
  for (const {target} of entries) {
    const name = target.matches("footer") ? "--footer-height" : "--header-height";
    document.documentElement.style.setProperty(name, target.offsetHeight + "px");
  }
});
document.querySelectorAll(".mast, footer").forEach(el => chromeSizes.observe(el));
for (const link of document.querySelectorAll(".bar [data-page]")) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS(svg.namespaceURI, "use");
  use.setAttribute("href", "navigation.svg#" + (link.dataset.page === "stats" ? "guide" : link.dataset.page));
  svg.append(use);
  svg.setAttribute("class", "nav-icon");
  svg.setAttribute("aria-hidden", "true");
  link.prepend(svg);
}
try {
  mode.value = storage.getItem("map-shop-clerk") || "full";
} catch {}
document.body.dataset.clerk = mode.value;
mode.onchange = () => {
  document.body.dataset.clerk = mode.value;
  portrait?.updateMode();
  try {
    storage.setItem("map-shop-clerk", mode.value);
  } catch {}
};
try {
  const [m, d, a, c, lines, dailyConfig, metadata, rights, techData] = await Promise.all([
    data("assets/asset-manifest.json"),
    data("data/dialogue.json"),
    data("data/arrivals.json"),
    data("data/catalog.json").then(raw => new CatalogRepository().parse(raw)),
    data("data/recommendations.json").catch(() => ({})),
    data("data/daily.json").catch(() => null),
    data("data/previews.json").catch(() => []),
    data("data/preview-images.json").catch(() => []),
    data("data/technology.json").catch(() => []),
  ]);
  previews = metadata;
  imageRights = Array.isArray(rights) ? rights : [];
  // Restrict cross-origin image redirects to reviewed hosts and the existing opt-in GSI tile.
  const imageSources = new Set(["'self'", "data:", "https://cyberjapandata.gsi.go.jp"]);
  for (const item of imageRights) {
    const entry = c.entries.find(e => e.id === item?.id);
    const url = entry && previewFor(previews, entry, imageRights)?.external;
    if (url) imageSources.add(new URL(url).origin);
  }
  const policy = document.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = "img-src " + [...imageSources].join(" ");
  document.head.append(policy);
  catalog = c;
  await bindTechnology(catalog.entries,techData);
  assets = new AssetRegistry(m);
  character = new CharacterController(new DialogueService(d));
  arrivals = a;
  recommendations = lines;
  try {
    if (!dailyConfig) throw Error("選書設定を取得できませんでした");
    selectDaily = createSelector(catalog.entries, arrivals, dailyConfig);
    seasonalConfig = dailyConfig.seasons;
  } catch (error) {
    // A stale catalog or missing settings must not block search or navigation.
    console.warn("今日のおすすめをカタログから選びます", error);

    const entries = catalog.entries;
    selectDaily = day => Array.from({length: Math.min(6, entries.length)},
      (_, i) => entries[(day + i) % entries.length]);
  }
  render();

  document.addEventListener("click", (ev) => {
    const link = ev.target.closest("a");
    if (
      !link ||
      ev.defaultPrevented ||
      ev.button !== 0 ||
      ev.metaKey ||
      ev.ctrlKey ||
      ev.shiftKey ||
      ev.altKey ||
      link.target === "_blank"
    )
      return;
    const u = new URL(link.href);
    if (
      u.origin !== location.origin ||
      u.pathname !== location.pathname ||
      u.hash
    )
      return;
    ev.preventDefault();
    history.replaceState({ ...history.state, offset: scrollY, shown }, "");
    if (link.closest(".edition-book[data-entry]") && u.searchParams.get("page") === "detail") {
      listQuery = location.search;
      history.pushState({ bookId: u.searchParams.get("id"), fromArrivals: !!link.closest(".arrivals"), fromList:true }, "", u);
      showBook(link);
      return;
    }
    restoreShelf();
    history.pushState(
      { fromList: current === "maps" || current === "favorites" },
      "",
      u,
    );
    render();
    main.focus({ preventScroll: true });
    scrollTo(0, 0);
  });
  window.onpopstate = () => {
    const dialog = document.querySelector("#reader");
    if (dialog.open && !history.state?.bookId && location.search === listQuery) {
      closeBook();
      return;
    }
    restoreShelf();
    if (history.state?.bookId) {
      const source = history.state.fromArrivals ? ".arrivals " : "";
      const target = Array.from(main.querySelectorAll(source + ".edition-book[data-entry]")).find(el => el.dataset.entry === history.state.bookId);
      if (target) {
        showBook(target.querySelector(".cover"));
        return;
      }
    }
    render();
    main.focus({ preventScroll: true });
    scrollTo(0, history.state?.offset || 0);
  };
  window.addEventListener("storage", (ev) => {
    if (ev.key === fav.key || ev.key === null) {
      fav.ids = fav.read();
      if (document.querySelector("#reader").open) {
        for (const b of document.querySelectorAll("[data-favorite]")) b.refreshFavorite();
      } else render();
    }
  });
} catch (error) {
  console.error("地図帳の初期化に失敗しました", error);
  portrait?.destroy();
  main.replaceChildren(
    node(
      "section",
      "wrap lower",
      node("h1", "", "地図帳を開けませんでした"),
      character && assets ? clerk("apology") : null,
      button("再読み込み", () => location.reload()),
      anchor("カタログデータを見る", "data/catalog.json"),
    ),
  );
}
