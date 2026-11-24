# 機能: 書誌情報の取得とバーコードスキャン

## 書誌情報の取得

### 処理（`app/services/bibliographic_lookup.rb`）

`BibliographicLookup.call(isbn13)` → `BibliographicLookup::Result`（`Data.define`: `isbn13` `title` `volume` `authors`
`publisher` `published_on` `source` `cover_url`。`Book` と同じ `display_title` を持つ）か `nil`。

1. 国立国会図書館サーチ → Google Books の順に問い合わせ、**書名が取れた最初の結果**を採る
2. どちらも結果なし・失敗なら `nil`
3. 表紙（`cover_url`）は Google Books の `imageLinks.thumbnail` だけを使う。NDL で書名が取れたときも Google Books に
   問い合わせて表紙だけを採る（Google が失敗・該当なしなら表紙なしで NDL の結果を返す）。
   NDL の表紙 URL（`/thumbnail/<isbn13>.jpg`）は CloudFront が 403 を返すため使わない。

| 取得元 | クラス | リクエスト | 取り出す値 |
|---|---|---|---|
| 国立国会図書館サーチ | `NdlSearchClient` | `GET https://ndlsearch.ndl.go.jp/api/opensearch?isbn=<isbn13>`（RSS / XML） | 最初の `item` の `dc:title` / `dcndl:volume`（巻数）/ `dc:creator`（正規化して重複を除き、`、` で連結）/ `dc:publisher` / `dcterms:issued` |
| Google Books | `GoogleBooksClient` | `GET https://www.googleapis.com/books/v1/volumes?q=isbn:<isbn13>`（`GOOGLE_BOOKS_API_KEY` があれば `&key=`） | `items[0].volumeInfo` の `title`（`subtitle` があれば全角空白で連結）/ `authors` / `publisher` / `publishedDate` / `imageLinks.thumbnail`（`http:` は `https:` にする）。巻数は取らない（`nil`） |

- クラスはすべて `app/services/`。HTTP は Ruby 標準の `Net::HTTP`（使うファイルの先頭で `require "net/http"`。HTTP 用の gem を足さない）。
  リクエストヘッダーに `User-Agent: ShelfScan` を付ける。接続・読み取りのタイムアウトは各 3 秒。
  429 は 1 秒待って 1 回だけ再試行する（待ちはテストで差し替えられるようにする）。
  タイムアウト・429（再試行後も）・5xx・解析失敗は「その取得元では見つからない」として次へ進み、`Rails.logger.warn` を出す。
- 出版日は `YYYY` / `YYYY-MM` / `YYYY-MM-DD` に正規化できたものだけ入れる（できなければ `nil`）。
  NDL は `2003.6` のように `.` 区切り・月が 1 桁で返るため、`-` 区切り・2 桁に直す（`2003-06`）。
- NDL の `dc:creator` は目録形式（`永野, 護, 1960-`）で、同じ人が `夏目, 漱石` と `夏目 漱石` のように重複して返る。
  `NdlSearchClient.normalize_creator` で `,` で分け、年だけの部分（`/\A[\d?-]+\z/`）を捨てて半角スペースでつなぐ（`永野 護`）。

### 登録（`app/services/scanned_book_registration.rb`）

`ScannedBookRegistration.call(isbn)`: `Isbn.normalize` → `BibliographicLookup.call` → `Book` を作る
（`volume` も保存する。`metadata_source` は `Result#source`）→ `cover_url` があれば `CoverDownloader` で取得して添付する
（失敗しても蔵書は残す）。戻り値で「登録した `Book`」「不正な ISBN」「見つからない」を区別できるようにする。

`CoverDownloader.call(url)` → `{ io:, filename:, content_type: }` か `nil`:
`https` のみ、ホストは `books.google.com` / `books.googleusercontent.com` のみ、
リダイレクトは 3 回まで（行き先も同じ検査）、2MB まで、`Content-Type` が `image/jpeg` / `image/png` / `image/webp`。

### 所持数

結果カードの「登録済みです（N 冊）」は `Book.where(isbn13:).count`。

### テスト

- **外部へは接続しない。** WebMock で各 URL をスタブする。
- 応答のサンプルを `test/fixtures/files/ndl/`（見つかる・該当なし。該当なしは `item` の無い RSS）と
  `test/fixtures/files/google/`（見つかる・`totalItems: 0`）に置く。
- 観点: NDL で見つかる（巻数と著者名の正規化を含む。巻数のある応答サンプルも用意する）/ NDL で見つかり表紙は Google から /
  NDL で見つかり Google が失敗しても表紙なしで返る / NDL に無く Google で見つかる / どちらにも無い /
  NDL がタイムアウトして Google で見つかる / NDL が 429 → 再試行で見つかる / 表紙の取得失敗でも蔵書は作られる /
  許可外ホスト・http の表紙は取得しない /
  `/lookup` の 4 つの表示 / `scanned_books#create` の登録・422 / 未ログインはログイン画面へ。

## バーコードスキャン（画面 `/scan`）

### ライブラリ

`@zxing/browser` の UMD 版を vendor に置く（importmap の pin は使わない。jspm 版は分割チャンクを参照するため
vendor に落とすと壊れる）。

```sh
curl -fsSL -o vendor/javascript/zxing-browser.min.js https://cdn.jsdelivr.net/npm/@zxing/browser@0.2.1/umd/zxing-browser.min.js
```

読み込むと `window.ZXingBrowser` ができる。Stimulus コントローラーが必要になった時点で `<script>` を足して
読み込む（URL は `asset_path("zxing-browser.min.js")` を data 属性で渡す）。

### 画面（`scans/show.html.erb` + `app/javascript/controllers/scanner_controller.js`）

- スマホで結果カードまでスクロール無しで見えるよう、上から次の順に詰めて置く（見出し「バーコードスキャン」は `visually-hidden`）。
  - 1 行のボタン: 「カメラを起動」（`btn btn-primary`）「停止」（`btn btn-outline-secondary`。起動するまで `disabled`）
  - `<video>`（`height: 300px; object-fit: cover`。横長に切り抜いて表示する）
  - 状態表示、`<turbo-frame id="lookup_result">`
- 「カメラを起動」のクリックで開始する（iOS はユーザー操作が無いとカメラと音を使えない）。
  `new ZXingBrowser.BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 100 })` の
  `decodeFromConstraints({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } } }, videoElement, callback)`
  で連続して読む。`hints` は `new Map([[2, [ZXingBrowser.BarcodeFormat.EAN_13]]])`
  （2 は `POSSIBLE_FORMATS`。UMD 版は `DecodeHintType` を公開しない）。`TRY_HARDER` は付けない（0.2.1 では回転が効かず重くなるだけ）。
  戻り値の `controls.stop()` を「停止」と Stimulus の `disconnect()` で必ず呼ぶ。
- 起動後、`videoElement.srcObject` の映像トラックの `getCapabilities()` を見て、対応していれば
  `applyConstraints({ advanced: [{ focusMode: "continuous" }, { zoom: 2 }] })` をかける（zoom は min〜max に収める。失敗は無視）。
- 状態表示（`role="status"`）の文言:

  | 時点 | 文言 |
  |---|---|
  | 初期 | 「カメラを起動」を押してください |
  | 起動中 | カメラを起動しています… |
  | 起動後・キャンセル後 | バーコードを映してください |
  | 停止後 | 停止しました |
  | ISBN として処理したとき | <値> を読み取りました |
  | `NotAllowedError` | カメラが許可されていません |
  | `NotFoundError` | カメラが見つかりません |
  | それ以外のエラー | カメラを使えません（<エラー名>） |

### 読み取った値の扱い

| 値 | 扱い |
|---|---|
| 978 / 979 で始まる 13 桁 | ISBN として処理する（チェックディジットの検証はサーバーが行う） |
| それ以外（192 で始まる価格コードなど） | 黙って無視する |
| 直前 3 秒以内に処理したのと同じ値 | 無視する（二重読み取り防止） |

ISBN として処理するときは `navigator.vibrate?.(100)` とビープ音（Web Audio。880Hz のサイン波を 0.12 秒、gain 0.1。`AudioContext` は
「カメラを起動」のクリックで作る）で知らせ、`lookup_result` の `src` を `/lookup?isbn=<値>&scan=1` にする
（結果カードは `lookups/_result.html.erb` を使う）。枠は Stimulus の target にせず、毎回 id で引く
（登録時の `turbo_stream.replace` で要素ごと差し替わり、target 属性が消えるため）。

`scan` があるとき、`lookups/show` は `_result` に `cancelable: true` を渡す。`_result` はそのとき
「登録」/「追加する」の右に「キャンセルする」（`button type="button"`、`data-action="scanner#cancel"`）を横に並べ、
「見つかりませんでした」「ISBN として正しくありません」の表示にも付ける。`scanner#cancel` は枠の `src` と中身を消し、
直前の値を忘れる（同じ本をすぐ読み直せる）。カメラは止めない。

### テスト

- `scans#show`: ログイン時に 200 で、`data-controller="scanner"` と `lookup_result` の枠がある / 未ログインはログイン画面へ。
- `/lookup`: `scan=1` 付きなら「追加する」と「キャンセルする」が並び、不正な ISBN にも「キャンセルする」が付く /
  `scan` 無しでは付かない。
- カメラの動作は自動テストしない（スマホで手動で確かめる）。
