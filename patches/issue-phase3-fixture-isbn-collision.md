# /lookup のテストで使う ISBN が fixtures の本と重なり「未所持」を作れない

- フェーズ: 3
- 状態: 未解決
- 決めてほしいこと: fixtures の ISBN と、`/lookup` のテストで使う ISBN の衝突を docs でどう避けるか

## 何が起きたか
`docs/spec.md` の入力欄プレースホルダーが `9784101010014`（『吾輩は猫である』新潮文庫）で、
`test/fixtures/books.yml` の `one`（坊っちゃん）も同じ `isbn13: "9784101010014"`。
Phase 3 のテストでこの ISBN を使う（NDL の応答サンプルの実在 ISBN も同じ）と、`Book.where(isbn13:).count` が 1 になり、
「未所持なら『登録』」の期待が「登録済みです（1 冊）」「追加する」になって落ちた。

```
LookupsControllerTest#test_見つかって未所持なら「登録」
Expected: "登録"
  Actual: "追加する".
```

自分は `lookups_controller_test.rb` の `setup` で `Book.where(isbn13: ISBN).delete_all` して回避した。

## 選択肢
1. `docs/spec.md` の fixtures 節に「`books.yml` の ISBN は、プレースホルダーの `9784101010014` と重ならない値にする（Phase 3 のテストが未所持を作れない）」と書く（推奨。Phase 2 の生成物にも効く）
2. `docs/features.md`「テスト」に「fixtures の本と ISBN が重なるなら `setup` で消してから始める」と書く
