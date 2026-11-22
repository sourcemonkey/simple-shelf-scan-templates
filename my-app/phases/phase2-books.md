# Phase 2: 蔵書の手入力 CRUD・表紙

> **実行場所**: プロジェクトルート。

## 読む docs

`docs/spec.md`（「モデル」「画面とルーティング」「seeds」）。

## 実行手順

1. `bin/rails active_storage:install` → `Book` モデルとマイグレーション（`docs/spec.md` の books の表どおり）→ `bin/rails db:migrate`。
2. `Isbn` モジュールと `Book` のバリデーション・正規化・`search` スコープ・表紙の検査。
3. `BooksController`（7 アクション。Phase 1 の仮の `index` を置き換える）とビュー。
   - 一覧: 表紙のサムネイル（無ければ灰色の枠）・書名・著者。検索フォーム（`q`）。
   - フォーム: ISBN・書名・巻数・著者・出版社・出版日・表紙（`file_field`、`accept="image/*"`）。
     `new` は `params[:isbn]` を ISBN の初期値にする。
   - 詳細: 全項目と表紙、編集・削除。
4. ナビバーに「手入力で登録」を足す（「スキャン」「ISBN で探す」は Phase 3・4 で足す）。
5. seeds に蔵書 3 冊、`test/fixtures/books.yml` に 2 冊。
6. テスト:
   - `Isbn`: ISBN-13（978 / 979）/ チェックディジット誤り / ISBN-10 → 13（末尾 `X` を含む）/ ハイフン・空白 / 桁数違い / 空。
   - `Book`: 必須・ISBN の正規化とエラー・`metadata_source` の値・`display_title`・`search`（書名＋巻数でも引ける）・表紙の形式とサイズ。
   - `BooksController`: 各アクション（表紙のアップロードを含む。`fixture_file_upload` 用の画像は
     `cp public/icon.png test/fixtures/files/cover.png` で用意する）/ 不正な入力で 422 / 未ログインはログイン画面へ。
7. `bin/rubocop -a` → `bin/ci`。終了コード 0 になるまで直す。

## 完了基準

- [ ] books のカラム・制約・インデックスが `docs/spec.md` と一致（`db/schema.rb` で確かめる）
- [ ] `bin/ci` が終了コード 0
- [ ] `bin/rails routes` に `docs/spec.md` の `/` と `/books` のルートがあり、余計なルートが無い
  （`/up` と `rails/`・`active_storage`・`turbo` で始まるフレームワークのルートは対象外）

## やらないこと

外部 API（Phase 3）、`/lookup` `/scan`（Phase 3・4）。
