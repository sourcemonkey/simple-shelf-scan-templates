# Phase 4: バーコードスキャン・本番構成・README

> **実行場所**: プロジェクトルート。

## 読む docs

`docs/features.md`（「バーコードスキャン」）、`docs/setup.md`（「本番構成」「バックアップと復元」「証明書」）。

## 実行手順

1. `docs/features.md`「ライブラリ」のとおり `vendor/javascript/zxing-browser.min.js` を置く。
2. `ScansController#show`、`scans/show.html.erb`、`scanner_controller.js`、ルート。ナビバーに「スキャン」を足す。
   結果カードの「キャンセルする」は Phase 3 で作ってある。
3. テスト（`docs/features.md` のスキャンの「テスト」。`/lookup` の項目は Phase 3 で済んでいる）。`bin/rubocop -a` → `bin/ci-brief.sh` が終了コード 0。
4. 本番構成の検証:
   - `.env.production.example` を `.env.production` にコピーし、`SECRET_KEY_BASE` を `bin/rails secret` の値に、
     パスワードを適当な値にする（`.env.production` は追跡しない）。
   - `docker compose -f compose.production.yaml --env-file .env.production up -d --build --wait`
   - `curl -fsS --retry 15 --retry-connrefused --retry-delay 2 https://localhost/up` が 200
   - `docs/setup.md` の `users:create` を本番コンテナで実行できる
   - `docker compose -f compose.production.yaml --env-file .env.production down`（ボリュームは残す）
5. `README.md`（Rails の生成物）を書き換える: 概要 / 前提ツール（`docs/setup.md`「前提ツール」）/ セットアップ（`bin/doctor.sh` → DB →
   `bin/setup-certs.sh` → `bin/setup`。Google Books API キーは `.env.local`）/ 開発サーバーとテストアカウント / スマホへの証明書の入れ方 /
   本番構成の起動とユーザー作成 / バックアップと復元。値は `docs/setup.md` から写し、docs へのリンクで済む所はリンクにする。

## 完了基準

- [ ] `bin/ci-brief.sh` が終了コード 0
- [ ] 本番構成で `https://localhost/up` が 200、`users:create` が成功
- [ ] README に上記の各節がある
- [ ] `.env.production` が除外対象

## ユーザーが手で確認すること（報告に列挙する）

- スマホ（`https://<LAN の IP>:3000`）でログインし、`/scan` でバーコードを読んで登録まで通ること
- 登録済みの本を読むと「登録済みです」が出ること、価格コード（192…）を読んでも何も起きないこと
- 登録後もカメラを止めずに次の本を読めること、「キャンセルする」で結果が消えて同じ本をすぐ読み直せること
