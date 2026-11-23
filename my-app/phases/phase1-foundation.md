# Phase 1: 雛形・認証・HTTPS

Rails アプリを生成し、MySQL・認証・HTTPS の開発サーバーまで動かす。

> **実行場所**: プロジェクトルート（`compose.yaml` のあるディレクトリ）。`cd` は単独で実行し、直後に `pwd` で確かめる。

## 読む docs

`docs/setup.md`（全体）、`docs/spec.md`（「認証」「seeds」）。

## 前提

テンプレート同梱（作成・確認しない）: `CLAUDE.md`、`docs/`、`phases/`、`.claude/`、`.gitignore`、`.tool-versions`、
`compose.yaml`、`compose.production.yaml`、`.env.production.example`、`docker/`、`bin/doctor.sh`、`bin/setup-certs.sh`。

## 実行手順

1. `bin/doctor.sh` を実行する。終了コードが 0 でなければ先へ進まず、`[NG]` と対処をユーザーに示す。
2. `docker compose up -d --wait db` → `docker compose exec -T db mysql -uapp -papp_password shelf_scan_test -e "SELECT 1"`。
   2 つ目が失敗したら古いボリュームが残っている。`docker compose down -v` をユーザーに依頼して止まる。
3. Rails を生成する（プロジェクトルートで実行し、テンプレートのファイルと同じ場所に展開する）:
   ```sh
   gem install rails -v 8.1.4.1 --no-document
   rails _8.1.4.1_ new . --name=shelf_scan --database=mysql --skip --skip-git --skip-kamal --skip-thruster --skip-solid --skip-action-mailbox --skip-action-text --skip-action-cable --skip-jbuilder --skip-system-test --skip-ci
   ```
   | オプション | 無いとどうなるか |
   |---|---|
   | `--skip` | 既存のテンプレートファイルとの衝突で上書き確認が出て止まる |
   | `--skip-git` | 入れ子の git リポジトリになる（`.gitignore` はテンプレート同梱のものを使う） |
   | `--skip-solid` | production に cache / queue / cable 用の DB が別途要求される |
   | `--skip-thruster` | Dockerfile が Thruster 経由で起動し、Puma の HTTPS と食い違う |
   | `--skip-ci` | `.github/` が作られる（`bin/ci` は残る） |
4. `docs/setup.md`「追加する gem」のうち `rails-i18n`・`dotenv-rails`・`webmock` を `Gemfile` に足して `bundle install`
   （`bcrypt` は手順 7 のジェネレータが有効にする。`rexml` は Phase 3）。
5. 「設定」の表・`.env.example` / `.env`・「HTTPS」をすべて反映する。
6. `bin/setup-certs.sh` を実行する。
7. `bin/rails generate authentication` を実行し、`docs/spec.md`「認証」のとおりパスワードリセットを削除し、
   パスワードの長さのバリデーションと `lib/tasks/users.rake` を足す。
8. 仮の本棚: `BooksController#index`（`root "books#index"`）が「本棚（Phase 2 で作る）」とだけ表示する。
   Bootstrap は次で置くだけにする（レイアウトの `stylesheet_link_tag :app` が読むので、link は足さない）:
   `curl -fsSL -o app/assets/stylesheets/bootstrap.min.css https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/css/bootstrap.min.css`。
   ナビバーはこの時点では「本棚」と「ログアウト」だけ。
9. `db/seeds.rb` はユーザーだけ作る（蔵書は Phase 2）。
10. テスト: `users:create` タスク（作成・更新・8 文字未満で失敗）、ログイン必須（未ログインで `/` → ログイン画面）、
    ログイン後に `/` が 200。
11. `bin/rails db:prepare` → `bin/rubocop -a` → `bin/ci`。終了コード 0 になるまで直す。
12. 実サーバー: `bin/rails server` を Bash の `run_in_background` で起動し、
    `curl -fsS --retry 15 --retry-connrefused --retry-delay 1 https://localhost:3000/up` が 200、
    `curl -fsS https://localhost:3000/session/new` にログインフォームがあることを確かめ、`pkill -f "rails server|puma"` で止める。

## 完了基準

- [ ] `bin/doctor.sh` が終了コード 0
- [ ] `config/application.rb` のモジュール名が `ShelfScan`
- [ ] 手順 4 の gem・`bcrypt` と、`docs/setup.md`「設定」の表がすべて反映されている
- [ ] `.env.example` が追跡対象、`.env` と `certs/*.pem` と `config/master.key` が除外対象（`git check-ignore -v` で確かめる）
- [ ] パスワードリセット関連のファイル・ルートが残っていない（`bin/rails routes | grep password` が空）
- [ ] `bin/ci` が終了コード 0
- [ ] 実サーバーの `https://localhost:3000/up` が 200

## やらないこと

`books` テーブル（Phase 2）、外部 API（Phase 3）、スキャン画面と本番 Docker の起動確認（Phase 4）。
