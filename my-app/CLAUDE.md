# Project: ShelfScan（シェルフスキャン）

書籍のバーコード（ISBN）をスマートフォンのカメラで読み取って作る蔵書管理アプリ。
自宅 LAN 内専用で、利用者は 1 人（ログインはある）。

アプリ識別子: `shelf_scan`（`rails new --name`、DB 名の接頭辞）

## 構成

Rails 8.1 のフルスタック（ERB + Hotwire + importmap。Node.js は使わない）と MySQL。
ブラウザへは Puma が mkcert の証明書で直接 HTTPS を返す（カメラは HTTPS でしか動かない）。
開発は Rails をホストで動かし、MySQL だけ Docker。本番は `compose.production.yaml`（web + db）。

## docs（下表の場面に当たったら、その時点で Read する）

| ファイル | 読む場面 |
|---|---|
| `docs/setup.md` | 依存・設定・DB・証明書・開発サーバー・本番 Docker・バックアップを扱うとき |
| `docs/spec.md` | モデル・画面・ルーティング・認証・seeds を扱うとき |
| `docs/features.md` | 書誌情報の取得・バーコードスキャンを扱うとき |

<!-- scaffold-only:start -->
## 開発フェーズ（順序厳守）

`/phase <N>` で `phases/phase<N>-*.md` を実行し、終わったら `/verify`。

1. 雛形・認証・HTTPS
2. 蔵書の手入力 CRUD・表紙
3. 書誌情報の取得
4. バーコードスキャン・本番構成・README

- 先回りで他フェーズの作業をしない。
- フェーズ実行中はコミットの提案・実行をしない。
<!-- scaffold-only:end -->

## コマンド（カレントはこのディレクトリ）

| 目的 | コマンド |
|---|---|
| 環境の検査 | `bin/doctor.sh` |
| 一括検査（Lint・セキュリティ・テスト・seeds） | `bin/ci-brief.sh`（`bin/ci` の成否と失敗したステップだけ出す。全文は `log/ci.log`） |
| テストだけ | `bin/rails test` |
| 開発サーバー | `bin/dev`（`https://localhost:3000`） |
| 開発用 DB | `docker compose up -d --wait db` |

## ルール

- **docs が正**: 実装と docs が食い違ったら docs に従う。曖昧なら推測せず質問する。
- **完了報告の前に `bin/ci-brief.sh` を通す**（終了コード 0）。
- **破壊的コマンドは事前確認**: `rm -rf`、`db:drop`、`db:reset`、`docker compose down -v`、`git reset --hard` など。
- **秘密情報はコードに書かない**: `.env`（API キーは `.env.local`）に置き、キーだけを `.env.example` に書く。
  `.env.local` は利用者が `.env.local.example` から作るファイルなので、作成・編集しない。
- **依存の追加は理由を 1 行添える**。docs に無い gem / JS を勝手に足さない。
- **Ruby**: rubocop-rails-omakase に従う。ロジックはモデルか `app/services/` に置き、コントローラーを太らせない。
  外部 HTTP はクラスに閉じ込め、テストでは WebMock でスタブする（実際に接続しない）。
- **git**: コミットはユーザーの指示があるときだけ。`git push` しない。`git add .` を使わずファイルを指定する。
  メッセージは Conventional Commits（subject・本文は日本語）。理由は本文の `Why:` に書く。
- **報告**: 「やったこと / 次にやること / 詰まっていること」を簡潔に。
