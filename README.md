# Palette Classic

iPadで線画や立ち絵を描き、同じ画面で資料と仕上がりを確認できる日本語のペイントアプリです。13インチiPad Proを横向きにして使う場合を優先しています。PCではマウスとキーボードで操作できます。

[Palette Classicを開く](https://tetoriapot.github.io/PaletteClassic/) ／ [操作ガイド](docs/UI.md) ／ [動作確認記録](docs/BASELINE.md)

## iPadのホーム画面に追加する

1. オンラインでiPadのSafariから[公開ページ](https://tetoriapot.github.io/PaletteClassic/)を開きます。
2. 共有ボタンをタップし、「ホーム画面に追加」を選びます。項目が見当たらない場合は「表示を増やす」をタップします。
3. 「ウェブアプリとして開く」が表示されたらオンにし、「追加」をタップします。[Appleの操作手順](https://support.apple.com/ja-jp/guide/ipad/ipad8f1f7a29/ipados)も参照できます。
4. 初回はオンラインでホーム画面のアイコンから起動します。初めてオフライン用のファイルを保存すると「オフラインで使えるようになりました」と表示されます。通信を切って開き直し、描画できるか確認します。

筆圧対応のApple Pencilでキャンバスに描くと、初期設定では指の操作が画面移動に切り替わります。「筆圧」の横の設定ボタンで、サイズと濃度を個別に選べます。指でも描く場合は「指で描く」をオンにします。

## 作品を保存する

アプリは画像と作品を端末内で処理し、作品や資料をサーバーに送信しません。IndexedDBに直近の1作品を自動保存します。ブラシ7枠、筆圧、アンチエイリアス、色などはlocalStorageに記録します。

アプリを閉じる前に画面下部の「端末に自動保存済み」を確認してください。作品を新規作成したり、別の作品を開いたりすると、自動保存の対象が変わります。

残したい作品は「保存」→「レイヤー付き作品（.pcl）」からダウンロードし、iPadの「ファイル」に保存してください。アプリの「ファイル」→「作品・画像を開く」で編集を再開できます。画像として書き出すときは、PNGなら透明部分を保ち、JPEGなら透明部分を白にします。

アプリの更新時に作品や設定を消去することはありません。端末の空き容量不足やサイトデータの削除で保存内容を失う場合があります。Safariからホーム画面のアプリに移るときや、別の端末や配信先で開くときは、作品を `.pcl` で移してください。資料、履歴、ブラシ設定は作品ファイルに含まれません。

## GitHub Pagesに公開する

1. [リポジトリ](https://github.com/Tetoriapot/PaletteClassic)の「Settings」→「Pages」で、「Build and deployment」の「Source」に「GitHub Actions」を選びます。[GitHubの設定ガイド](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)に権限と配信方法の説明があります。
2. 手元で `npm test` と `npm run build` を実行し、変更したファイルを確認してコミットします。個人の作品、資料画像、認証情報をリポジトリに入れないでください。
3. `git push origin main` で[公開ワークフロー](.github/workflows/pages.yml)が動きます。テストとビルドに成功すると、`dist/` から作った配信用コピー `build/dist/` の中身だけを公開します。
4. [Actionsの実行結果](https://github.com/Tetoriapot/PaletteClassic/actions/workflows/pages.yml)で `build` と `deploy` の成功を確認し、公開ページを開きます。手動で再配信する場合は「Run workflow」で `main` を選びます。

HTML、画像、起動URL、Service Workerの登録先は相対パスです。別のリポジトリで公開する場合は、マニフェストの `id` も公開先に合わせます。[相対指定したid](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/id)はサイトのルートが基準です。

更新版を使うときは、オンラインで一度開いて自動保存を確認し、Palette Classicを開いているタブとアプリをすべて閉じてから起動します。更新のためにサイトデータを消す必要はありません。

## 開発を引き継ぐとき

**Codexに渡すとき**　ZIPを展開して、この README と `AGENTS.md` が見えるフォルダーを開き、[最初の指示文](START_HERE.md)を送ってください。アプリの編集対象は `dist/` 内のファイルです。ビルドで自動生成するフォルダーとして扱うとソースを失います。

## 最短の起動手順

Node.js 20以上とnpmを使います。ローカルでの起動に外部パッケージのインストール、ビルド、APIキーは不要です。このフォルダーで実行します。

```sh
npm test
npm start
```

PCのブラウザで [http://127.0.0.1:4173/](http://127.0.0.1:4173/) を開きます。停止は Ctrl+C。ポートが使用中なら `npm start -- 4180` でポートを変更できます。Node.js だけでも `node --test` と `node tools/serve.cjs` で同じ操作ができます。

- 開発サーバーは起動したPC内で使います。iPadのSafariで新版を確認するときは、許可されたHTTPSのテスト環境で `build/dist/` を配信します。配信先を変更した場合、前の環境の自動保存は引き継がれません。
- 読み込みや自動保存を試すときはテスト用のブラウザプロファイルを使います。必要な作品は先にレイヤー付き `.pcl` で書き出してください。
- 配信前に `npm run build` を実行すると、原本を変更せずに `build/dist/` を作成します。ファイルの内容に応じてService Workerのキャッシュ名が変わります。ローカルのHTTPではService Workerを自動登録しません。

## 最初の動作確認

1. 初回は「星の海」が開きます。左の「コントロール」でサイズ37、濃度122を入力し、「＋ 登録」で7番を選びます。別の枠に切り替えて、7番で値が戻るか確かめます。
2. 上の「イメージビュー」で `dist/moon.webp` を資料として読み込み、「プレビュー」も開きます。中央で絵を描き、プレビューだけに線が増えることを見ます。
3. 「ファイル」から [検証用作品](fixtures/resize-check.pcl) を開きます。幅64を80に、高さ48はそのまま、基準を左上にすると右側に16pxの余白ができます。手順と正解は [手動テスト](docs/QA.md) にあります。

## 目的別の入口

| ファイル | 使う場面 |
|---|---|
| [START_HERE.md](START_HERE.md) | 最初にCodexへ送る指示 |
| [AGENTS.md](AGENTS.md) | コードの扱い、互換性、作業の終え方 |
| [TASKS.md](TASKS.md) | 最初の検証と、後から選べる改善候補 |
| [企画と範囲](docs/PRODUCT.md) | 使い手、作業例、実装済みの範囲 |
| [画面設計と操作](docs/UI.md) | iPadのパネル配置、操作、例外時の挙動 |
| [機能・データ仕様](docs/SPEC.md) | 筆圧計算、履歴、ファイル形式、サイズ上限 |
| [テスト手順](docs/QA.md) | ブラウザ、iPad、Apple Pencilでの再現手順 |
| [動作確認記録](docs/BASELINE.md) | 実際に確かめたことと実機検証待ちの項目 |

## フォルダーの役割

- `dist/`　アプリ本体、作例、PWA用ファイルの原本です。
- `build/dist/`　公開用のコピーです。変更は原本に加えてからビルドし直してください。
- `tests/`　Node.js 標準機能で実行する回帰テスト。
- `fixtures/`　画像の位置と保存形式を検証する小さなサンプル作品。
- `tools/`　依存パッケージ不要のローカル開発サーバーと配信用コピーの作成処理。
- `docs/`　企画、画面、機能と確認方法。
