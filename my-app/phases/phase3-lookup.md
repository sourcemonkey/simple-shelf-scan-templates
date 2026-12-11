# Phase 3: 書誌情報の取得

> **実行場所**: プロジェクトルート。

## 読む docs

`docs/features.md`（「書誌情報の取得」と、「バーコードスキャン」の「読み取った値の扱い」「テスト」）、`docs/spec.md`（「画面とルーティング」の `/lookup` `/scanned_books` と「ISBN で探す」「結果カード」）。

## 実行手順

1. `Gemfile` に `rexml` を足して `bundle install`。
2. `app/services/` に `NdlSearchClient`、`GoogleBooksClient`、`BibliographicLookup`、`CoverDownloader`、
   `ScannedBookRegistration`。
3. テスト用の応答サンプル（`docs/features.md`「テスト」）。ネットワークに接続できる場合に限り、
   実在の ISBN 1 件で NDL を `curl` で 1 回呼び、実際の応答の構造をサンプルに反映する
   （1 件ずつ順に呼び、並列にしない。429・タイムアウトなら再試行せず手で書く）。
   Google Books は API キーをコマンドに出さないため呼ばず、`docs/features.md` の表の項目どおりに手で書く。
4. `LookupsController#show`、`ScannedBooksController#create`、`lookups/_result.html.erb`、ルート。
   ナビバーに「ISBN で探す」を足し、`books/new` に `/lookup` へのリンクを置く（`docs/spec.md`「蔵書の画面」）。
   結果カードの `cancelable`・「キャンセルする」もここで作る（`docs/features.md`「読み取った値の扱い」）。
5. テスト（`docs/features.md`「書誌情報の取得」の「テスト」の観点すべてと、「バーコードスキャン」の「テスト」の `/lookup` の項目）。
6. `bin/rubocop -a` → `bin/ci-brief.sh`。終了コード 0 になるまで直す。
7. 実サーバーで 1 回だけ確かめる（ネットワークに接続できる場合のみ）: `bin/rails server` を `run_in_background` で起動し、
   URL は `https://localhost:3000` から始め、引用符で囲む（`?` を含むため）。
   `curl -c` で `/session/new` を取得して Cookie を保存し、HTML から `authenticity_token` を読む。
   `curl -b -c` で `/session` に `authenticity_token`・`email_address`・`password`（seeds のユーザー）を POST し、
   その Cookie で `'https://localhost:3000/lookup?isbn=<実在の ISBN>'` の HTML に結果カード（書名、または「見つかりませんでした」）が
   出ることを見る。書名が入らなければ `log/development.log` の `NdlSearchClient` / `GoogleBooksClient` の行を報告に写す
   （取得元の 429・タイムアウトなら不合格にしない。解析失敗なら直す）。NDL を `curl` で直接呼んで比べない
   （CloudFront のキャッシュでアプリと結果が食い違う）。
   接続できなければ報告に書いて飛ばす。終わったら `pkill -f "rails server|puma"`。

## 完了基準

- [ ] `docs/features.md` の 5 クラスがあり、HTTP は `Net::HTTP` だけで行っている（HTTP 用の gem が増えていない）
- [ ] テストで外部に接続していない（`WebMock.disable_net_connect!` のまま通る）
- [ ] `bin/ci-brief.sh` が終了コード 0

## やらないこと

スキャン画面（`scans#show`・`scanner_controller.js`。Phase 4）。
