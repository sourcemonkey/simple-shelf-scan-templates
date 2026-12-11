# simple-shelf-scan-templates

Rails 8（フルスタック）+ MySQL のアプリを Claude Code に 4 フェーズで生成させるテンプレートキット。
`my-app/` は検証用のサンプル（題材: 蔵書管理アプリ ShelfScan）で、生成 → 検証 → `bin/reset-phase.sh` で破棄、を繰り返す。

- **成果物**: `my-app/CLAUDE.md`・`my-app/docs/`・`my-app/phases/`・`my-app/.claude/`・`my-app/bin/*.sh`・
  `my-app/compose*.yaml`・`bin/`・`prompts/`・`mods/`。実際にフェーズを走らせて再現するかが唯一の判断基準。
- **`my-app/` のフェーズ生成物（Rails アプリ本体）はコミットしない。**
- 稼働先はローカルの Mac。インターネット公開・stg 環境の懸念は論点にしない。

## フックとエージェント

`.claude/hooks/` と `.claude/agents/bulk-reader.md` は対話セッションとトライアルの子セッションの両方に効く。
`~/.claude/` に同名のフックがあっても、このリポジトリではこちらだけが動く。中身を変えたら `~/.claude/` 側にも同じ変更を入れる。

`mods/trial-guard/` は `bin/run-trial.sh` が `--plugin-dir` で子セッションにだけ読み込む mod。変えたら `claude plugin validate mods/trial-guard` と `claude plugin test mods/trial-guard` を通す。

## patches/

ヘッドレス実行（`prompts/trial-phase.md`）が判断を仰ぐ事項を `patches/issue-phase<N>-<slug>.md` に残す。
**対話セッションの開始時に `patches/issue-*.md` があれば、最初の依頼に取り掛かる前に件名を一覧で提示する**
（ヘッドレス実行では提示しない）。解決したら対話セッションで削除する。

## git（このリポジトリ自身）

- `main` に直接コミットしてよい。対話セッションではコミットにユーザーの指示が要る。
  ヘッドレス実行はプロンプトで起動されたこと自体を指示とみなす。
- `git push` しない。`git add .` を使わずファイルを指定し、コミット前に `git status` で混入を確認する。
- Conventional Commits（subject・本文は日本語）。理由・経緯は本文の `Why:` に書く。

## 指示ファイルの書き方

`CLAUDE.md` / `docs/` / `phases/` / `.claude/` / `prompts/` は読まれるたびにトークンを使う。
「何をするか」だけを書き、経緯・日付・観測したエラーはコミットメッセージへ。
注記は「これが無いと実行結果が変わるか」に答えられるものだけ残す。

画面に出る値（見出し・ラベル・ボタン・flash・エラー・状態表示の文言、サイズ・Bootstrap のクラス）で、
手順書や docs に無く実装者が決めたものを見つけたら、「直さない」とせず `my-app/docs/`（`spec.md` / `features.md`）に
具体的な値で定義する。画面に出ない内部実装（クラス構成・戻り値の形など）は対象外。

`my-app/` 配下は `bin/init-project.sh` で利用者のリポジトリへコピーされる（`phases/` と `scaffold-only` マーカー内は除く）。
`prompts/`・`patches/`・トライアルへの言及を書かない。
