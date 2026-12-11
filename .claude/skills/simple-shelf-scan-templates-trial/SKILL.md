---
name: simple-shelf-scan-templates-trial
description: トライアル（bin/run-trial.sh）を実行し、終了か停止の後に問題点を洗い出す
argument-hint: <開始フェーズ> [<終了フェーズ>]
disable-model-invocation: true
allowed-tools: Bash(bin/run-trial.sh *), Bash(python3 .claude/skills/simple-shelf-scan-templates-trial/scripts/digest.py *)
---

対象: `$ARGUMENTS`（`<開始> [<終了>]`。空なら使い方を示して終える）

**行うのは実行と洗い出しまで。** 次はユーザーが行うので、提案に留めて実行しない:
`bin/reset-phase.sh`、テンプレート・`patches/` の修正や削除、コミット。

## 1. 事前確認

次を 1 回の呼び出しでまとめて取り、`prompts/trial-phase.md` の前提条件 1・2 の表と照合する。
合わなければ実行せず、どの期待とどう違ったかを報告して終える。

- `git rev-parse HEAD`（開始コミット）と `date +%Y%m%d-%H%M%S`（開始時刻）。どちらも 3 で使うので控える
- `git status --short --untracked-files=no`
- `docker info` の成否
- `my-app/Gemfile` の有無
- `docker volume ls --filter name=simple-shelf-scan_db-data --quiet`

`git status` に未コミットの変更があれば、報告に列挙する（止めない）。

## 2. 実行

`bin/run-trial.sh <開始> <終了>` を `run_in_background` で起動し、終了の通知を待つ。
出力を途中で読みに行かない。ユーザーが止めた場合も、その時点のものを 3 で調べる。

## 3. 洗い出し

まず要約を出す（ログの置き場は `CC_TRIAL_LOG_DIR`。既定は `~/claude-trial-logs/simple-shelf-scan`）:

```
python3 .claude/skills/simple-shelf-scan-templates-trial/scripts/digest.py <開始> <終了> --after <開始時刻> --since <開始コミット>
```

出力はフェーズごとの結末・報告の必須項目・ツールのエラー（前回との比較つき）・書き込んだファイル、
開始コミット以降のコミットの対象ファイルと警告。⚠️ と ❌ は判定が粗いので、該当箇所を自分で読んで確かめる。
細部はトランスクリプト（JSONL。要約に載るパス）を `grep` / `jq` で引く。

要約に加えて、次を調べる。

| 観点 | 調べること |
|---|---|
| 完了の妥当性 | `status=ok` でも、手順書の完了基準のうちコマンドで確かめられるもの（`bin/ci`・`bin/rails routes`・`git check-ignore` 等）を `my-app/` で実行して照合する。Ruby を使うコマンドは `mise exec -- ` を前に付ける。Phase 4 を含むときは本番構成も `phases/phase4-*.md` 手順 4 のとおり起動して `/up`・`users:create` を確かめ、`down`（ボリュームは残す）で止める |
| 結末が ok 以外 | `run-trial.sh` の出力の中断理由と、トランスクリプトの最後の数手 |
| ツールのエラー | 各件の原因。`mods/trial-guard/` の判定・`prompts/trial-phase.md`「ツールの制約」・手順書の書き方で防げたか。「再発」は直前の修正が効いていない |
| テンプレートの書き換え | 「書き込んだファイル」のテンプレート・キットの各件が、`prompts/trial-phase.md`「記録と修正」で許された範囲か |
| `patches/` | 新しいファイルを次の 4 つに切り分ける |

`patches/` の分類:

| 分類 | 判断の目安 |
|---|---|
| 手順書の欠陥 | 手順書・docs に必要な値や手順が無い、または食い違っている |
| 誤読を招く書き方 | 書いてはあるが、二通りに読めるか、読み落としやすい位置にある |
| モデル能力の限界 | 書いてあり一通りにしか読めないのに、従わなかった |
| 道具の不具合 | 権限・フック・`run-trial.sh`・ホスト環境が原因 |

## 4. 報告

1. フェーズごとの結果（結末・完了の妥当性）を表で
2. 問題点の一覧: 内容 / 分類 / 根拠（ログ・トランスクリプト・ファイルの箇所）/ 対処案
3. ユーザーが決めること（修正の要否、次のリセット位置など）
