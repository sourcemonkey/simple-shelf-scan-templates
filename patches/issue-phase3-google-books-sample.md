# Google Books の応答サンプルを実 API から取れなかった

- フェーズ: 3
- 状態: 未解決
- 決めてほしいこと: Google Books のサンプルを実応答で作る手順を維持するか、既知の構造からの手書きを許すか

## 何が起きたか
`curl 'https://www.googleapis.com/books/v1/volumes?q=isbn:9784101010014'` が API キー無しで 429 を返した。

```
"code": 429, "message": "Quota exceeded for quota metric 'Queries' and limit 'Queries per day' ... quota_limit_value: "0"
```

`docs/features.md`「テスト」は実応答の構造をサンプルに反映する指示だが反映できず、
`test/fixtures/files/google/found.json` は公開ドキュメントの構造（`items[0].volumeInfo`）から手書きした。
NDL は実応答を取得して反映済み（`dcterms:issued` が `2003.6` 形式だったため features.md に追記した）。
また NDL の表紙 URL（`/thumbnail/<isbn13>.jpg`）に素の `curl` で GET すると 403 が返った（`User-Agent` 無し）。
クライアントは 403 を「取得失敗」として蔵書だけ残すので動作上は問題ないが、実サーバーでの表紙取得は未確認。

## 選択肢
1. 手書きを許容し、docs に「キー無しで 429 のときは手書きでよい」と足す（推奨）
2. `GOOGLE_BOOKS_API_KEY` を持つ環境でのみ実応答を取る前提にする
