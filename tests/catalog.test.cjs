const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const {test} = require('node:test');
const bytes = fs.readFileSync('dist/data/catalog.json');
const raw = JSON.parse(bytes);
const services = import('../dist/domain.mjs');

// Keep the imported records under regression coverage without pinning future additions.
const baselineSize = 746;
test('migration baseline and all current IDs and fields', async () => {
  const baseline = raw.entries.slice(0,baselineSize).map(row=>[row,raw.platforms[row[0]] ?? {}]);
  assert.equal(crypto.createHash('sha256').update(JSON.stringify(baseline)).digest('hex'), '4de33f6c7eaa6810dfebad38dc42609a58723a1f3dda56e42dab331b43bdbac2');
  const {CatalogRepository} = await services;
  const {entries,categories,regions} = new CatalogRepository().parse(raw);
  assert.equal(entries.length,raw.entries.length);
  assert.equal(new Set(entries.map(e=>e.id)).size,entries.length);
  assert.equal(categories.length,12);
  assert.equal(regions.length,4);
  assert.equal(entries.find(e=>e.id==="kepler-gl").url,"https://kepler.gl/demo");
  for (const [index, e] of entries.entries()) {
    assert.deepEqual([e.id,e.title,e.category,e.region,e.type,e.description,e.caution,e.url,e.source,e.tags],raw.entries[index]);
    assert.equal(new URL(e.url).protocol,'https:');
    assert.equal(new URL(e.source).protocol,'https:');
  }
});

const searches = [
  ["インフラ・通信","路線価 PMTiles",1,"日本全国 地価・路線価マップ（1983〜2026年 変遷対応）"],
  ["地図で遊ぶ","時空 不思議体験",1,"時空の不思議体験マップ"],
  ["防災・地震", "3D 水害地形ビュー", 1, "3D 水害地形ビュー｜高低差と雨水の流れ"],
  ["基本地図", "Queria 公開状況", 1, "Queria｜全国自治体のオープンデータ公開状況"],
  ["街並み・3D", "Shibata 新発田", 1, "Shibata Digital Twin｜新発田市の3D都市・防災ビューア"],
  ["地理・シミュレーション", "My City Forecast 居住環境", 1, "My City Forecast｜あなたのまちの未来予報"],
  ["基本地図", "旭川市 クーリングシェルター", 1, "あさひかわデジタルマップ｜旭川市公開型GIS"],
  ["環境・衛星", "富山 クマっぷ", 1, "富山県 クマっぷ｜ツキノワグマ出没情報地図"],
  ["地理・シミュレーション", "IGES e-Stat", 1, "IGES 統計データ検索｜地域指標を地図で比較"],
  ["基本地図", "NEO GIS 住所検索", 1, "自治体オープンデータマップ｜公開データを場所から探す"],
  ["基本地図", "飯田市 通学路", 1, "いいだWebまっぷ｜飯田市の公開型GIS"],
  ["地図づくり・開発", "MANDARA JS 主題図", 1, "MANDARA JS｜統計を地図にするブラウザGIS"],
  ["地図で遊ぶ", "USA Game Map 実在都市", 1, "USA Game Map Edition｜米国の実在都市をGTA風に探索"],
  ["インフラ・通信", "Orodruin 地震", 1, "Orodruin｜公開情報を重ねる2D・3D地図"],
  ["歴史・古地図","廃駅 鉄道遺構",1,"廃線地図｜日本の廃線・廃駅・鉄道遺構"],
  ["環境・衛星", "EDGAR 排出量", 1, "EDGAR｜世界の温室効果ガス・大気汚染物質の排出量"],
  ["気象・海洋", "CAMS エアロゾル", 1, "Copernicus CAMS｜世界の大気成分・エアロゾル予報"],
  ["気象・海洋", "ERA5 気候再解析", 1, "Copernicus ERA5｜1940年以降の過去の気象データ"],
  ["防災・地震", "Global Flood Database 913", 1, "Global Flood Database｜世界913件の過去の洪水"],
  ["環境・衛星", "Dynamic World 分類確率", 1, "Dynamic World｜衛星画像から推定した世界の土地被覆"],
  ["環境・衛星", "CORINE 44分類", 1, "CORINE Land Cover｜欧州の土地被覆・土地利用"],
  ["環境・衛星", "GEBCO 水深", 1, "GEBCO｜世界の海底地形データ"],
  ["地図づくり・開発", "ハンブルク MLT LoD3", 1, "Immersive 3D Maps for MapLibre｜ドイツ2都市の建物3Dデモ"],
  ["インフラ・通信", "Land Quotient 評価額", 1, "Land Quotient｜米国の土地・不動産調査地図"],
  ["街並み・3D", "都市バース 江田島", 1, "Toshi Verse（都市バース）｜実在都市を歩く"],
  ["インフラ・通信", "Provenance 出典", 1, "Provenance｜出典と時刻を確認できる世界地図"],
  ["街並み・3D", "Dual Free Maps", 1, "Dual Free Maps｜道路地図・衛星写真・街路写真を同期"],
  ["地図づくり・開発", "Protomaps Examples", 1, "Protomaps Examples｜PMTilesの実装デモ集"],
  ["地図づくり・開発", "Leafmap MapLibre Examples", 1, "Leafmap MapLibre Examples｜Pythonから作るWeb地図のデモ集"],
  ["歴史・古地図", "David Rumsey 地図帳", 1, "David Rumsey Historical Map Collection｜世界の古地図コレクション"],
  ["地図で遊ぶ","さっぽろ ノンストップラン",1,"札幌ノンストップラン"],
  ["地図で遊ぶ","国道ステッカー 販売店",1,"国道ステッカー販売店マップ"],
  ["インフラ・通信","Every Data Center 計算能力",1,"Every Data Center on Earth｜世界のデータセンター地図"],
  ["地図づくり・開発","ラズリマップ 筆界",1,"ラズリマップ｜登記所備付地図の閲覧・図面作成"],
  ["地図で遊ぶ", "Pinball Map 設置台", 1, "Pinball Map｜ピンボール台のある場所"],
  ["歴史・古地図", "OmnesViae ポイティンガー図", 1, "OmnesViae｜ローマ街道の経路検索"],
  ["航空・船舶", "Shipmap 2012", 1, "Shipmap.org｜世界の商船の航跡と排出量"],
  ["地理・シミュレーション", "radio aporee 環境音", 1, "radio aporee｜世界の環境音を聴く地図"],
  ["地図づくり・開発","StoryMapJS Knight Lab",1,"StoryMapJS｜地図で物語を伝える（Knight Lab）"],
  ["環境・衛星","USGS 河川流量 地下水",1,"USGS Current Water Conditions｜米国の河川・地下水の観測マップ"],
  ["歴史・古地図","Older Maps 年代比較",1,"Older Maps｜都市の昔と今を見比べる地図"],
  ["地図で遊ぶ","GTALookup レオニダ",1,"GTALookup｜GTA VIのレオニダ地図"],
  ["インフラ・通信","World Monitor 自然災害",1,"World Monitor｜世界のニュースと自然災害の地図"],
  ["航空・船舶","Global Trade Chokepoints 海上物流",1,"Global Trade Chokepoints｜世界の海運の要所"],
  ["インフラ・通信","ナイロビ 給水日",1,"Nairobi Water｜ナイロビの地区別給水日"],
  ["防災・地震","EEW.ONE 地震動予報",1,"EEW.ONE｜緊急地震速報ビューア"],
  ["インフラ・通信","Trayn TGV",1,"Trayn｜フランスの鉄道運行マップ"],
  ["歴史・古地図","北朝鮮 試験記録",1,"North Korea Missile Test Visualization｜北朝鮮のミサイル試験記録"],
  ["歴史・古地図","ノルマンディー 戦時日誌",1,"Normandy War Guide｜ノルマンディーの歴史地図"],
  ["地図づくり・開発","Ikuzo 旅程",1,"Ikuzo｜行きたい場所をまとめる旅行地図"],
  ["気象・海洋","四季マップ 紅葉",1,"SHIKI MAP 四季マップ"],
  ["地図づくり・開発","USOMAP 羊皮紙",1,"USOMAP｜架空世界の地図をつくる"],
  ["地図づくり・開発","白地図ぬりぬり SVG",1,"白地図ぬりぬり"],
  ["歴史・古地図","Wayback 撮影日",1,"World Imagery Wayback｜過去の衛星・航空画像を比較"],
  ["環境・衛星","Earth-Analyzer プレート境界",1,"Earth-Analyzer｜地球環境データを重ねる3D地球儀"],
  ["地理・シミュレーション","mapped.earth 投影法",1,"mapped.earth｜地球をデータで描く地図作品集"],
  ["地理・シミュレーション","Strava ランニング",1,"Stravaグローバルヒートマップ"],
  ["インフラ・通信","OpenCycleMap 等高線",1,"OpenCycleMap｜自転車ルートと地形"],
  ["地理・シミュレーション", "Mapnificent 等時間圏", 1, "Mapnificent｜公共交通の到達圏マップ"],
  ["基本地図", "Waymarked Trails 登山道", 1, "Waymarked Trails｜ハイキングルート地図"],
  ["基本地図","Mapy.cz 等高線",1,"Mapy.com（旧Mapy.cz）｜登山・自転車の地図"],
  ["航空・船舶","OpenSeaMap 航路標識",1,"OpenSeaMap｜航路標識と港の地図"],
  ["インフラ・通信","CyclOSM 駐輪場",1,"CyclOSM｜自転車レーンとサイクリングルート"],
  ["街並み・3D","KartaView 走行画像",1,"KartaView｜投稿型ストリートビュー"],
  ["基本地図","百度地图 中国",1,"百度地図（Baidu Maps）｜中国の地図・経路検索"],
  ["基本地図","ネイバー地図 韓国",1,"NAVER Map（네이버지도）｜韓国の地図・経路検索"],
  ["基本地図","HERE WeGo 徒歩",1,"HERE WeGo｜地図と経路検索"],
  ["基本地図", "Bing Maps 航空写真", 1, "Bing Maps｜Microsoftの地図"],
  ["基本地図", "MapQuest 交通状況", 1, "MapQuest｜米国の地図と車ルート"],
  ["基本地図", "Yandex Maps 公共交通", 1, "Yandex Maps｜地図と経路検索"],
  ["地図づくり・開発","Draw on a Map 半径円",1,"Draw on a Map｜世界地図に描く"],
  ["基本地図","KakaoMap 韓国",1,"KakaoMap（카카오맵）｜韓国の地図・経路検索"],
  ["地図づくり・開発","FlowmapBlue 起終点",1,"FlowmapBlue｜人や物の移動を地図にする"],
  ["地図で遊ぶ","Wplace ドット絵",1,"Wplace｜世界地図で共同お絵描き"],
  ["地理・シミュレーション","大島てる 不動産",1,"大島てる｜物件公示サイト"],
  ["地図で遊ぶ","日本地図 陣取り 勢力図",1,"日本地図の陣とりバトル"],
  ["インフラ・通信","Metro Madrid 4D 地下鉄",1,"Metro Madrid 4D｜マドリード地下鉄の3Dマップ"],
  ["航空・船舶","FlightConnections 直行便",1,"FlightConnections｜世界の航空路線マップ"],
  ["地図づくり・開発","Community Geocoder 住所正規化",1,"Community Geocoder｜日本の住所を緯度・経度に変換"],
  ["インフラ・通信","KL Flow 時刻表",1,"KL Flow｜クアラルンプールの鉄道3Dマップ"],
  ["地図づくり・開発","Tasmap 印刷",1,"Tasmap｜デザインと公開ができる地図作成ツール"],
  ["気象・海洋","HIROSHIMA SKY 3D ひまわり",1,"HIROSHIMA SKY 3D｜広島県の雨雲と雲の動き"],
  ["地理・シミュレーション","KakaMapa 犬のふん",1,"KakaMapa｜エレンテリアの犬のふん投稿マップ"],
  ["地理・シミュレーション", "NIIGATA FLOW 通勤", 1, "NIIGATA FLOW｜新潟県の人流を3Dで可視化"],
  ["地理・シミュレーション", "Corrientes 空港 到達圏", 1, "Resistencia–Corrientes｜共有空港・第2橋の実現可能性調査"],
  ["地理・シミュレーション","郵便番号 GeoParquet",1,"日本の郵便番号エリア地図＆推計人口"],
  ["インフラ・通信","Transit Almanac 運行実績",1,"Transit Almanac｜公共交通の運行実績分析"],
  ["地図づくり・開発","New Science of Maps GeoAI Python",1,"The New Science of Maps"],
  ["インフラ・通信","Transit Atlas トロント 運行間隔",1,"Transit Atlas｜北米の公共交通・運行間隔マップ"],
  ["街並み・3D","Fotoshi 写真 OpenStreetMap",1,"Fotoshi"],
  ["街並み・3D","Going Up 都市開発",1,"Going Up｜都市開発プロジェクト地図"],
  ["街並み・3D","bimizer スペイン IFC",1,"bimizer｜スペインの3D地図・建物モデル"],
  ["地図で遊ぶ","have you been there 英国",1,"Have you been there?｜英国の訪問マスゲーム"],
  ["気象・海洋","ハドラマウト イエメン 落雷",1,"ハドラマウト気象観測・早期警戒マップ"],
  ["インフラ・通信","tilaa スロベニア 時刻表",1,"tilaa｜スロベニアの鉄道・バス検索"],
  ["気象・海洋","Flood Forecast 英国 気象モデル",1,"Flood Forecast｜英国の気象モデル比較"],
  ["地図づくり・開発","WxTools 気象レーダー 配色",1,"WxTools"],
  ["地理・シミュレーション","Transit Pulse 時刻表",1,"Transit Pulse"],
  ["環境・衛星","Hush City 静かな場所",1,"Hush City｜街の静かな場所マップ"],
  ["環境・衛星","Sounds of the Forest 環境音",1,"Sounds of the Forest"],
  ["基本地図","OpenStreetBrowser 盛岡",1,"OpenStreetBrowser"],
  ["地図で遊ぶ","Quartermaester ネタバレ",1,"Game of Thrones Map（Quartermaester）"],
  ["歴史・古地図","Hillforts 考古学",1,"Atlas of Hillforts of Britain and Ireland"],
  ["地図づくり・開発","Typographic Maps 文字",1,"Typographic Maps（Axis Maps）"],
  ["地図で遊ぶ","Worldle Unlimited",1,"Worldle Unlimited"],
  ["地理・シミュレーション","Chronotrains 鉄道",1,"Chronotrains"],
  ["歴史・古地図","Queering the Map 記憶",1,"Queering the Map"],
  ["地図づくり・開発","OpenGeofiction 架空地図",1,"OpenGeofiction"],
  ["地図づくり・開発","MapTruth WebMCP",1,"MapTruth"],
  ["街並み・3D","Streets GL 時間帯",1,"Streets GL"],
  ["地図で遊ぶ","Sound Demo Navara",1,"OpenStreetMap Sound Demo（Navara）"],
  ["環境・衛星","Light Trends 夜間光",1,"Radiance Light Trends"],
  ["歴史・古地図","Constellation Map 星座",1,"Native Land Digital｜Constellation Map"],
  ["気象・海洋","RealEarth SSEC",1,"RealEarth™"],
  ["環境・衛星","Tellus Traveler",1,"Tellus（テルース）"],
  ["環境・衛星","JAXA 操作ガイド",1,"JAXA｜衛星データ閲覧サイトと操作ガイド"],
  ["環境・衛星","Copernicus Gallery",1,"Copernicus Data Space｜衛星画像ギャラリー"],
  ["環境・衛星","旧 EO Browser",1,"Planet Insights Browser（旧 EO Browser）"],
  ["環境・衛星","EOSDA LandViewer",1,"EOSDA LandViewer"],
  ["環境・衛星","USGS EarthExplorer",1,"USGS EarthExplorer"],
  ["地図づくり・開発","滞在人口",1,"全国の人流オープンデータ（国土交通省）"],
  ["地図で遊ぶ", "砂の地図｜Tabula Arenae", 1, "砂の地図｜Tabula Arenae"],
  ["地図づくり・開発", "map-from-scratch", 1, "map-from-scratch"],
  ["地図づくり・開発", "MapConductor React SDK Samples", 1, "MapConductor React SDK Samples"],
  ["地図づくり・開発","Past & Future 地震",1,"PLATEAU Past & Future for Action｜Earthquake"],
  ["地図づくり・開発","Ortho Earth WebGPU",1,"Ortho Earth"],
  ["地図づくり・開発","Map of GitHub",1,"Map of GitHub"],
  ["地図で遊ぶ","Gorillaz セットリスト",1,"Gorillaz｜The Mountain Tour Atlas"],
  ["地図づくり・開発","Time Zoom 1656",1,"MIERUNE｜#30DayMapChallenge 2026"],
  ["地図づくり・開発","OpenFreeMap",1,"OpenFreeMap"],
  ["地図づくり・開発","VersaTiles",1,"VersaTiles"],
  ["地図づくり・開発","iTowns",1,"iTowns"],
  ["地図づくり・開発","AntV L7",1,"AntV L7"],
  ["地図づくり・開発","Geospect オープンGIS",1,"Geospect｜オープンGISデータポータル"],
  ["地図づくり・開発","FalconEyeWebGIS",1,"FalconEyeWebGIS"],
  ["地図づくり・開発","MapToNap 敷地分析",1,"MapToNap｜建築の敷地分析"],
  ["地図づくり・開発","都市構造可視化計画 全国統計版",1,"都市構造可視化計画 v4（全国統計版）"],
  ["地図づくり・開発","MapLibre GL JS Examples",2,"MapLibre GL JS Examples"],
  ["基本地図","小字",1,"全国地番マップ"],
  ["基本地図","Open Hinata 3",1,"Open Hinata 3（OH3）"],
  ["街並み・3D","ワルシャワ",1,"Warsaw Vibe Voxel"],
  ["街並み・3D","地下鉄",2,null],
  ["街並み・3D","東京断面図 地下鉄",1,"東京断面図｜Tokyo in Cross-Section"],
  ["街並み・3D","Mini Tokyo 3D 地下鉄",1,"Mini Tokyo 3D"],
  ["街並み・3D","アンネ・フランクの家",1,"Mini World"],
  ["街並み・3D","盛岡",1,"Welt, Karte"],
  ["街並み・3D","地図づくり",1,"EveryCityMap"],
  ["街並み・3D","渋谷スクランブル交差点",1,"どこでもロケハン"],
  ["インフラ・通信","Open Infrastructure Map",1,"Open Infrastructure Map"],
  ["宇宙","Moon Trek",1,"NASA Moon Trek"],
  ["環境・衛星","All Rivers 河川網",1,"All Rivers｜日本の川・湖沼・地形"],
  ["環境・衛星","Solar Atlas",1,"Global Solar Atlas"],
  ["街並み・3D","Helsinki",1,"Helsinki 3D+"],
  ["地図づくり・開発", "iD 標準エディタ", 1, "iD｜OpenStreetMap標準エディタ"],
  ["地図づくり・開発", "Level0 テキスト", 1, "Level0"],
  ["地図づくり・開発", "現地調査 StreetComplete", 1, "StreetComplete"],
  ["地図づくり・開発", "Simple 3D Editor", 1, "OSM Simple 3D Editor"],
  ["地図づくり・開発","Rapid Editor",1,"Rapid Editor"],
  ["地図づくり・開発","Projection Wizard",1,"Projection Wizard"],
  ["地図づくり・開発","DuckDB",3,"DuckDB Web Shell"],
  ["地図づくり・開発","Scene Viewer",1,"ArcGIS Online｜Scene Viewer"],
  ["地図づくり・開発","QMS Search",1,"QuickMapServices｜QMS Search"],
  ["地図で遊ぶ","対蹠点",2,null],
  ["地図で遊ぶ","対蹠点 日本語",1,"対蹠点マップ｜地球の反対側"],
  ["","yosooi",1,null],
  ["航空・船舶","航空通信",1,"Airframes Coverage Map"],
  ["","ＡＩＳ",4,null],
  ["歴史・古地図","旧町村界",1,"日本小字地図"],
  ["歴史・古地図","Map Warper",1,"日本版 Map Warper"],
  ["歴史・古地図","今昔マップ",1,null],
  ["歴史・古地図","ローマ街道",2,"Via Treverorum"],
  ["地理・シミュレーション","くろのまっぷ２０２５",1,"くろのまっぷ2025｜鉄道到達圏地図"],
  ["地理・シミュレーション","みるラボ ２０５０ 消滅可能性",1,"みるラボ｜2050年の人口推計マップ"],
  ["気象・海洋","風浪 うねり",1,"風と波 日本近海｜風浪とうねり"],
  ["地理・シミュレーション","Three Cities, Thirty Maps",1,"Three Cities, Thirty Maps｜3都市アトラス"],
  ["地理・シミュレーション","稜線",1,"PeakFinder"],
  ["地理・シミュレーション","放送局",1,"Radio Garden"],
  ["地理・シミュレーション","高低差",1,"高低差見える化マップ"],
  ["地理・シミュレーション","ジュネーブ",1,"WebGL Layer Playground"],
  ["防災・地震","津波碑",1,"災害記念碑デジタルアーカイブマップ"],
  ["防災・地震","OSIRIS",1,"OSIRIS Intelligence"],
  ["防災・地震","Japan EQ Locator",1,"Japan EQ Locator"]
];
test('all legacy keyword/category result sets and region filters', async () => {
  const {CatalogRepository,SearchService} = await services;
  const entries = new CatalogRepository().parse(raw).entries.slice(0,baselineSize);
  const search = new SearchService();
  for (const [category,q,count,title] of searches) {
    const result = search.filter(entries, {category,q});
    assert.equal(result.length,count,q);
    if (title) assert.equal(result[0].title,title,q);
  }
  for (const [category,count] of [['地図づくり・開発',179],['地図で遊ぶ',61],['歴史・古地図',80],['防災・地震',17]]) {
    assert.equal(search.filter(entries,{category}).length,count,category);
  }
  assert.equal(search.filter(entries,{category:'防災・地震',region:'日本'}).length,13);
  assert.equal(search.filter(entries,{region:'日本',category:'防災・地震',q:'Japan EQ Locator'}).length,1);
  assert.equal(search.filter(entries,{q:'  ＡＩＳ   '}).length,4);
  assert.equal(search.filter(entries,{q:'https://maps.gsi.go.jp/'}).length,0);
});

test('legacy storage, corrupt storage and input validation', async () => {
  const {CatalogRepository,FavoriteRepository,SearchService,safeURL} = await services;
  const parser = new CatalogRepository();
  const {entries} = parser.parse(raw);
  const storage = new Map([['map-atlas-favorites-v1','["gsi"]']]);
  const saved = new FavoriteRepository({getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)});
  assert.deepEqual(new SearchService().filter(entries,{favorites:true},saved.ids).map(e=>e.id),['gsi']);
  saved.toggle('gsi');
  assert.equal(storage.get('map-atlas-favorites-v1'),'[]');
  assert.deepEqual([...new FavoriteRepository({getItem:()=>'!'}).ids],[]);
  assert.equal(safeURL('javascript:void(0)'),null);
  assert.equal(safeURL('data:text/plain,hello'),null);
  for (const field of [7, 8]) {
    const row = [...raw.entries[0]];
    row[field] = 'https://user@example.org/';
    assert.throws(() => parser.parse({checked: raw.checked, entries: [row]}), /URL形式/);
  }
  assert.throws(()=>parser.parse({checked:'2026-12-08',entries:[raw.entries[0],raw.entries[0]]}));
  assert.throws(()=>parser.parse({checked:'2026-12-08',entries:[[]]}));
  const bad = [...raw.entries[0]];
  bad[8] = 'javascript:void(0)';
  assert.throws(()=>parser.parse({checked:'2026-12-08',entries:[bad]}));
});

test('recommendation reasons and character dialogue states', async () => {
  const {CatalogRepository,RecommendationService,purposes,CharacterController,DialogueService} = await services;
  const {entries} = new CatalogRepository().parse(raw);
  const service = new RecommendationService();
  for (const purpose of purposes) {
    const all = service.recommend(entries,purpose,'');
    assert.ok(all.length>0,purpose.label);
    assert.ok(all.every(r=>r.reason && r.entry));
    assert.ok(service.recommend(entries,purpose,'日本').every(r=>r.entry.region==='日本'));
  }
  const lines=JSON.parse(fs.readFileSync('dist/data/dialogue.json','utf8'));
  const character = new CharacterController(new DialogueService(lines));
  for (const state of ['welcome','idle','thinking','recommend','happy','explain','surprise','apology']) {
    assert.ok(character.change(state));
    assert.equal(character.state,state);
  }
});

test('WaTTson additions are searchable and indexed as new arrivals', async () => {
  const {CatalogRepository, SearchService} = await services;
  const {entries} = new CatalogRepository().parse(raw);
  const search = new SearchService();
  for (const [category,q,id] of [
    ['インフラ・通信','Japan Safe Cycling Map','japan-safe-cycling-map'],
    ['地図づくり・開発','タイル別','latest-osm-edits-per-tile'],
    ['地図づくり・開発','Your OSM Heat Map','your-osm-heat-map'],
    ['歴史・古地図','図書館年表','library-chronology-japan'],
    ['歴史・古地図','万博マニアック','expo2025-maniacs'],
    ['地図づくり・開発','OSMFJ','osmfj-tileserver'],
    ['地図づくり・開発','サウンドウォーク','sonicmaps'],
    ['地図で遊ぶ','SoundDrop','sounddrop'],
    ['基本地図','遊具のある公園','japan-playground-map'],
    ['歴史・古地図','少し昔の地図','timemap-travel-japan'],
    ['地図づくり・開発','Changeset Discussions','osm-changeset-discussions-japan'],
    ['地図で遊ぶ','Show Me The Way','show-me-the-way'],
    ['地図づくり・開発','Overpass Ultra','overpass-ultra'],
    ['地図づくり・開発','OSM 日本の新着','osm-whats-new-japan'],
    ['地図づくり・開発','自己交差','osm-inspector'],
    ['地図づくり・開発','OSM In Realtime','osm-in-realtime'],
    ['基本地図','OpenLevelUp','openlevelup'],
    ['地図で遊ぶ','クロスカントリー','opensnowmap'],
    ['地図で遊ぶ','チャイム','musical-osm'],
    ['地図で遊ぶ','聖地巡礼','mapped-chronicles'],
    ['地図づくり・開発','Easy Changeset Viewer','easy-changeset-viewer'],
    ['環境・衛星','地質図Navi','gsj-geonavi'],
    ['基本地図','ひなたGIS','miyazaki-hinata-gis'],
    ['インフラ・通信','不動産 取引価格','reinfolib'],
    ['歴史・古地図','古地図 Maplat','maplat-japan'],
    ['地図づくり・開発','ｊＳＴＡＴ ＭＡＰ','estat-jstatmap'],
    ['宇宙','光害','light-pollution-map-app']
  ]) assert.ok(search.filter(entries,{category,q}).some(e=>e.id===id),q);
  const history = JSON.parse(fs.readFileSync('dist/data/arrivals.json','utf8'));
  assert.deepEqual(history.flatMap(g=>g.ids).sort(), entries.map(e=>e.id).sort());
  const imported = history.findIndex(g=>g.ids.includes('mapbox-strata-ev-charging'));
  assert.deepEqual(history.slice(imported,imported+2).flatMap(g=>g.ids), ['mapbox-strata-ev-charging','eq-live-3d-earthquake-viewer']);
  const arrivals = history.slice(history.findIndex(g=>g.ids.includes('japan-landprice-map')));
  assert.deepEqual(arrivals[0].ids,["japan-landprice-map"]);
  assert.deepEqual(arrivals[1].ids,["bttp-mystery-experience-map"]);
  assert.deepEqual(arrivals[2].ids,["techbook-flood-terrain-3d", "queria-municipal-open-data", "shibata-digital-twin", "my-city-forecast", "asahikawa-digital-map", "toyama-kumap", "iges-statistics-explorer"]);
  assert.deepEqual(arrivals[3].ids,["neogis-municipal-open-data", "iida-web-map", "mandara-js"]);
  assert.deepEqual(arrivals[4].ids,["usa-game-map-edition", "orodruin"]);
  assert.deepEqual(arrivals[5].ids,["japan-disused-railways-my-maps"]);
  assert.deepEqual(arrivals[6].ids,["jrc-edgar-emissions", "copernicus-cams-charts", "copernicus-era5", "global-flood-database", "google-wri-dynamic-world", "copernicus-corine-land-cover", "gebco-bathymetry"]);
  assert.deepEqual(arrivals[7].ids,["maplibre-immersive-3d-preview"]);
  assert.deepEqual(arrivals[8].ids,["sapporo-nonstop-run"]);
  assert.deepEqual(arrivals[9].ids,["land-quotient"]);
  assert.deepEqual(arrivals[10].ids,["toshi-verse"]);
  assert.deepEqual(arrivals[11].ids,["provenance-online"]);
  assert.deepEqual(arrivals[12].ids,["dual-free-maps", "protomaps-examples", "leafmap-maplibre-examples"]);
  assert.deepEqual(arrivals[13].ids,["david-rumsey-map-collection"]);
  assert.deepEqual(arrivals[14].ids,["kokudo-sticker-map"]);
  assert.deepEqual(arrivals[15].ids,["every-data-center-on-earth"]);
  assert.deepEqual(arrivals[16].ids,["lazuri-map"]);
  assert.deepEqual(arrivals[17].ids,["atlas-obscura-places", "hoodmaps-nyc", "pinball-map", "wheeler-atlas", "omnesviae", "arcanum-maps", "museum-of-maps-explore", "chrome-100000-stars", "skyvector", "ourairports", "sondehub-tracker", "shipmap", "pastvu", "radio-aporee", "mapfight", "historic-aerials", "wandrer", "open-trip-map"]);
  assert.deepEqual(arrivals[18].ids,["knight-lab-storymapjs"]);
  assert.deepEqual(arrivals[19].ids,["usgs-current-water-conditions"]);
  assert.deepEqual(arrivals[20].ids,["older-maps"]);
  assert.deepEqual(arrivals[21].ids,["gta-lookup-leonida"]);
  assert.deepEqual(arrivals[22].ids,["world-monitor"]);
  assert.deepEqual(arrivals[23].ids,["global-trade-chokepoints"]);
  assert.deepEqual(arrivals[24].ids,["nairobi-water-supply-days","eew-one"]);
  assert.deepEqual(arrivals[25].ids,["trayn","north-korea-missile-test-visualization"]);
  assert.deepEqual(arrivals[26].ids,["normandy-war-guide"]);
  assert.deepEqual(arrivals[27].ids,["ikuzo"]);
  assert.deepEqual(arrivals[28].ids,["world-imagery-wayback","usomap","freemap-nurinuri","shiki-map"]);
  assert.deepEqual(arrivals[29].ids,["earth-analyzer"]);
  assert.deepEqual(arrivals[30].ids,["mapped-earth"]);
  assert.deepEqual(arrivals[31].ids,["strava-global-heatmap"]);
  assert.deepEqual(arrivals[32].ids,["opencyclemap"]);
  assert.deepEqual(arrivals[33].ids,["mapnificent","waymarked-trails-hiking"]);
  assert.deepEqual(arrivals[34].ids,["mapy-com"]);
  assert.deepEqual(arrivals[35].ids,["bing-maps","mapquest","yandex-maps","here-wego","naver-map","baidu-maps","kartaview","cyclosm","openseamap"]);
  assert.deepEqual(arrivals[36].ids,["draw-on-a-map"]);
  assert.deepEqual(arrivals[37].ids,["kakao-map"]);
  assert.deepEqual(arrivals[38].ids,["flowmap-blue"]);
  assert.deepEqual(arrivals[39].ids,["wplace"]);
  assert.deepEqual(arrivals[40].ids,["oshimaland"]);
  assert.deepEqual(arrivals[41].ids,["japan-map-jintori"]);
  assert.deepEqual(arrivals[42].ids,["metro-madrid-4d"]);
  assert.deepEqual(arrivals[43].ids,["flightconnections"]);
  assert.deepEqual(arrivals[44].ids,["community-geocoder"]);
  assert.deepEqual(arrivals[45].ids,["kl-flow"]);
  assert.deepEqual(arrivals[46].ids,["tasmap"]);
  assert.deepEqual(arrivals[47].ids,["hiroshima-sky-3d"]);
  assert.deepEqual(arrivals[48].ids,["kakamapa-errenteria"]);
  assert.deepEqual(arrivals[49].ids,["niigata-flow"]);
  assert.deepEqual(arrivals[50].ids,["resistencia-corrientes-airport-study"]);
  assert.deepEqual(arrivals[51].ids,["jp-postal-polygons"]);
  assert.deepEqual(arrivals[52].ids,["transit-almanac"]);
  assert.deepEqual(arrivals[53].ids,["the-new-science-of-maps"]);
  assert.deepEqual(arrivals[54].ids,["transit-atlas"]);
  assert.deepEqual(arrivals[55].ids,["fotoshi"]);
  assert.deepEqual(arrivals[56].ids,["going-up-city"]);
  assert.deepEqual(arrivals[57].ids,["bimizer-spain"]);
  assert.deepEqual(arrivals[58].ids,["have-you-been-there"]);
  assert.deepEqual(arrivals[59].ids,["hadramout-early-warning"]);
  assert.deepEqual(arrivals[60].ids,["tilaa"]);
  assert.deepEqual(arrivals[61].ids,["flood-forecast-model-multi"]);
  assert.deepEqual(arrivals[62].ids,["wx-tools"]);
  assert.deepEqual(arrivals[63].ids,["transit-pulse"]);
  assert.deepEqual(arrivals[64].ids,["hush-city"]);
  assert.deepEqual(arrivals[65].ids,["sounds-of-the-forest"]);
  assert.deepEqual(arrivals[66].ids,["openstreetbrowser"]);
  assert.deepEqual(arrivals[67].ids,["quartermaester-game-of-thrones"]);
  assert.deepEqual(arrivals[68].ids,["atlas-of-hillforts"]);
  assert.deepEqual(arrivals[69].ids,["axis-maps-typographic-maps"]);
  assert.deepEqual(arrivals[70].ids,["worldle-unlimited"]);
  assert.deepEqual(arrivals[71].ids,["chronotrains"]);
  assert.deepEqual(arrivals[72].ids,["queering-the-map"]);
  assert.deepEqual(arrivals[73].ids,["opengeofiction"]);
  assert.deepEqual(arrivals[74].ids,["maptruth"]);
  assert.deepEqual(arrivals[75].ids,["streets-gl"]);
  assert.deepEqual(arrivals[76].ids,["osm-sound-demo-navara"]);
  assert.deepEqual(arrivals[77].ids,["radiance-light-trends"]);
  assert.deepEqual(arrivals[78].ids,["antipodes-map-ja"]);
  assert.deepEqual(arrivals[79].ids,["native-land-constellation"]);
  assert.deepEqual(arrivals[80].ids,["realearth"]);
  assert.deepEqual(arrivals[81].ids,["tellus"]);
  assert.deepEqual(arrivals[82].ids,["jaxa-satnavi-data-guide","copernicus-data-space-gallery","planet-insights-browser","eosda-landviewer","usgs-earthexplorer"]);
  assert.ok(arrivals.some(g=>g.ids.includes("osmfj-tileserver")));
  assert.ok(arrivals.some(g=>g.ids.includes("sonicmaps")));
  assert.ok(arrivals.some(g=>g.ids.includes("sounddrop")));
  assert.ok(arrivals.some(g=>g.ids.includes("japan-playground-map")));
  assert.ok(arrivals.some(g=>g.ids.includes("timemap-travel-japan")));
  assert.ok(arrivals.some(g=>g.ids.includes("overpass-ultra")));
  assert.ok(arrivals.some(g=>g.ids.includes("osm-whats-new-japan")));
  assert.ok(arrivals.some(g=>g.ids.includes("musical-osm")));
  assert.ok(arrivals.some(g=>g.ids.includes("latest-osm-edits-per-tile")));
  assert.ok(arrivals.some(g=>g.ids.includes("osm-id-editor")));
  assert.ok(arrivals.some(g=>g.ids.includes("map-of-github")));
  assert.ok(arrivals.some(g=>g.ids.includes("wind-and-waves-japan")));
  assert.ok(arrivals.some(g=>g.ids.includes("plateau-past-future-for-action")));
  assert.ok(arrivals.some(g=>g.ids.includes("tabula-arenae")));
  assert.ok(arrivals.some(g=>g.ids.includes("openfreemap")));
  assert.ok(arrivals.some(g=>g.ids.includes("miru-lab-population-map-2050")));
  assert.ok(arrivals.some(g=>g.ids.includes("tokyo-danmenzu")));
  assert.ok(arrivals.some(g=>g.ids.includes("geospect-data-portal")));
  assert.ok(arrivals.some(g=>g.ids.includes("all-rivers-ground-interface")));
  assert.ok(arrivals.some(g=>g.ids.includes("japan-map-warper")));
  assert.ok(arrivals.some(g=>g.ids.includes("maptonap-site-analysis")));
  assert.ok(arrivals.some(g=>g.ids.includes("mieruka-city-v4-stats")));
  assert.ok(arrivals.some(g=>g.ids.includes("nied-disaster-monuments")));
  assert.ok(arrivals.some(g=>g.ids.includes("japan-koaza-map")));
  assert.ok(arrivals.some(g=>g.ids.includes("chronomap-2025")));
  const batch = arrivals.find(g=>g.revision==="wattson-webgis-2026-12-08");
  assert.equal(batch.ids.length,69);
  assert.equal(new Set(batch.ids).size,69);
  const ids = new Set(entries.map(e=>e.id));
  assert.ok([...arrivals[79].ids,...batch.ids].every(id=>ids.has(id)));
});

test('public HTML and JSON export the exact current catalog without extra data', async () => {
  const {CatalogRepository} = await services;
  const {buildCatalogExports} = await import('../scripts/export-catalog.mjs');
  const catalog = new CatalogRepository().parse(raw);
  const {html,json} = buildCatalogExports(catalog);
  assert.equal(fs.readFileSync('dist/site-list.html','utf8'), html, 'Run npm run build to refresh public exports');
  assert.equal(fs.readFileSync('dist/site-list.json','utf8'), json, 'Run npm run build to refresh public exports');
  const result = JSON.parse(json);
  assert.equal(result.schemaVersion,1);
  assert.equal(result.count,raw.entries.length);
  assert.equal(result.checked,raw.checked);
  assert.equal((html.match(/<li data-id=/g)||[]).length,raw.entries.length);
  assert.ok(!html.includes('<script'));
  for (const [i,row] of raw.entries.entries()) {
    const [id,title,category,region,type,description,,url] = row;
    assert.deepEqual(result.entries[i], {id,title,url,hostname:new URL(url).hostname,category,region,type,description,...(raw.platforms[id] ? {platforms:raw.platforms[id]} : {})});
  }
  const fake = {checked:'2026-12-08',categories:['<分類>'],entries:[{
    id:'fake',title:'<img src=x>',url:'https://example.com/?q=1&x=2',category:'<分類>',
    region:'日本',type:'試験',description:'試験',private:'not for export'
  }]};
  const simulated = buildCatalogExports(fake);
  assert.ok(simulated.html.includes('&lt;img src=x&gt;'));
  assert.ok(simulated.html.includes('q=1&amp;x=2'));
  assert.ok(!simulated.json.includes('not for export'));
  assert.throws(() => buildCatalogExports({...fake,entries:[{...fake.entries[0],url:'javascript:alert(1)'}]}));
});

test('export query shortcuts only navigate to the two fixed endpoints', () => {
  const {runInNewContext} = require('node:vm');
  const index = fs.readFileSync('dist/index.html','utf8');
  const script = index.match(/<script>\s*(const exportFormat[\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  for (const [search,want] of [['?export=html','./site-list.html'],['?export=json','./site-list.json'],['?page=maps&q=古地図',undefined],['?export=https://example.com',undefined]]) {
    let actual;
    runInNewContext(script,{URLSearchParams,location:{search,replace:target=>{actual=target;}}});
    assert.equal(actual,want);
  }
  assert.ok(index.includes('href="site-list.html"'));
});

test('corrected catalog copy distinguishes related maps, and opens the current Ultra', async () => {
  const {CatalogRepository} = await services;
  const {entries} = new CatalogRepository().parse(raw);
  const map = Object.fromEntries(entries.map(e => [e.id, e]));
  assert.equal(map['overpass-ultra'].url, 'https://ultra.trailsta.sh/');
  assert.match(map['overpass-ultra'].caution, /初期版/);
  assert.match(map['gnw'].caution, /Horizon/);
  assert.match(map['planet-insights-browser'].caution, /EO Browserから移行/);
  assert.match(map['city-guesser'].caution, /Virtual Vacation内/);
  assert.match(map['light-pollution-map-info'].description, /VIIRS・DMSP/);
  assert.match(map['light-pollution-map-app'].caution, /現地の実測ではない/);
  assert.notEqual(map['light-pollution-map-info'].url, map['light-pollution-map-app'].url);
  assert.match(map['musical-osm'].description, /変更セット/);
  assert.match(map['osm-sound-demo-navara'].description, /音楽に合わせて建物/);
  assert.match(map['stellarium'].type, /全天/);
});

test('platform filters, official app links and unclassified catalog records', async () => {
  const {CatalogRepository,SearchService,platformLinkLabel} = await services;
  const parser = new CatalogRepository();
  const {entries} = parser.parse(raw);
  const search = new SearchService();
  const ids = (filter) => search.filter(entries.slice(0,baselineSize),filter).map(e=>e.id);
  assert.deepEqual(ids({platform:'web',q:'Trayn'}), ['trayn']);
  assert.deepEqual(ids({platform:'web',q:'World Monitor'}), ['world-monitor']);
  assert.deepEqual(ids({platform:'mobile',q:'World Monitor'}), []);
  assert.deepEqual(ids({platform:'web',q:'EEW.ONE'}), ['eew-one']);
  assert.deepEqual(ids({platform:'web',q:'ナイロビ 給水日'}), []);
  assert.deepEqual(ids({platform:'mobile',q:'Trayn'}), ['trayn']);
  assert.deepEqual(ids({platform:'mobile',q:'Pinball Map'}), ['pinball-map']);
  assert.deepEqual(ids({platform:'mobile',q:'Atlas Obscura'}), ['atlas-obscura-places']);
  assert.deepEqual(ids({platform:'desktop',q:'Trayn'}), []);
  assert.deepEqual(ids({platform:'desktop'}), ['osm-josm','world-monitor','weatherwise-radar']);
  assert.deepEqual(ids({platform:'web',q:'Vespucci'}), []);
  assert.deepEqual(ids({platform:'mobile',q:'Vespucci'}), ['osm-vespucci']);
  assert.deepEqual(ids({platform:'mobile',category:'歴史・古地図'}), ['railsmaps-world-historical']);
  assert.deepEqual(ids({q:'Trayn スマホアプリ'}), ['trayn']);
  assert.ok(entries.some(e=>!Object.keys(e.platforms).length));
  const {web,ios,android}=entries.find(e=>e.id==='trayn').platforms;
  assert.equal(new URL(web).pathname,'/carte-trains-temps-reel/');
  assert.equal(platformLinkLabel('ios',ios),'App Store（iOS）');
  assert.equal(platformLinkLabel('android',android),'Google Play（Android）');
  assert.throws(()=>parser.parse({...raw,platforms:{trayn:{desktop:'https://user:secret@example.org/'}}}));
  assert.throws(()=>parser.parse({...raw,platforms:{unknown:{web}}}));
  assert.throws(()=>parser.parse({...raw,platforms:{trayn:{bogus:web}}}));
});


test('published map titles and publication platforms are distinct', async () => {
  const {CatalogRepository, SearchService} = await services;
  const {entries} = new CatalogRepository().parse(raw);
  const map = Object.fromEntries(entries.map(e=>[e.id,e]));
  const search = new SearchService();
  assert.equal(map['japan-railways-1950'].title, '1950年の日本の鉄道');
  assert.equal(map['kumoy-urban-planning'].title, '全国都市計画');
  assert.equal(map['kumoy-forest-plan'].title, '森林計画対象森林の確認サイト');
  for (const id of ['japan-railways-1950','kumoy-urban-planning','kumoy-forest-plan','mierune-kumoy-30day-2026']) {
    assert.match(map[id].description, /公開基盤：Kumoy（くもい）。株式会社MIERUNEが提供する、QGISで作成した地図やデータをクラウドで管理し、Webで公開・共有できるサービス。/);
  }
  assert.equal(search.filter(entries,{category:'歴史・古地図',q:'Kumoy 1950年の日本の鉄道'})[0].id,'japan-railways-1950');
  assert.match(map['japan-disused-railways-my-maps'].description, /公開基盤：Google マイマップ/);
  assert.match(map['toyama-kumap'].description, /公開基盤：ArcGIS Dashboards/);
  assert.doesNotMatch(map['google-my-maps'].description, /公開基盤：/);
});
