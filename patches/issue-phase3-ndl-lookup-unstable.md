# 実サーバーの /lookup で NDL が 429 / タイムアウトになり書名を確認できなかった

- フェーズ: 3
- 状態: 未解決
- 決めてほしいこと: NDL のタイムアウト（各 3 秒）・User-Agent・リトライの扱いを docs で指定するか、実サーバー確認を「書名が入る」から「見つかる/見つからないの表示が出る」に緩めるか

## 何が起きたか
手順 7 で `bin/rails server` を起動し、ログイン後に `/lookup?isbn=9784101010014` を 3 回取得した。
いずれも「見つかりませんでした」の表示になった。`log/development.log`:

```
NdlSearchClient: HTTP 429 (9784101010014)
GoogleBooksClient: HTTP 429 (9784101010014)
NdlSearchClient: Net::ReadTimeout: Net::ReadTimeout with #<TCPSocket:(closed)> (9784101010014)
GoogleBooksClient: HTTP 429 (9784101010014)
NdlSearchClient: HTTP 429 (9784101010014)
GoogleBooksClient: HTTP 429 (9784101010014)
```

同じ時間帯にホストから `curl -A ShelfScan 'https://ndlsearch.ndl.go.jp/api/opensearch?isbn=9784101010014'` を
打つと 200 だったが、直前の別 ISBN への `curl` は 15 秒でタイムアウトした。NDL 側が不安定で、短時間の
連続リクエストで 429 を返している可能性がある（再現は不確か）。Google Books はキー無しで常に 429
（`issue-phase3-google-books-sample.md` と同じ）。

テスト（WebMock）は通るため、クライアントの解析ロジックは `ndl/found.xml`（実応答から要点を抜粋）で確認済み。
実サーバーでの「書名が入る」確認は未達。

`User-Agent: ShelfScan` と 3 秒のタイムアウトは docs に指定が無く、`features.md` の「各 3 秒」のみに従った。

## 追加調査（対話セッション、ホストから 1 件ずつ直列に 19 回）

- 公式ヘルプ（https://ndlsearch.ndl.go.jp/help/api）は「同時リクエスト数には制限」「大量アクセスは遮断する場合あり」とだけ書き、数値の目安は示していない。429・Retry-After・User-Agent の要件も記載なし。
- 429 は NDL 本体が返している（`x-track-id` と `text/xml` の本文付き、`x-cache: Error from cloudfront`）。`Retry-After` は付かない。
- CloudFront にキャッシュの無い OpenSearch は、間隔に関係なく 9 回中 成功 4・429 が 3・タイムアウト（20 秒）2。
  60 秒間隔でも、10 分空けた直後でも 429 が出た。2 秒間隔の連続は 200 → 429 → 200 で、IP ごとの厳しい回数制限ではなさそう
  （全体の同時リクエスト数の上限に当たっていると推測）。
- User-Agent（ShelfScan / ブラウザ風 / なし）・HTTP/1.1 と 2 の違いは結果に影響しなかった。
- OpenSearch の応答は CloudFront に約 22.7 時間キャッシュされる（`cache-control: max-age=81673`）。
  ただし `Accept-Encoding: gzip`（Net::HTTP の既定）付きは別のキャッシュになり、curl でキャッシュ済みの ISBN でも 429 になった。
  「ホストの curl は 200」は、アプリが通ることの裏付けにならない。
- 表紙 `/thumbnail/<isbn13>.jpg` はブラウザ風 UA でも 403。`server: CloudFront` の HTML で、本体ではなく CloudFront（WAF と推測）が返している。

## 選択肢
1. 実サーバー確認の合格条件を「結果カードが表示される（書名、または見つかりませんでした）」に緩める（推奨。1 回あたりの成功率が 4 割程度で、書名の確認は運に左右される）
2. NDL のタイムアウトを延ばす・1 回リトライするよう `docs/features.md` に書く（合格条件の代わりにはならないが、429 の数秒後には 200 が返る例があり、実用上は 429 で 1〜2 秒待って 1 回再試行が効く見込み）
3. Google Books の API キーを前提にし、キーの無い環境では実サーバー確認を飛ばす
4. （1 と併用）手順書に「NDL を curl で直接叩いてアプリの結果と比べない」と書く（キャッシュの違いで比較にならない）
