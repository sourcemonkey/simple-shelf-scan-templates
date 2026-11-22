# rails new が同梱の .gitignore に重複行を追記する

- フェーズ: 1
- 状態: 未解決
- 決めてほしいこと: `rails new` による `my-app/.gitignore` の追記差分を、手順書で防ぐか許容するか

## 何が起きたか
`rails _8.1.4.1_ new . --skip-git ...` が、テンプレート同梱の `my-app/.gitignore` の末尾に次を追記した（`append  .gitignore`）。
同梱版には既に `/config/*.key` があるため重複になる。

```
+# Ignore key files for decrypting credentials and more.
+/config/*.key
+
```

`git status --short -- .` に ` M .gitignore` が出て、検証手順 3（混入確認）でノイズになる。
実害は無い（除外対象の判定は変わらない）。このセッションでは `git checkout -- .gitignore` が承認を求められて実行できず、差分は残したまま（コミットしていない）。手順書は変更していない。

## 選択肢
1. 手順 3 の後に「`.gitignore` は `git checkout -- .gitignore` で同梱版へ戻す」と書く（推奨。差分が一つに決まる）
2. 同梱の `.gitignore` から `/config/*.key` を外し、Rails の追記に任せる（`bin/init-project.sh` 経由で利用者に渡る内容が変わる）
3. 放置する
