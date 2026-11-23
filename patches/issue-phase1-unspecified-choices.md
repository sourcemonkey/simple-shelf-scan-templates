# Phase 1 で手順書に無く自分で決めた箇所（後続フェーズが依存する）

- フェーズ: 1
- 状態: 未解決
- 決めてほしいこと: 下の 4 点を docs に明記するか、現状の実装を許容するか

## 何が起きたか
Phase 1 は成功（`bin/ci` 終了コード 0、`/up` 200、ログインフォーム表示）。
次の点は `phases/`・`docs/` に記述が無く、自分で決めた。

1. **ナビバーの表示条件**: `docs/spec.md` は「ナビバー: 本棚 / ログアウト」とだけ書く。
   ログイン画面でログアウトを出さないため `authenticated?` のときだけ描画した（`app/views/layouts/application.html.erb`）。
   Phase 2 以降のナビ追加はこの `if authenticated?` の中へ足すことになる。
2. **ログアウトの形**: `button_to "ログアウト", session_path, method: :delete`（ナビバー右端）。
3. **認証まわりの文言**: ジェネレータの英語 flash（`Try another email address or password.` / `Try again later.`）を日本語化した。
   ログイン画面も Bootstrap のフォームに作り直し、「パスワードを忘れた」リンクを削除した。
4. **rake タスクのテスト配置**: `test/tasks/users_rake_test.rb`（`Rails.application.load_tasks` + `assert_output`、失敗は `SystemExit` の `status == 1` を確認）。
   `bin/rails test` が `test/tasks/` も拾うことは `bin/ci` の実行（11 tests）で確認済み。
   また `User` の長さバリデーションは `validates :password, length: { minimum: 8 }, allow_nil: true`（`allow_nil` が無いと、パスワードを変更せず保存する場合に失敗する）。

## 選択肢
1. `docs/spec.md`「画面とルーティング」に 1・2 を、「テスト」に 4 を 1 行ずつ追記する（推奨。後続フェーズの書き方が揺れなくなる）
2. 現状のまま（Phase 2 以降の実行者が既存レイアウトを読んで合わせる）
