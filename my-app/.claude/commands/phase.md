---
description: フェーズの手順書（phases/phase<N>-*.md）を実行する
argument-hint: <フェーズ番号 1〜4>
---

対象: Phase `$ARGUMENTS`

`ls phases/` で `phase$ARGUMENTS-*.md` を引き、Read してその手順を実行する。
番号が空・該当が無い場合は `ls phases/` の一覧を示して終える。

完了したら `/verify` を実行する。
