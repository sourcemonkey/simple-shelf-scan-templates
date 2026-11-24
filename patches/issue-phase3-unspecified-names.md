# Phase 3 で docs に無く自分で決めた名前・構成（Phase 4 が依存しうる）

- フェーズ: 3
- 状態: 未解決
- 決めてほしいこと: 下の 4 点を docs に固定するか、実装側の自由として放置するか

## 何が起きたか
実行したのは Sonnet 系のため、テンプレートは変更していない。docs に無く、自分で決めた箇所:

1. **共通 HTTP 処理**: `docs/features.md` は「クラスはすべて `app/services/`」と 5 クラスだけを挙げるが、
   User-Agent・タイムアウト 3 秒・429 の 1 回再試行を 2 クライアントで重複させないため、
   `app/services/external_http.rb`（`module ExternalHttp`。`ExternalHttp.retry_wait` で待ち秒数をテストが差し替える）を足した。
   完了基準「5 クラスがあり」とは矛盾しない（モジュール）が、docs の表には無い。
2. **`ScannedBookRegistration` の戻り値**: `Outcome = Data.define(:status, :book, :isbn13)`、
   `status` は `:registered` / `:invalid_isbn` / `:not_found`（docs は「区別できるように」とだけ）。
3. **登録成功の差し替え部分**: `app/views/scanned_books/_registered.html.erb`（`<turbo-frame id="lookup_result">` + `alert-success`）。
   docs に部分テンプレート名の指定が無い。
4. **クライアントの戻り値**: `NdlSearchClient.call` / `GoogleBooksClient.call` は属性の Hash か `nil`、
   `BibliographicLookup.normalize_date`（出版日の正規化）は `BibliographicLookup` のクラスメソッド。
   Google は NDL で見つかったときだけでなく、NDL で見つからなかったときも必ず呼ぶ（順に呼ぶので `BibliographicLookup` は常に 2 回目まで進む）。

## 選択肢
1. 1 と 2 だけ docs に 1 行ずつ足す（推奨。Phase 4 のテストが `Outcome` や `retry_wait` に触れうるため）
2. 何も足さない（Phase 4 は `/lookup` の HTML とルートだけに依存するので、実害は今のところ無い）
