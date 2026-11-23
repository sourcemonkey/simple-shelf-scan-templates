# Phase 4 で手順書に無く自分で決めた箇所・二通りに読めた箇所

- フェーズ: 4
- 状態: 未解決
- 決めてほしいこと: 下記を docs / phases に書き足すか、現状の自由に任せるか

## 何が起きたか

Phase 4 は `bin/ci` 終了コード 0、本番構成で `https://localhost/up` が 200、`users:create` 成功まで詰まりなく通った。
以下は手順書・docs が決めておらず、自分で埋めた（または二通りに読めた）箇所。

1. **「キャンセルする」の追加が Phase 3 で済んでいた**: `phases/phase4-scan.md` 手順 2 は
   `lookups/show.html.erb` と `lookups/_result.html.erb` に「キャンセルする」を足すと書くが、Phase 3 の成果物に
   `cancelable` 対応（`_result` の `cancel_button`、`LookupsController` の `@cancelable`、テスト）が既にあった。
   手順 2 のその行は何もせず飛ばした。
2. **`scanner_controller.js` の公開インターフェース**: docs は `cancel` アクションと `disconnect()` だけを規定する。
   自分で `start` / `stop` アクション、targets（`video` `status` `start` `stop`）、values（`libraryUrl`）を決めた。
   ライブラリの `<script>` 読み込みは `start` の中で行い、`window.ZXingBrowser` があれば再読み込みしない。
3. **状態表示の文言**: 「「カメラを起動」を押してください」「カメラを起動しています…」「バーコードを映してください」
   「停止しました」「<isbn> を読み取りました」を自分で決めた。カメラエラーの「それ以外」は `カメラを使えません（<エラー名>）`。
4. **ビープ音の仕様**: 880Hz のサイン波 0.12 秒、gain 0.1（docs は「短いビープ音」のみ）。
5. **登録失敗（422）の差し替えに「キャンセルする」が付かない**: `ScannedBooksController#create` は
   `lookups/result` を `cancelable` 無しで描画する。docs（spec.md「結果カード」）は「`/scan` から開いたときだけ並べる」と
   あるだけで、422 の枠を指すかが不明。現状は付かない（`scan` を渡す手段も無い）。
6. **スキャン画面の `<video>` 属性**: `playsinline muted` と `w-100 bg-dark rounded` を自分で付けた
   （iOS でインライン再生するために `playsinline` が要る）。
7. **ルート**: `resource :scan, only: :show`（`scan_path`）を `resource :lookup` の次に置いた。
8. **README の前提ツール節**: 「mise・Docker Desktop・mkcert」と書いた（`bin/doctor.sh` の検査項目から推測）。
   ホストへの mkcert の入れ方（`brew install mkcert`）は docs に無く書いていない。
9. **本番検証の値**: `.env.production` のパスワードは固定の適当な文字列、`GOOGLE_BOOKS_API_KEY` は空のまま。
   `users:create` は `trial@example.com`。バックアップ・復元のコマンドは実行していない（README へ docs から転記しただけ）。

## 選択肢

1. 項目 1 のみ、`phases/phase4-scan.md` 手順 2 から「`lookups/...` に「キャンセルする」を足す」を削る。
   Phase 3 で既に入る前提に揃える（推奨。再現上の差が出ない）。
2. 項目 5 は `docs/spec.md` に「422 の枠にも `cancelable` を引き継ぐ／付けない」を明記する（推奨は付けない。
   `scanner#cancel` が無くても次の読み取りで枠は差し替わるため）。
3. 項目 2〜4・6 は後続が依存しないため、docs に書かず自由のままにする（推奨）。
4. 項目 9 のバックアップ・復元は、ユーザーが一度手で試す。
