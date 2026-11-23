# Phase 4 手順 2 の「キャンセルする」追加が Phase 3 の生成物と重複する

- フェーズ: 4
- 状態: 未解決
- 決めてほしいこと: 「キャンセルする」を Phase 3 と Phase 4 のどちらで作るかを手順書で一つに決める

## 何が起きたか
Phase 4 の手順 2 は「`lookups/show.html.erb` と `lookups/_result.html.erb` に『キャンセルする』を足す」と言うが、
着手時点で `app/views/lookups/_cancel.html.erb`（`data-action="scanner#cancel"`）、`_result` の `cancelable` ローカル、
`show` の `cancelable: params[:scan].present?`、`lookups_controller_test.rb` の scan 付きテストがすべて Phase 3 で作られていた
（`phases/phase3-*.md` の申し送り: `docs/features.md`「読み取った値の扱い」を先読みしたものと思われる）。
自分は既存を変更せず、そのまま使った。`scanner#cancel` を呼ぶボタンが Phase 3 時点では参照先の無い Stimulus action になる。

## 選択肢
1. Phase 4 の手順 2 の該当文を「（Phase 3 で作成済みならそのまま）」と読めるよう直す（推奨: 実行結果が変わらない）
2. Phase 3 でキャンセルを作らないよう手順書・docs に明記し、Phase 4 に集約する
