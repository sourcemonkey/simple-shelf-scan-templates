# Phase 2 で手順書・docs に無く自分で決めた箇所（Phase 3・4 が依存する）

- フェーズ: 2
- 状態: 未解決
- 決めてほしいこと: 下の 4 点を `docs/spec.md` に明記するか、現状の実装を許容するか

## 何が起きたか
Phase 2 は成功（`bin/ci` 終了コード 0、48 tests、routes・`db/schema.rb` は spec と一致、`db:migrate:status` は全 up）。
次の点は `phases/`・`docs/` に記述が無く、自分で決めた。

1. **`isbn13` のエラーメッセージの属性名**: spec は「は正しい ISBN ではありません」とだけ書く。
   `errors.add(:isbn13, "は正しい ISBN ではありません")` とした結果、`full_messages` は `Isbn13は正しい ISBN ではありません` になる
   （ja ロケールの属性名定義が無いため。画面のエラー一覧にもこの形で出る）。テストもこの文字列に依存している。
2. **flash の文言**: spec は `scanned_books#create` の「登録しました: <書名>」しか定めない。
   `books` では create=「登録しました: <display_title>」、update=「更新しました: …」、destroy=「削除しました: …」（`status: :see_other`）とした。
3. **一覧・詳細の見た目**: サムネイルは 48×68px の `object-fit: cover`、表紙なしは `bg-secondary-subtle` の枠。
   詳細は取得元（`metadata_source`）も表示した。画像は `image_tag url_for(book.cover)`（variant を使わない）。
4. **ナビバーと `/lookup` リンク**: spec の「ナビバー: 本棚 / スキャン / ISBN で探す / 手入力で登録 / ログアウト」と
   「`new` には `/lookup` へのリンクを置く」に対し、`phases/phase2-books.md` は Phase 3・4 で足すとあるため手順書に従い、
   「手入力で登録」だけを `if authenticated?` の中へ足した（[Phase 1 の申し送り](issue-phase1-unspecified-choices.md) と同じ構造）。

## 選択肢
1. `docs/spec.md` に 1（ja ロケールで属性名を定義するか、メッセージに属性名を含めない）と 2 を 1 行ずつ追記する（推奨。Phase 3 の登録画面の文言が揺れなくなる）
2. 現状のまま
