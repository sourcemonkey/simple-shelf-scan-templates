---
description: 直前の作業が完了基準を満たしているかセルフチェックする
---

カレントはプロジェクトルート（`compose.yaml` のあるディレクトリ）。

1. `Gemfile` がある場合: `bin/ci` が終了コード 0
2. `Gemfile` がある場合: `bin/rails db:migrate:status` がすべて `up`
3. `git status --short -- .` に `.env`・`.env.local`・`.env.production`・`certs/*.pem`・`config/master.key` が出ていない
4. 直前に実行した手順書（`phases/phase<N>-*.md`）の「完了基準」を Read し、各項目を確かめる。
   手順書が無い作業なら `CLAUDE.md` のルールに沿っているかを確かめる。

報告:

```
✅ <項目> — 根拠: <実行したコマンドと出力の要点>
❌ <項目> — 原因 / 対処案
⚠️ <項目> — コマンドで確かめられなかった理由（docs とコードを読み比べただけの項目はここ）
```

❌ があれば次の作業に進まずに対処する。
