---
description: トライアル（bin/run-trial.sh）を実行し、終了か停止の後に問題点を洗い出す
argument-hint: <開始フェーズ> [<終了フェーズ>]
---

対象: `$ARGUMENTS`（`<開始> [<終了>]`。空なら使い方を示して終える）

**行うのは実行と洗い出しまで。** 次はユーザーが行うので、提案に留めて実行しない:
`bin/reset-phase.sh`、テンプレート・`patches/` の修正や削除、コミット。

## 1. 事前確認

次を 1 回の呼び出しでまとめて取り、`prompts/trial-phase.md` の前提条件 1・2 の表と照合する。
合わなければ実行せず、どの期待とどう違ったかを報告して終える。

- `git rev-parse HEAD`（開始コミットとして控える）と `git status --short --untracked-files=no`
- `docker info` の成否
- `my-app/Gemfile` の有無
- `docker volume ls --filter name=simple-shelf-scan_db-data --quiet`

`git status` に未コミットの変更があれば、報告に列挙する（止めない）。

## 2. 実行

`bin/run-trial.sh <開始> <終了>` を `run_in_background` で起動し、終了の通知を待つ。
出力を途中で読みに行かない。ユーザーが止めた場合も、その時点のものを 3 で調べる。

## 3. 洗い出し

対象の各フェーズについて、`run-trial.sh` の出力 1 行目の `ログ:` にあるディレクトリ（`CC_TRIAL_LOG_DIR`。既定は
`~/claude-trial-logs/simple-shelf-scan`）の `phase<N>-*.log` の最新を一次情報にする。
1 行目の `transcript=` がそのセッションのトランスクリプト（JSONL。`grep` / `jq` で引く）。

| 観点 | 調べること |
|---|---|
| 結末 | `[phase-result]` の値、`run-trial.sh` の出力の中断理由 |
| 完了の妥当性 | `status=ok` でも、手順書の完了基準のうちコマンドで確かめられるもの（`bin/ci`・`bin/rails routes`・`git check-ignore` 等）を `my-app/` で実行して照合する。Ruby を使うコマンドは `mise exec -- ` を前に付ける。Phase 4 を含むときは本番構成も `phases/phase4-*.md` 手順 4 のとおり起動して `/up`・`users:create` を確かめ、`down`（ボリュームは残す）で止める |
| 報告の不備 | `prompts/trial-phase.md`「報告」の必須項目の欠け・空欄 |
| ツールのエラー | ログ末尾の `[tool-errors]` の各件の原因。`prompts/trial-phase.md`「ツールの制約」や手順書の書き方で防げたか |
| トライアルのコミット | `git log <開始コミット>..HEAD` の各コミットの対象ファイルと本文。`my-app/` の生成物の混入、指示ファイルへの経緯の記述 |
| `patches/` | 新しくできたファイル。手順書の欠陥 / 誤読を招く書き方 / モデル能力の限界 / 道具の不具合 に切り分ける |
| 直前の修正の効果 | 同じフェーズの 1 つ前のログで報告された問題が、今回再現したか |

## 4. 報告

1. フェーズごとの結果（結末・完了の妥当性）を表で
2. 問題点の一覧: 内容 / 分類 / 根拠（ログ・トランスクリプト・ファイルの箇所）/ 対処案
3. ユーザーが決めること（修正の要否、次のリセット位置など）
