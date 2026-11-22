# resource :session の余計なルートが完了基準に引っかかる

- フェーズ: 2
- 状態: 未解決
- 決めてほしいこと: 認証ジェネレータの `resource :session` を絞る指示を、どこ（Phase 1 / spec.md / Phase 2）に書くか

## 何が起きたか
Phase 2 の完了基準「`bin/rails routes` に余計なルートが無い」に対し、Phase 1 のジェネレータ生成物 `resource :session` が
`GET /session/edit`・`GET /session`・`PATCH/PUT /session` を出していた（`SessionsController` に該当アクションは無い）。
あわせて `/up` と Active Storage・Turbo の内部ルートも出るため、「余計」の範囲も曖昧。
自分は `config/routes.rb` を `resource :session, only: %i[new create destroy]` に絞り、`/up`・Active Storage・Turbo は対象外と解釈した。

## 選択肢
1. `docs/spec.md` の認証節に「`resource :session, only: %i[new create destroy]` に絞る」を足し、完了基準に「`/up`・フレームワーク内部ルートは対象外」を足す（推奨）
2. Phase 1 の手順にだけ書く
