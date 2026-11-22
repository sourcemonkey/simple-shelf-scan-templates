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

## 再現（2 回目の Phase 3 実行）
- Google Books は今回もキー無しで 429。`features.md` の「エラーが返った取得元は表の項目どおりに手で書く」に従い手書きした（この点は docs 修正済みで、案 1 は反映されている）。
- NDL の表紙 URL は `curl -A ShelfScan` でも 403（`text/html`）。User-Agent では回避できない。
  `CoverDownloader` は `User-Agent: ShelfScan` を付けているが、docs に指定が無く自分で決めた値。
  実環境でも表紙が取れない可能性が高い（蔵書だけが残る）。
  実サーバーの `/lookup?isbn=9784101010014` は書名・著者・出版社が入り、`<img src>` は取得元の URL のまま出る（ブラウザからは表示される可能性がある）。
- `bin/rails server` は `config/puma.rb` が `certs/` を見るため HTTPS で起動した（`curl -k` が要る）。phase3 手順の `curl` 例は `http` / `https` を明記していない。

## 選択肢
1. 手書きを許容し、docs に「キー無しで 429 のときは手書きでよい」と足す（推奨）
2. `GOOGLE_BOOKS_API_KEY` を持つ環境でのみ実応答を取る前提にする
3. （表紙 403 について）NDL の表紙取得を諦めて Google Books の表紙を優先する、または表紙の取得元を変える
