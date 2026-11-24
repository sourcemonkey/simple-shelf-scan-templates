# 仕様（モデル・画面・認証）

## 認証

`bin/rails generate authentication`（Rails 8 の認証ジェネレータ）の生成物を使う。利用者は 1 人だが、
すべての画面でログインを必須にする（ジェネレータの既定のまま。`/up` は Rails 標準で対象外）。

- **パスワードリセットは削除する**（メールを送れないため）: `PasswordsController`、`PasswordsMailer`、
  `app/views/passwords/`、`app/views/passwords_mailer/`、`resources :passwords` のルート、
  `test/controllers/passwords_controller_test.rb`、`test/mailers/previews/passwords_mailer_preview.rb`、
  ログイン画面の「パスワードを忘れた」リンク。
- ユーザーの作成と変更は rake タスク `bin/rails users:create EMAIL=<email> PASSWORD=<password>`
  （`lib/tasks/users.rake`）。同じメールアドレスがあればパスワードを更新する。パスワードは 8 文字以上
  （`User` にバリデーションを足す）。成功・失敗を 1 行で出力し、失敗時は終了コード 1。
- ログイン後は `/`（本棚）へ。
- ログイン画面（ジェネレータの英語の文言を置き換える）: 見出し「ログイン」、ラベル「メールアドレス」「パスワード」、
  ボタン「ログイン」。失敗の alert は「メールアドレスまたはパスワードが正しくありません。」、
  回数制限（`rate_limit`）の alert は「しばらくしてからもう一度お試しください。」。
- `config/routes.rb` の `resource :session` は `only: %i[new create destroy]` に絞る。

## モデル

### users / sessions

認証ジェネレータのまま（`email_address`、`password_digest` / `user_id`、`ip_address`、`user_agent`）。

### books（1 レコード＝1 冊）

| カラム | 型 | 制約 | 備考 |
|---|---|---|---|
| isbn13 | string(13) | NULL 可・インデックス（一意にしない） | 同じ本を複数冊持てる |
| title | string | 必須 | 巻数を含めない |
| volume | string | | 巻数（NDL の `dcndl:volume`。例: `19`） |
| authors | string | | 複数は `、` で連結 |
| publisher | string | | |
| published_on | string(10) | | `YYYY` / `YYYY-MM` / `YYYY-MM-DD` |
| metadata_source | string(10) | 必須・既定 `manual` | `manual` / `ndl` / `google`（`inclusion` で検証） |

- 「必須」は `null: false` とモデルの `presence` の両方。`created_at` にインデックス。
- `has_one_attached :cover`。JPEG / PNG / WebP、5MB まで（gem を足さず `validate` で検査する）。
  エラーは「は JPEG / PNG / WebP のいずれかにしてください」「は 5MB 以下にしてください」。
  表示は元画像をそのまま CSS で縮める（variant を使わない）。
- `isbn13` は保存前に `Isbn.normalize` で正規化する。空なら NULL、正規化できなければ
  「は正しい ISBN ではありません」のエラー。
- 属性名は `config/locales/ja.yml` に置く: isbn13=ISBN、title=書名、volume=巻数、authors=著者、publisher=出版社、
  published_on=出版日、cover=表紙（エラーが「ISBNは正しい ISBN ではありません」「書名を入力してください」になる）。
- `display_title`: 画面に出す書名。`volume` があれば `title` + 半角スペース + `volume`（例: `ファイブスター物語 19`）。
  レーベル（シリーズ名）は付けない。一覧・詳細の見出し・結果カード・「登録しました」はこれを使う。
- `scope :search, ->(q)`: `CONCAT_WS(' ', title, volume)` / `authors` / `publisher` の部分一致（OR）。`sanitize_sql_like` を通す。

### `Isbn`（`app/models/isbn.rb`。モジュール）

- `Isbn.normalize(value)` → ISBN-13 の文字列か `nil`。ハイフン・空白を除き、ISBN-10（末尾 `X` 可）は
  チェックディジットを検証して ISBN-13 に変換する。ISBN-13 は 978 / 979 で始まりチェックディジットが正しいこと。
- `Isbn.valid13?(value)` → 真偽値。

## 画面とルーティング

レイアウトは Bootstrap の CSS だけを使う（JS は使わない）。

- ナビバー: ログイン中だけ表示する。左から 本棚 / スキャン / ISBN で探す / 手入力で登録、右端に「ログアウト」
  （`button_to session_path, method: :delete`、`btn btn-outline-secondary btn-sm`）。
  `navbar-expand`（折りたたまない。開閉に JS が要るため）。
- flash: `main` の先頭に、`notice` は `alert alert-success`、`alert` は `alert alert-danger` で出す。
- 各画面の見出しは `h1.h3`。

| メソッド | パス | アクション | 内容 |
|---|---|---|---|
| GET | `/` | `books#index` | 本棚（新しい順。表紙・書名・著者）。`q` で検索。ページ分割はしない |
| * | `/books` | `books` の 7 アクション | 手入力の登録・詳細・編集・削除。`new` は `?isbn=` を初期値にする |
| GET | `/lookup` | `lookups#show` | ISBN の入力フォーム。`?isbn=` があれば下に結果カード |
| POST | `/scanned_books` | `scanned_books#create` | ISBN だけを受け取り、書誌を取得して登録 |
| GET | `/scan` | `scans#show` | バーコードスキャン |

- `/` 以外の `books` のルートは `resources :books, except: :index` とし、`root "books#index"`。
- 削除は `button_to`（`data: { turbo_confirm: "削除しますか？" }`）。

### 蔵書の画面（`books`）

| 画面 | 見出し | 内容 |
|---|---|---|
| 一覧 | 本棚 | 検索欄（プレースホルダー「書名・著者・出版社で検索」）+「検索」ボタン。`list-group` で 1 冊 1 行: サムネイル（48×68px、`object-fit: cover`。表紙が無ければ同じ大きさの `bg-secondary-subtle` の枠）・書名（詳細へのリンク）・著者。0 件（検索で該当なしを含む）は「蔵書がありません。」 |
| `new` | 手入力で登録 | 見出しの下に「ISBN で探す」（`/lookup` へのリンク。Phase 3 で足す）、その下にフォーム |
| `edit` | 編集 | フォーム |
| 詳細 | 書名（`display_title`） | 左に表紙（無ければ縦横比 5:7 の灰色の枠）、右に項目の一覧（`dl`）と「編集」「削除」「本棚へ戻る」 |

- フォームのラベルは ISBN・書名・巻数・著者・出版社・出版日（プレースホルダー「YYYY / YYYY-MM / YYYY-MM-DD」）・表紙
  （`file_field`、`accept="image/*"`）。ボタンは「保存」、横に「キャンセル」リンク（`new` は本棚へ、`edit` は詳細へ）。
  エラーはフォームの上に `alert alert-danger` で `full_messages` を並べる。
- 詳細の項目は ISBN・書名・巻数・著者・出版社・出版日・取得元。取得元は `manual`=手入力、`ndl`=国立国会図書館サーチ、
  `google`=Google Books と表示する。
- flash: 作成「登録しました: <書名>」・更新「更新しました: <書名>」・削除「削除しました: <書名>」（書名は `display_title`）。

### ISBN で探す（`/lookup`）

見出し「ISBN で探す」。ISBN の入力欄（ラベルは `visually-hidden`、プレースホルダー「ISBN（例: 9784101010014）」、
`inputmode="numeric"`、`autofocus`）+「探す」ボタン（GET）。`isbn` が無い・空ならフォームだけで、結果カードを出さない。

### 結果カード（`lookups/_result.html.erb`）

`<turbo-frame id="lookup_result">` で囲み、`/lookup` と `/scan` の両方で使う。
locals は `isbn13:`（不正なら `nil`）・`result:`（書誌。無ければ `nil`）・`owned_count:`（既定 0）・
`cancelable:`（既定 `false`）。

| 状況 | 表示 |
|---|---|
| 書誌あり・未所持 | `card` に表紙（72×102px、`object-fit: cover`。取得元の URL をそのまま `img` に。無ければ同じ大きさの灰色の枠）・書名（`h2.h5`）・著者・出版社 +「登録」（`btn btn-primary`） |
| 書誌あり・所持済み | 上記 +「登録済みです（N 冊）。もう 1 冊追加しますか？」+「追加する」 |
| 書誌なし | `alert alert-warning` に「見つかりませんでした」+「手入力で登録」（`/books/new?isbn=<isbn13>`。`data-turbo-frame="_top"`） |
| ISBN として不正 | `alert alert-warning` に「ISBN として正しくありません」 |

「登録」「追加する」は `button_to scanned_books_path, params: { isbn: }`。
`scanned_books#create` は書誌を**サーバー側でもう一度取得し**（クライアントから書誌を受け取らない）、
登録できたら `turbo_stream.replace "lookup_result"` で `alert alert-success` の「登録しました: <書名>」
（書名が詳細へのリンク。`data-turbo-frame="_top"`）を返す。
書誌が見つからない・不正な ISBN なら同じ枠に上の表の「書誌なし」「ISBN として不正」と同じ表示を出し、ステータスは 422。
差し替える中身も `<turbo-frame id="lookup_result">` で囲む（`/scan` が続けて `src` を設定するため）。
`/scan` から開いたときだけ「キャンセルする」を並べる（`docs/features.md`「読み取った値の扱い」）。
`scanned_books#create` が返す 422 の枠には付けない。

## seeds（`db/seeds.rb`）

`find_or_create_by!` で何度実行しても同じ状態にする（`bin/ci` が test 環境で `db:seed:replant` を実行する）。

- ユーザー: `owner@example.com` / `password123`
- 蔵書 3 冊（`metadata_source: "manual"`、ISBN・表紙なし）: 『吾輩は猫である』夏目漱石、
  『羅生門』芥川龍之介、『自作の同人誌』

fixtures（`test/fixtures/`）のユーザーは `one`（ジェネレータの生成物）を使い、蔵書は `books.yml` に 2 冊置く。
`books.yml` の ISBN は、入力欄のプレースホルダーの `9784101010014` と重ならない値にする（`/lookup` のテストがこの ISBN で未所持を作る）。

## テスト

- `users:create` タスク: 作成・更新・8 文字未満で失敗。
- 認証: 未ログインで `/` → ログイン画面、ログイン後に `/` が 200。
- `Isbn`: ISBN-13（978 / 979）/ チェックディジット誤り / ISBN-10 → 13（末尾 `X` を含む。例: `080442957X` → `9780804429573`）/
  ハイフン・空白 / 桁数違い / 空。
- `Book`: 必須・ISBN の正規化とエラー・`metadata_source` の値・`display_title`・`search`（書名＋巻数でも引ける）・表紙の形式とサイズ。
- `BooksController`: 各アクション（表紙のアップロードを含む）/ 不正な入力で 422 / 未ログインはログイン画面へ。
