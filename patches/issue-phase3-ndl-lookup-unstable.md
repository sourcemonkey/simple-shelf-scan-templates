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

## 選択肢
1. 実サーバー確認の合格条件を「結果カードが表示される（書名、または見つかりませんでした）」に緩める（推奨）
2. NDL のタイムアウトを延ばす・1 回リトライするよう `docs/features.md` に書く
3. Google Books の API キーを前提にし、キーの無い環境では実サーバー確認を飛ばす
