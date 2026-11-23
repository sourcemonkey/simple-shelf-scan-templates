# セットアップ（依存・設定・開発環境・本番構成）

カレントはプロジェクトルート（`compose.yaml` のあるディレクトリ）。

## バージョン

| ツール | バージョン | 一次情報 |
|---|---|---|
| Ruby | 4.0.10 | `.tool-versions`（`.ruby-version` も同じ値） |
| Rails | 8.1.4.1 | `Gemfile.lock` |
| MySQL | `mysql:8.4.13` | `compose.yaml` / `compose.production.yaml` |
| Bootstrap（CSS のみ） | 5.3.9 | `app/assets/stylesheets/bootstrap.min.css` |
| `@zxing/browser`（UMD 版） | 0.2.1 | `vendor/javascript/zxing-browser.min.js` |

## 開発用 DB

`compose.yaml` の `db`。起動は `docker compose up -d --wait db`（待機ループを自作しない）。

| 項目 | 値 |
|---|---|
| ホスト / ポート | `127.0.0.1` / `3308` |
| 開発 DB / テスト DB | `shelf_scan_development` / `shelf_scan_test`（テスト DB は `docker/mysql/initdb/` が初回起動時に作る） |
| ユーザー / パスワード | `app` / `app_password` |

## Rails の生成

プロジェクトルートで実行する（テンプレートのファイルと同じ場所に展開する）。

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

## 追加する gem

| gem | グループ | 目的 |
|---|---|---|
| `bcrypt` | 既定 | `has_secure_password`（認証ジェネレータが有効にする） |
| `rails-i18n` | 既定 | バリデーションメッセージの日本語化 |
| `dotenv-rails` | development, test | `.env` の読み込み |
| `webmock` | test | 外部 HTTP の遮断とスタブ |
| `rexml` | 既定 | 国立国会図書館サーチの XML 解析（bundled gem のため明示が要る） |

## 設定

| ファイル | 設定 |
|---|---|
| `config/database.yml` | `default` の `host` / `port` / `username` / `password` を `ENV.fetch("DB_HOST", "127.0.0.1")` などで読む（既定値は上表）。生成時の `username` / `password` の行は消す。production は `<<: *default` と `database: <%= ENV.fetch("DB_NAME", "shelf_scan_production") %>` だけにする |
| `config/application.rb` | `config.time_zone = "Tokyo"`、`config.i18n.default_locale = :ja` |
| `config/environments/development.rb` | `config.hosts.clear`（LAN の IP や `*.local` から届くため。開発のみ） |
| `config/puma.rb` | `port ENV.fetch("PORT", 3000)` の行を下の「HTTPS」に置き換える |
| `test/test_helper.rb` | `require "webmock/minitest"` と `WebMock.disable_net_connect!(allow_localhost: true)` |
| `.dockerignore` | `/certs/` を足す（証明書はイメージに焼かず、実行時にマウントする） |

`.env.example`（追跡する）と `.env`（追跡しない。中身は example と同じでよい）:

```
DB_HOST=127.0.0.1
DB_PORT=3308
DB_USERNAME=app
DB_PASSWORD=app_password
GOOGLE_BOOKS_API_KEY=
```

`GOOGLE_BOOKS_API_KEY` は書誌情報の取得で使う（空ならキー無しで呼ぶ）。値は `.env` ではなく `.env.local`
（追跡しない。利用者が `.env.local.example` から作り、キー本体はキーチェーンに置く）に書く。dotenv は `.env.local` を先に読むので `.env` の空行より優先され、テストでは読まれない。

### Google Books API キー（任意・推奨）

キー無しの Google Books はほぼ 429 を返し、NDL で見つからない本の書誌と表紙が取れない。

1. Google Cloud コンソールでプロジェクトを作り、「Books API」を有効にする
2. 「認証情報」→「API キーを作成」。キーの制限で API を Books API に絞る
3. キーを macOS のログインキーチェーンに登録する（`-w` を最後に置くと入力を求められ、シェル履歴に残らない）:
   ```bash
   security add-generic-password -a "$USER" -s shelf-scan-google-books -w
   ```
4. `cp .env.local.example .env.local` する。中身は次の 1 行で、dotenv が起動時にコマンドを実行してキーチェーンから読む
   （キーはファイルに書かない。`.env.local` は git で追跡しない。本番構成では `.env.production` に値を書く）:
   ```
   GOOGLE_BOOKS_API_KEY=$(security find-generic-password -s shelf-scan-google-books -w)
   ```

### HTTPS（`config/puma.rb`）

```ruby
ssl_cert = File.expand_path("../certs/server.pem", __dir__)
ssl_key = File.expand_path("../certs/server-key.pem", __dir__)
if File.exist?(ssl_cert) && File.exist?(ssl_key)
  ssl_bind "0.0.0.0", ENV.fetch("PORT", 3000), cert: ssl_cert, key: ssl_key
else
  port ENV.fetch("PORT", 3000)
end
```

証明書があれば `https://0.0.0.0:3000` だけで待ち受ける（HTTP は受けない）。本番コンテナも同じ設定で動く。

## 証明書（mkcert）

`bin/setup-certs.sh` が `certs/server.pem` と `certs/server-key.pem` を `localhost` / `127.0.0.1` /
LAN の IP / `<ホスト名>.local` 向けに発行する。ホストに mkcert とそのローカル CA（`mkcert -install`。
**ユーザー自身が実行する**）が要る。LAN の IP が変わったら再実行する。

スマホには `mkcert -CAROOT` の `rootCA.pem` を入れて信頼する。

- iPhone: AirDrop 等で送ってプロファイルとしてインストール →「設定 > 一般 > 情報 > 証明書信頼設定」で有効にする
- Android:「設定 > セキュリティ > 証明書のインストール > CA 証明書」

## 開発サーバー

`bin/dev`（Rails 標準。`bin/rails server` を起動する）。PC は `https://localhost:3000`、
スマホは `https://<LAN の IP>:3000`。疎通確認: `curl -fsS https://localhost:3000/up`。

バックグラウンドで起動したものは `pkill -f "rails server|puma"` で止める（起動後のプロセス名は `puma …` に変わる）。

## 本番構成（Docker）

`compose.production.yaml`（テンプレート同梱）: `web`（Rails 生成の `Dockerfile` でビルド）と `db`（MySQL）。
`web` は `./certs` を `/rails/certs` に読み取り専用でマウントし、ホストの 443 をコンテナの 3000 へ渡す。

```sh
cp .env.production.example .env.production   # 値を埋める（SECRET_KEY_BASE は bin/rails secret）
docker compose -f compose.production.yaml --env-file .env.production up -d --build --wait
curl -fsS https://localhost/up
```

マイグレーションは `bin/docker-entrypoint` が起動時に `db:prepare` で行う。初回のユーザー作成:

```sh
docker compose -f compose.production.yaml --env-file .env.production exec web bin/rails users:create EMAIL=me@example.com PASSWORD=<8文字以上>
```

### バックアップと復元

```sh
# バックアップ
docker compose -f compose.production.yaml --env-file .env.production exec -T db sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --single-transaction shelf_scan_production' > backup.sql
docker compose -f compose.production.yaml --env-file .env.production exec -T web tar czf - -C /rails storage > storage.tar.gz

# 復元
docker compose -f compose.production.yaml --env-file .env.production exec -T db sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" shelf_scan_production' < backup.sql
docker compose -f compose.production.yaml --env-file .env.production exec -T web tar xzf - -C /rails < storage.tar.gz
```
