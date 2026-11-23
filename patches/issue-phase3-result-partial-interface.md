# `lookups/_result` のローカル変数と失敗時の部分テンプレートが docs で決まっていない

- フェーズ: 3
- 状態: 未解決
- 決めてほしいこと: `_result` の locals 名と、`scanned_books#create` の失敗表示・HTML 形式の扱いを docs に書くか

## 何が起きたか
`docs/spec.md`「結果カード」は表示内容と `cancelable: true` だけを定めており、次を自分で決めた。Phase 4 が `_result` を `/scan` から使うため、書き方が変わりうる。

- `_result` の locals: `isbn13:`（不正なら `nil`）・`result:`（`BibliographicLookup::Result` か `nil`）・`owned_count:`（既定 0）・`cancelable:`（既定 false）
- 「キャンセルする」は `lookups/_cancel.html.erb` に切り出して `_result` から呼ぶ
- `scanned_books#create` の失敗は `scanned_books/_failure.html.erb`（不正な ISBN・見つかりませんでした・登録できませんでした）で、成功は `_registered.html.erb`。
  422 の文言は `_result` の「見つかりませんでした」「ISBN として正しくありません」と同じにした（「手入力で登録」リンクは見つからないときだけ）
- `turbo_stream` 以外（HTML）で POST された場合は、成功なら詳細へリダイレクト、失敗なら 422 のページ（`failure_page.html.erb`）にした
- `ScannedBookRegistration` の戻り値は `Outcome`（`status` が `:registered` / `:invalid_isbn` / `:not_found` / `:failed`、`book`、`isbn13`）
- `ExternalHttp`（`app/services/external_http.rb`）に Net::HTTP の共通処理と 429 待ちの差し替え口（`ExternalHttp.sleeper=`）を置いた。
  `docs/features.md` の「5 クラス」に数えない補助モジュール

## 選択肢
1. `docs/spec.md`「結果カード」に `_result` の locals 名を 1 行足す（推奨。Phase 4 の差し込みで名前がずれるのを防ぐ）
2. 何もしない（Phase 4 は生成済みの `_result` を読んで合わせる）
