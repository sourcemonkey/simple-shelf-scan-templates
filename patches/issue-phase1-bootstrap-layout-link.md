# Phase 1 手順 8 の Bootstrap 読み込み方が書かれていない

- フェーズ: 1
- 状態: 未解決
- 決めてほしいこと: 手順 8 に「`stylesheet_link_tag :app` が `app/assets/stylesheets/` 配下をすべて読むので、レイアウトに `bootstrap.min.css` の link を足さない」と明記するか

## 何が起きたか
手順 8「レイアウトに Bootstrap を入れる」を読み、`stylesheet_link_tag "bootstrap.min"` をレイアウトへ足した。
実サーバーの `/session/new` の HTML で `bootstrap.min-*.css` の `<link>` が 2 回出力されていた
（Rails 標準の `stylesheet_link_tag :app` が配下の全 CSS を読むため）。重複の link を削除して回復した。
「入れる」が「ファイルを置く」だけで足りるのか、link も要るのかが二通りに読める。

## 選択肢
1. 手順 8 に「ファイルを置けば `stylesheet_link_tag :app` が読む。link は足さない」と 1 行足す（推奨）
2. 何もしない（実行結果は変わらず、重複 link が出るだけ）
