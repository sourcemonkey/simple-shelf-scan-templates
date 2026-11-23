# Phase 2 手順 6 の「表紙の形式」テストの書き方が示されていない

- フェーズ: 2
- 状態: 未解決
- 決めてほしいこと: 手順 6 に「表紙の形式のテストは、宣言する content_type ではなく実際の画像バイト列（GIF など）で作る」と 1 行足すか

## 何が起きたか
`Book` のテストで、PNG のバイト列（`cover.png`）に `content_type: "image/gif"` を付けて添付し、
形式エラーを期待したところ失敗した。

```
BookTest#test_表紙は画像形式を限る [test/models/book_test.rb:75]:
Expected true to be nil or false
```

Active Storage が内容から content_type を判定し直すため、宣言値が無視されて PNG として通った。
GIF のバイト列（`"GIF89a..."`）を渡すテストに直して回復した。

## 選択肢
1. 手順 6 の `Book` の項に 1 行足す（推奨。実行結果が変わる＝初回テストが落ちる）
2. 何もしない（利用者が同じ失敗を自力で直す）
