# 既存の DB ボリュームには並列テスト用の GRANT が反映されない

- フェーズ: 3
- 状態: 未解決
- 決めてほしいこと: Phase 1 を済ませた既存ボリュームの利用者への案内方法

## 何が起きたか
テストが 50 件を超えて並列実行になった途端、全件が次のエラーで落ちた（Phase 2 までは 50 件未満で単独実行だった）。

```
DRb::DRbRemoteError: There is an issue connecting to your database with your username/password, username: app.
```

`app` が `shelf_scan_test` にしか権限を持たず、並列ワーカーの `shelf_scan_test-N` に入れなかった。
`docker/mysql/initdb/01-create-test-database.sql` の GRANT を `` `shelf\_scan\_test%` `` に直した（コミット済み）。
initdb は空のボリュームでしか走らないため、このセッションでは既存ボリュームに root で同じ GRANT を手で適用した。

## 選択肢
1. 現状のまま（新規ボリュームは修正済み。既存利用者は `docker compose down -v` で作り直すか手で GRANT）
2. Phase 3 の手順に「既存ボリュームなら GRANT を適用する 1 行」を足す（推奨）
