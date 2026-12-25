# 蔵書の記録と掲載先のプレビュー

## 仕様と受入条件

- ?page=stats では全蔵書を集計。カテゴリと地域は各合計が総数と一致する。世界は分類名。提供形態はWeb・スマホ（iOSとAndroid両対応も1冊）・PC間で重複可。空は未記録。各行から同数の一覧を開き、他条件も追加できる。
- 現存IDにつき履歴の先頭1件を採用。revision末尾の実在日 YYYY-MM-DD だけを月別に集計し、記録範囲と日付不明・履歴なしを分ける。最近の5冊は履歴順。人気は扱わない。
- PCとスマホで台帳→一覧→開閉、Tab・Enter・Escape、戻る、リサイズ、動きの軽減、スターと選書、画像・通信・横あふれを確認する。

## 初回サンプルの確認

dist/data/previews.json はIDと掲載URLが一致する場合のみ使用。重複IDは無効。時刻はUTC。missing はHTMLに対象OGPなし、ok は文字情報あり。未登録・拒否・破損は挿絵と従来の解説へ戻す。地図の動作確認や翻訳は含まない。公開表示の許可と出典を確認した画像だけを専用台帳で許可する。今回は許可リストは空。

robots.txt と公開条件を確認し既掲載4ページのメタタグを手動確認。国土地理院3件は対象なし。NASAはタイトルと説明冒頭のみ出典付きで引用。閲覧・ビルドで自動取得せず、条件不明時は転載しない。
- [国土地理院](https://www.gsi.go.jp/kikakuchousei/kikakuchousei40182.html)
- [NASA](https://www.nasa.gov/nasa-brand-center/images-and-media/)

check、build、単体・ブラウザテスト、prepare:github、git diff --check を実行し、カタログ・履歴・サイト一覧・素材台帳に差分がないことを確認する。

## OGP確認の運用

通常ビルドや閲覧から外部取得を実行しない。取得はPython 3.9以降の標準ライブラリで、リポジトリ直下から手動で行う。収集プロセスは同時に1つだけ起動する。新規掲載先の利用条件、AIアクセス禁止、機微情報、認証・同意の必要性を先に点検する。禁止・保留のIDは scripts/collect_previews.py の HOLD に加える。内容が不明なら説明・画像の再利用を保留する。

```sh
# 追加・掲載URL変更・未記録だけ。中断後の再開も同じ
python3 -B scripts/collect_previews.py --new
# 指定した掲載IDを再確認する場合のみ
python3 -B scripts/collect_previews.py --ids osm
# または90日以上前の記録と未記録を対象にする
python3 -B scripts/collect_previews.py --older-than 90
# 現在の判定件数のみ確認（通信なし）
python3 -B scripts/review_previews.py
# 記録が揃った後に表示JSONを原子的に更新
python3 -B scripts/review_previews.py --write
# 個別に名称を確認した場合のみ --approve-title にIDを指定する
python3 -B scripts/review_previews.py --write --approve-title osm
python3 -B tests/preview_collection.py
```

- IDとカタログURLのペアで .git/preview-audit/ に個別記録を作る。配布・コミット対象外。別のクローンには引き継がれない。report.json は --write 時の全件照合結果。checkedAt は判定時刻、fetchedAt は取得時刻（UTC）。robots は判定に使ったURL・応答、terms は確認した利用条件のURL。null は再利用条件未確認。HTTP 404/410のrobotsは指定なしとして扱い、取得不能・判定不能は安全側で停止。robotsと各社の利用条件は別に扱う。許諾の自動判定は行わない。
- 同時6件、同一ホスト1件、通信間隔は応答終了後1.5秒以上。長い待機指定は保留。HTTP(S)標準ポートのみ、DNSで全候補を検証して公開IPに固定。各段で再検証、www差以外の別ホスト転送、HTTPSからHTTPへの転送、資格情報、危険な拡張子は拒否。リダイレクト最大3回。接続・読み取り待ち7秒、読み取りループの期限12秒、文書ごとに128 KiB、1実行4000要求まで。初回は429と503でホスト停止。以後は500番台すべてで停止する。自動リトライなし。禁止・拒否・編集保留は通常の再収集対象から除外する。解除は根拠を再確認してから個別に扱う。
- robotsと公開HTMLのheadのみを対象にする。画像・JS・地図データは取得しない。HTMLと説明原文を保存せず、対象タグの有無、短い名称候補、判定理由を残す。OGPがあっても地図機能・最新状態・転載許諾の確認にはならない。許可した名称は同一ID・URL・タイトルの場合だけ次回も維持する。オフラインの確認結果が揃わない間は表示JSONを置換しない。
- pending はタグあり、説明と画像は保留。公開用には名称確認済みのものだけタイトルを含める。missing は確認範囲にタグなし。policy はrobotsやヘッダ等による制限、blocked は認証や拒否等、deferred は規約・robots・転送先等の確認待ち、editorial は編集保留。未知の取得不能をmissingに含めない。判定後に編集保留へ変更したものは pageAttempt を残す。
- 初回は地理院地図3件とNASAの手動確認結果を引き継いだ。NASAの短い引用は[提供元](https://www.nasa.gov/spot-the-station/#Tracker)を表示する。[OpenStreetMapの条件](https://www.openstreetmap.org/copyright)にある地図データの許諾をOGP画像・説明文に広げない。今後の説明の掲載には個別の権利審査とコードレビューが必要。

## 画像台帳

dist/data/preview-images.json は空配列から開始。取得済みの素材を使う場合は、権利者・利用範囲・出典・帰属表示と画像の実ファイルを別途確認する。id、url、file（preview-掲載ID.webp、.jpg または .png）、status（approved）、publicDisplay（true）、reviewedOn（年月日）、licenseUrl、sourceUrl、basis、attribution が必要。掲載先と画像台帳の組が一意であり、表示レコードのstatusがok、imageが同名の場合だけローカル素材を読む。画像の追加は素材台帳への登録と人手の承認が前提。壊れた画像は分類挿絵へ戻す。ローカル画像のfileには外部URL、相対パス、SVGや実行可能な形式を指定しない。

## 外部画像を参照する場合

本を開いたときに限り、プレビュー末尾の「許可済みの外部画像を読み込む」を有効にすると、確認済みの画像を掲載先から直接表示できる。初期値はオフ。端末のlocalStorageに選択だけを残す。通信先にはIPアドレスやオリジン等が伝わる。画像はリポジトリに保存しない。ブラウザの通常のキャッシュ動作は通信先の設定による。

- 新しい地図はカタログ追加と通常の同期のみで掲載できる。プレビューや画像台帳に行がなければ既存の分類挿絵を表示する。関連する規約を確認できるまで台帳には何も追加しない。
- 手動収集では単一で同一ホストの静的なHTTPS画像URL候補を非公開チェックポイントの imageCandidate に記録する。画像本体へのリクエストはしない。候補の取り込みと公開許可は独立している。説明文の許可も別に確認する。
- 画像ごとに権利者、第三者の権利、出典表示、直接埋め込み、配信負荷や転送条件を確認する。OGPの存在、リンクやオープンデータの一般条項だけでは承認しない。承認時だけ preview-images.json に mode が external の行を置く。id・url は掲載項目と完全一致、observedAt はプレビューの fetchedAt と同じUTC時刻、sourceUrl は確認した og:image のURL。file は指定しない。共通の公開条件に加え allowHotlink と thirdPartyCleared はともに true が必要。licenseUrl と basis に許可の根拠、attribution に表示するクレジットを記載し、reviewedOn は取得日以降の日付とする。変更・失効時は承認を外す。
- HTTPSの同一オリジン、静的なPNG・JPEG・WebPのパスだけを受け付ける。匿名CORSに対応し、転送のないURLを選ぶ。referrerpolicy は no-referrer。失敗した場合はその本を閉じるまで再試行しない。ブラウザの画像ポリシーで外部の送信先を承認済みオリジンと既存の地理院タイルに限定する。
- 初回の233件はタグの有無だけの記録。今回の判定は .git/preview-audit/external-images.json に保存した。実配信の許可は0件。[OSMFの商標規定 §3.3.4](https://osmfoundation.org/wiki/Trademark_Policy)はロゴをリンクに使う条件で、特定サーバーからの直接配信許可までは確認できなかった。[マピオンのリンク条件](https://help.mapion.co.jp/link/)には地図画像への直リンク制限がある。公式バナーとOGPは区別する。

## 地図の描画技術

全894冊で、公開HTMLを読めた454、制限359、安全上の保留42、資料等39。作者の資料や既存の出典も照合したため、取得の成否と最終判定は異なる。描画方式は確定25、推定のみ118、不明314、対象外86、調査制限351。根拠が得られた範囲に偏りがあり、ウェブ全体の利用率や主方式は示さない。

- 作者が明示した実装、地図の初期化や埋め込みを確認して確定する。参照・スタイル・カタログからの手掛かりは最大でも推定。汎用描画ライブラリだけでは独自実装としない。デモ、コード例、旧版、無関係な装飾や同名の語を除く。プラットフォーム・データ元のみ判明しても描画判定には含めない。
- 1冊のうち描画方式が1件でも確定すれば確定に集計する。各技術とライセンス区分ではその項目内で確定を優先し1冊1回、項目間は重複する。独自開発でOSSの場合も両方に含む。カテゴリの分母はその分類の全冊。
- 例として [PLATEAU](https://github.com/Project-PLATEAU/storytelling-webgis-sample) は [MapLibre 3.3.1](https://github.com/maplibre/maplibre-gl-js/blob/v3.3.1/LICENSE.txt) と [deck.gl 8.9.30](https://github.com/visgl/deck.gl/blob/v8.9.30/LICENSE) が併存。[地理院の例](https://github.com/gsi-cyberjapan/gsivectortile-3d-like-building/blob/master/index.html) の [Mapbox GL JS 1.8.1](https://github.com/mapbox/mapbox-gl-js/blob/v1.8.1/LICENSE.txt) はOSS、[Mini Tokyo 3D](https://minitokyo3d.com/docs/master/developer-guide/migration.html) の [3系](https://github.com/mapbox/mapbox-gl-js/blob/v3.0.0/LICENSE.txt) は独自規約。版の根拠がないMapboxは区分不明。
- ライブラリの区分は各プロジェクトのライセンスを参照する。[Leaflet](https://github.com/Leaflet/Leaflet)、[OpenLayers](https://github.com/openlayers/openlayers)、[CesiumJS](https://github.com/CesiumGS/cesium)、[Three.js](https://github.com/mrdoob/three.js)、[D3](https://github.com/d3/d3)、[Navara](https://github.com/maplibre/navara)、[Cesium-Rust](https://github.com/jinjun1994/cesium-rust) はOSS。[Google Maps](https://developers.google.com/maps/faq) と [ArcGIS Maps SDK](https://developers.arcgis.com/javascript/latest/licensing/) は独自規約。個別サイトやタイルの再利用許諾を意味しない。

### 手動の差分確認

通常の登録・ビルド・画面表示から収集しない。dist/data/technology.json は任意で、IDと掲載URL全体のSHA-256が一致しない行や未登録の本は不明。削除分は集計されない。

1. 対象の規約と安全性を確認し、必要なら除外を更新する。既存のOGP監査が前提。新規分は `python3 -B scripts/collect_previews.py --new`、次に `python3 -B scripts/collect_technology.py --new`。後者は `--ids ID ...` や `--older-than 90` でも選択できる。制限先は再試行しない。公開HTMLの一部だけを読み、JSの取得・実行や地図操作をしない。
2. `python3 -B scripts/collect_technology.py --report` で非公開の .git/map-technology の判定材料を確認。`python3 -B scripts/review_technology.py` は未登録または調査日が新しい差分案を表示する。同日再調査は個別に比較する。
3. 案の全タグと根拠を照合後、採用するIDだけ `python3 -B scripts/review_technology.py --apply ID ...` で反映。確定済みの差し替え、作者の一次資料での確定、誤検出の除外は個別に編集する。根拠は公開HTTPSの固定パスのみ。トークンやソース本文を含めない。削除・URL変更の旧行は `python3 -B scripts/review_technology.py --prune` で整理する。
4. 検証は `python3 -B tests/preview_collection.py`、`npm test`、`npm run test:browser`。統計の件数と絞り込み、詳細の根拠を確認する。
