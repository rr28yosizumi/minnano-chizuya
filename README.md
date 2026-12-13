# みんなの地図屋さん

**[みんなの地図屋さんを開く](https://rr28yosizumi.github.io/minnano-chizuya/)** ｜ [登録サイト全件一覧](https://rr28yosizumi.github.io/minnano-chizuya/site-list.html)

旅先を歩きたいとき、昔の町並みを知りたいとき、空や海を眺めたいときに。作者がブックマークしてきた地図サイトを整理し、本棚から探せるようにしたリンク集です。

![みんなの地図屋さんのホーム画面](docs/visual-baselines/desktop-home.webp)

## お店の使い方

- **今日のおすすめ**では、店員のリュカが一冊ずつ地図を紹介します。
- **地図一覧**では、キーワード、地域、カテゴリ、利用できる端末から絞り込めます。表紙を開くと紹介文、注意点、提供元へのリンクが表示されます。
- **地図の相談**では、旅や地図作りなどの目的に合わせて本を選べます。
- **お気に入り**はブラウザーに保存されます。別の端末や異なる配信元には自動で引き継がれません。

このサイトの構築と各地図サイトの紹介文の作成には生成AIを活用しています。掲載先の最新の情報、利用条件、地図の更新時期は各提供元でご確認ください。

## 今日のおすすめを編集する

[選書設定](dist/data/daily.json) の `favorites` はイチオシ候補、`seasons` は季節別の候補です。春は3〜5月、夏は6〜8月、秋は9〜11月、冬は12〜2月です。特定の日の1冊目を指定する場合は `dates` に日本時間の日付と地図IDを書きます。

```json
"dates": { "2027-01-01": "gsi" }
```

新着は入荷順の先頭24件から選びます。残る3冊は世界の旅、科学や統計、全体からの意外な一冊です。同じカタログと設定なら全員同じ6冊が並び、午前0時に切り替わります。詳細を読んでいる間は閉じるまで待ちます。

自動選出では過去7日分と今後7日以内の指定を避け、カテゴリの重複を抑えながら、未紹介か前回の紹介が古い地図を優先します。同条件なら日付を使って抽選します。候補が足りないときはカテゴリや候補範囲を広げます。日付指定は最優先です。履歴は現在のデータから計算するため、カタログや設定を変更すると過去の計算結果も変わります。

## ライセンス

このプロジェクトのコードとデータは [MITライセンス](LICENSE) で公開しています。**キャラクター「リュカ」とすべての画像素材は対象外**です。詳しくは[利用条件と出典](RIGHTS.md)をご覧ください。

## お問い合わせ

サイトへのご質問、不具合の報告、ご要望は [GitHub Issues](https://github.com/rr28yosizumi/minnano-chizuya/issues) に投稿してください。同じ内容の投稿が見当たらない場合は、[新しい Issue を作成](https://github.com/rr28yosizumi/minnano-chizuya/issues/new/choose)してください。

- **ご質問・不具合の報告・ご要望**には、空の Issue をお使いください。不具合の場合は、操作手順と実際に起きたことをお知らせください。
- **掲載に関するご依頼**には、「新規掲載」「掲載内容の訂正」「掲載取り下げ」から該当するテンプレートを選び、対象の地図サイト名、URL、参考になる公開資料をお知らせください。

投稿内容は公開されます。連絡先や本人確認資料などの個人情報は投稿しないでください。

## ローカルで開く

HTML、CSS、JavaScriptの静的サイトです。外部パッケージのインストールやAPIキーは不要です。確認には Node.js 24 を使います。

```sh
npm run check
npm run build
npm test
python -m http.server 8080 --bind 127.0.0.1 --directory dist
```

[ホーム画面](http://127.0.0.1:8080/)を開きます。配信対象は `dist/` です。[全件一覧](dist/site-list.html)と[JSON版](dist/site-list.json)はビルドで生成します。ブラウザー試験は[検証手順](docs/verification.md)を参照してください。

## カタログの更新

データの更新前に未反映の編集を確認してください。同期先は手元のファイルです。Sitesへの書き込みやデプロイは行いません。

### Sitesの公開版から取り込む

```sh
npm run sync -- --sites
npm run sync -- --sites --apply
```

最初のコマンドで[公開カタログ](https://map-atlas.r-28bigtree.chatgpt.site/data/catalog.json)と入荷履歴を照合し、追加・変更・紹介文の補完候補を表示します。2つ目は再取得した公開カタログ全体を反映します。同じIDに手元で加えた編集も置き換わります。削除候補や履歴の不整合があれば処理を中止します。

### 手元で追加する

1. [カタログ](dist/data/catalog.json)の末尾に、重複しないIDで既存の10列形式の行を追加します。提供形態は `platforms`、情報の確認日は `checked` に記録します。
2. `npm run sync` で確認し、`npm run sync -- --apply` で新しいIDだけを[入荷履歴](dist/data/arrivals.json)の先頭に追加します。履歴は新しい順に保ち、Gitのコミット順から作り直しません。
3. [リュカの紹介文](dist/data/recommendations.json)を確認します。未登録の地図には短い仮の台詞が入ります。内容に合わせて28文字以内に整えてください。
4. ビルドとテストを再実行し、生成された一覧も含めて差分を確認します。既存の掲載内容を意図的に変更する場合は[回帰テストの基準](docs/verification.md)も確認します。

タイトルには地図や作品の名前を使い、作者・掲載基盤・元データの提供元を区別します。同じドメインでも異なる地図があります。掲載先と出典を確認し、既存のIDを維持してください。[掲載判断の参考記録](docs/wattson-catalog-import.md)

## 実装の案内

| 対象 | ファイル |
| --- | --- |
| 画面とナビゲーション | [shop.mjs](dist/shop.mjs)・[domain.mjs](dist/domain.mjs) |
| ホーム・店内 | [home.css](dist/home.css)・[interior.css](dist/interior.css)・[shop.css](dist/shop.css) |
| 本棚と開閉 | [books.css](dist/books.css)・[reader.mjs](dist/reader.mjs)・[reader.css](dist/reader.css) |
| リュカ | [lyuka.mjs](dist/lyuka.mjs)・[セリフ集](dist/data/dialogue.json) |
| 画像・利用条件 | [素材台帳](dist/assets/asset-manifest.json)・[利用条件](RIGHTS.md) |

## 開発フローと GitHub Pages への公開

1. 最新の `main` から作業ブランチを作成し、変更を加えます。
2. [ローカルで動作を確認](#ローカルで開く)し、変更をコミットして作業ブランチにプッシュします。
3. `main` に向けてプルリクエストを作成します。作成時と追加のプッシュ時に [Catalog CI](.github/workflows/check.yml) がビルドと自動テストを実行します。この段階では公開されません。
4. テスト結果とレビュー内容を確認し、必要な修正を済ませてから `main` にマージします。
5. マージ後に Catalog CI が再度ビルドとテストを実行します。すべての検証に合格すると、`dist/` の内容が GitHub Pages に自動公開されます。

`main` に直接プッシュした場合も、マージ後と同じ処理が走ります。検証に失敗した場合は現在の公開版が維持されます。[GitHub Actions の実行履歴](https://github.com/rr28yosizumi/minnano-chizuya/actions/workflows/check.yml)で結果を確認できます。

手動で再公開するには、GitHub Actions で「Catalog CI」を選び、対象ブランチを `main` にして「Run workflow」を実行します。

## 公開候補の作成

`npm run prepare:github` で配信に必要な素材、ソース、テスト、解説、GitHub用設定を `github-ready/` に出力し、そこでビルドとテストを行います。出力先が既にある場合は上書きしません。Git履歴、Sitesのアカウント設定、試作や原画はコピーしません。素材台帳の参照元には制作時の記録として原画名が残ります。公開候補の作成だけでは外部に送信されません。
