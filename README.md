# simple-shelf-scan-templates

Claude Code に「Rails 8（フルスタック・Hotwire）+ MySQL」のアプリを **4 フェーズ**で生成させるテンプレートキット。
題材は、書籍のバーコードをスキャンして作る蔵書管理アプリ **ShelfScan**（自宅 LAN 内・利用者 1 人）。

| 項目 | 内容 |
|---|---|
| 構成 | Rails 単体（ERB + Hotwire + importmap。Node.js 不要） |
| HTTPS | Puma が mkcert の証明書で直接 HTTPS |
| 機能 | ログイン（1 人）・手入力 CRUD・書誌情報の取得・スキャン |
| フェーズ | 4 |
| 手順書の置き場 | `my-app/phases/` |
| トライアル | 実行・リセット・スナップショット（ファイルのみ） |

## 構成

```
.
├── CLAUDE.md                  ← キット開発のルール
├── .claude/settings.json      ← ヘッドレストライアル用の許可リストとフックの登録（ルートで起動したとき）
├── .claude/skills/            ← /simple-shelf-scan-templates-trial（トライアルの実行と洗い出し。要約スクリプトつき）
├── .claude/hooks/             ← 大きいファイルの全文読みを止める（shunt-lite）・5 時間枠の超過時に待つ（limit-guard）
├── .claude/agents/            ← bulk-reader（止められたファイルの要点を答える読み取り役）
├── bin/
│   ├── run-trial.sh           ← フェーズごとに別セッションでヘッドレス実行
│   ├── reset-phase.sh         ← my-app/ を Phase N の直前に戻す
│   └── init-project.sh        ← 完成した my-app/ を独立したリポジトリとしてコピー
├── prompts/trial-phase.md     ← ヘッドレス実行用プロンプト
├── mods/trial-guard/          ← トライアルの子セッションだけが読み込む mod（拒否される形の書き換え・停止、docs の節の読み出し、結果マーカーの確認）
├── patches/                   ← ヘッドレス実行からの申し送り（issue-*.md）
└── my-app/                    ← 生成するアプリのルート（ここで claude を起動）
    ├── CLAUDE.md              ← プロジェクトのルール（scaffold-only 範囲はコピー時に削除）
    ├── .claude/commands/      ← /phase <N>・/verify
    ├── phases/                ← フェーズ 1〜4 の手順書（コピーしない）
    │   ├── phase1-foundation.md ← 雛形・認証・HTTPS
    │   ├── phase2-books.md      ← 蔵書の手入力 CRUD・表紙
    │   ├── phase3-lookup.md     ← 書誌情報の取得
    │   └── phase4-scan.md       ← バーコードスキャン・本番構成・アプリの README
    ├── docs/
    │   ├── setup.md           ← バージョン・生成・設定・証明書・本番 Docker・バックアップ
    │   ├── spec.md            ← 認証・モデル・画面・seeds
    │   └── features.md        ← 書誌情報の取得・バーコードスキャン
    ├── bin/doctor.sh          ← 環境の検査
    ├── bin/ci-brief.sh        ← bin/ci の要点だけを出す
    ├── bin/setup-certs.sh     ← mkcert で証明書を発行
    ├── compose.yaml           ← 開発用 MySQL
    └── compose.production.yaml ← 本番構成（web + db）
```

## フェーズの手順書

`/phase <N>` は `my-app/phases/phase<N>-*.md` を読んで実行します。各手順書は「読む docs」「実行手順」「完了基準」
「やらないこと」（Phase 4 は代わりに「ユーザーが手で確認すること」）で構成されます。

| ファイル | 作るもの | 読む docs | 完了基準の要点 |
|---|---|---|---|
| `phase1-foundation.md` | `bin/doctor.sh` の検査、Rails 8 の生成、gem・設定・mkcert の HTTPS、認証（パスワードリセットなし・`users:create` タスク）、仮の本棚、seeds（ユーザーのみ） | `setup.md` 全体、`spec.md` の認証・ナビバー・seeds・テスト | `bin/ci` が 0、実サーバーの `https://localhost:3000/up` が 200 |
| `phase2-books.md` | Active Storage、`Book` モデルと `Isbn` モジュール、`BooksController` の 7 アクションとビュー、ナビバーの「手入力で登録」 | `spec.md` のモデル・画面・seeds・テスト | `bin/ci` が 0 |
| `phase3-lookup.md` | NDL サーチ → Google Books の書誌取得（`Net::HTTP` のみ）、表紙のダウンロード、`/lookup` と `/scanned_books`、結果カード | `features.md` の書誌情報の取得、`spec.md` の `/lookup` まわり | テストで外部に接続しない、`bin/ci` が 0 |
| `phase4-scan.md` | zxing-browser によるスキャン画面（`/scan`）、本番構成（`compose.production.yaml`）の起動検証、アプリの `README.md` | `features.md` のバーコードスキャン、`setup.md` の本番構成・バックアップ・証明書 | `bin/ci` が 0、本番構成の `https://localhost/up` が 200 |

`phases/` は `bin/init-project.sh` で独立させるときにコピーされません。

## 前提

| ツール | 備考 |
|---|---|
| Ruby 4.0.10 | `my-app/.tool-versions`（mise） |
| Docker Desktop | 開発用 MySQL・本番構成 |
| mkcert | `brew install mkcert && mkcert -install`（`-install` はご自身で） |
| mysql-client | mysql2 gem のビルド用。`brew install mysql-client` し、`$(brew --prefix mysql-client)/bin` を PATH に足す |
| Claude Code | |
| Google Books API キー（任意・推奨） | キーは**ご自身で** macOS のキーチェーンに登録し、`my-app/.env.local.example` を `my-app/.env.local` にコピーする（キーはリポジトリ内のファイルに書かない。`.env.local` は git で追跡せず、`bin/reset-phase.sh` でも消えない）。手順は `my-app/docs/setup.md`「Google Books API キー」 |

`cd my-app && bin/doctor.sh` で検査できます。

## 使い方

### 対話で進める

```sh
cd my-app
claude
```

```
/phase 1  → /verify    雛形・認証・HTTPS
/phase 2  → /verify    蔵書の手入力 CRUD・表紙
/phase 3  → /verify    書誌情報の取得（国立国会図書館サーチ → Google Books）
/phase 4  → /verify    バーコードスキャン・本番構成・アプリの README
```

フェーズの切れ目で `/clear` すると文脈が積み上がりません。

### ヘッドレスでトライアルを回す

```sh
bin/reset-phase.sh 1     # テンプレート状態へ（DB も破棄）
bin/run-trial.sh 1 4     # フェーズごとに別セッションで実行（既定モデル: sonnet）
```

成功したフェーズは `CC_TRIAL_SNAPSHOT_DIR`（既定 `~/claude-trial-snapshots/simple-shelf-scan`）の `phase<N>/` に保存されます。
ログは `CC_TRIAL_LOG_DIR`（既定 `~/claude-trial-logs/simple-shelf-scan`）に残ります。途中からやり直すときは:

```sh
bin/reset-phase.sh 3     # Phase 2 の完了時点へ戻す
bin/run-trial.sh 3 4
```

`CC_TRIAL_MODEL=opus bin/run-trial.sh 2` のようにモデルを指定できます。Sonnet 系は記録に専念し、
判断が要るものは `patches/issue-*.md` に残ります。各ログの 1 行目に子セッションのトランスクリプトの場所が入ります。

リポジトリのルートで起動した Claude Code（デスクトップアプリ等）から、実行と結果の洗い出しまでをまとめて行えます
（リセットは先にご自身で）:

```
/simple-shelf-scan-templates-trial 1 4
```

洗い出しの材料（結末・報告の欠け・ツールのエラーの前回比・コミットの警告）は、単独でも出せます:

```sh
python3 .claude/skills/simple-shelf-scan-templates-trial/scripts/digest.py 1 4 --since <開始コミット>
```

### 完成したアプリを独立させる

```sh
bin/init-project.sh ~/works/PrivateProjects/simple-shelf-scan-app
```

## 題材を差し替えるとき

`my-app/docs/spec.md` と `my-app/docs/features.md`、`my-app/CLAUDE.md` の冒頭、Phase 2〜4 の手順書を書き換えます。
`docs/setup.md` と Phase 1 はほぼそのまま使えます（DB 名の `shelf_scan` はアプリ識別子に合わせて置換）。
