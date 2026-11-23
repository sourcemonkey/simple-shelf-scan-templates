# Phase 3 で手順書・docs に無く自分で決めた箇所（Phase 4 が依存する）

- フェーズ: 3
- 状態: 未解決
- 決めてほしいこと: 下の 5 点を `docs/features.md` / `docs/spec.md` / `phases/phase3-lookup.md` に明記するか、現状の実装を許容するか

## 何が起きたか
Phase 3 は成功（`bin/ci` 終了コード 0、81 tests、`WebMock.disable_net_connect!` のまま通過、HTTP 用 gem の追加は `rexml` のみ）。
実サーバー確認（手順 7）は `https://localhost:3000/lookup?isbn=9784101010014` で結果カードに書名「吾輩は猫である」が出た（表紙は出ず。API キー無しの Google Books が該当なし・失敗だった可能性。warn ログは出ていない）。
次の点は記述が無く、自分で決めた。

1. **`Net::HTTP` の `require` 漏れ（実サーバーでのみ発生）**: 最初の実装では `require "net/http"` を書かず、テストは全て通ったが
   実サーバーで `NameError (uninitialized constant ExternalHttp::Net)`（500）になった。テストでは WebMock が `net/http` を読み込むため検出できない。
   `external_http.rb` と `cover_downloader.rb` の先頭に `require "net/http"` を足して解消。
   手順 7（実サーバー確認）が無いと見逃す。`docs/features.md` の「HTTP は Net::HTTP」に「`require "net/http"` を明示する」と足すと一発で通る。
2. **共通 HTTP モジュール `ExternalHttp` を追加**: 5 クラスに加え `app/services/external_http.rb`（GET・タイムアウト・429 の 1 回再試行・warn ログ）を置いた。
   `sleeper`（`mattr_accessor`）を差し替えて 429 の待ちをテストで潰している（`test_helper.rb` の `setup`）。docs は「待ちは差し替えられるように」としか書かない。
3. **クライアントの戻り値と登録結果の形**: `NdlSearchClient.call` / `GoogleBooksClient.call` は `BibliographicLookup::Result`（`source` は `"ndl"` / `"google"`。NDL の `cover_url` は `nil`）か `nil`。
   `ScannedBookRegistration.call` は `Outcome = Data.define(:status, :isbn13, :book)`（`status` は `:registered` / `:invalid_isbn` / `:not_found`、`registered?` あり）。
   Phase 4 が `scanned_books#create` や `/scan` から使うなら固定したい。
4. **`/lookup` の組み立て**: `resource :lookup, only: :show`・`resources :scanned_books, only: :create`。`scan` パラメーターがあれば `cancelable: true`（`scan=1` 以外の値でも真）。
   `isbn` が空のときは結果カード（`turbo-frame`）を出さずフォームだけ。`scanned_books#create` の失敗は `lookups/_result`（`result: nil`）を 422 で `turbo_stream.replace` する
   （`cancelable` は渡さないので、`/scan` からの失敗表示には「キャンセルする」が付かない。Phase 4 で必要か要判断）。
5. **登録成功の表示**: `scanned_books/_registered.html.erb` に「登録しました: <書名>」を `alert-success` で出し、詳細へのリンクに `data-turbo-frame="_top"` を付けた。

## 選択肢
1. 1 を `docs/features.md` に 1 行追記し、3・4 の固定したい部分（`Outcome` の形・`cancelable` の扱い）を docs / phase4 に書く（推奨）
2. 現状のまま（1 は Phase 3 の再現で毎回同じ穴にはまる）
