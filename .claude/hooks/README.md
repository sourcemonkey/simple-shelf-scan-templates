# .claude/hooks

`.claude/settings.json` の `PreToolUse` に登録しているフック。対話セッションと、`bin/run-trial.sh` が起動するトライアルの子セッションの両方で動く。
スクリプトはモデルのコンテキストに読み込まれない（モデルに届くのは、フックが止めたときの stderr だけ）。

| ファイル | 登録（matcher） | 役割 |
|---|---|---|
| `limit-guard.sh` | `*` | 5 時間枠の使用率が閾値を超えていたら、リセットまで待ってから続ける（ヘッドレスのときだけ） |
| `check_usage.sh` | — | `limit-guard.sh` が呼ぶ。使用率とリセット時刻を取得する |
| `check_file_size.py` | `Read` | shunt-lite。大きいファイルの全文読み込みを止める |
| `check_bash_read.py` | `Bash` | shunt-lite。`cat` / `head` / `tail` などで大きな出力を出すコマンドを止める |
| `shunt_common.py` | — | shunt-lite の 2 本が使う共通処理（モード・上限・判定・メッセージ） |

終了コードの約束（Claude Code のフック仕様）: `0` は通す、`2` は止める（stderr がモデルに渡る）。判断できないときはどれも通す側に倒す。

## ユーザー単位のコピーとの関係

同じスクリプトを `~/.claude/hooks/` にも置き、`~/.claude/settings.json` に登録している（他のプロジェクト用）。
ユーザー単位のコピーは、`$CLAUDE_PROJECT_DIR/.claude/hooks/` に同じ名前のファイルがあり、それが自分自身でなければ、何もせずに終了 `0` で抜ける。
これで、このリポジトリではプロジェクト側だけが動き、二重には止めない・待たない。

- Python: `shunt_common.defer_to_project_copy()`（`load_input()` の先頭で呼ぶ。`sys.argv[0]` の実体パスで比べる）
- Bash: `limit-guard.sh` の冒頭（`pwd -P` で比べる）

**スクリプトを変えたら `~/.claude/hooks/` にも同じ内容をコピーする。** 中身が揃っていることは `cmp` で確かめる。

## shunt-lite（`check_file_size.py`・`check_bash_read.py`・`shunt_common.py`）

大きいファイルを丸ごとコンテキストに入れないためのフック。Python 3.6 以上、標準ライブラリだけで動く（`/usr/bin/python3` で起動）。

### モード

`<プロジェクト>/.claude/` に置くファイルで切り替える（どちらも `.gitignore` 済み）。

| ファイル | モード | 動き |
|---|---|---|
| `shunt-off` | 停止 | すべて通す（最優先） |
| `shunt-on` | 節約モード | 通常のコードも厳しい上限で判定する |
| どちらも無い | 通常モード | ログ・生成ファイルは厳しい上限、それ以外は緩い上限で判定する |

### 上限（`.claude/settings.json` の `env`）

| 変数 | 既定 | 対象 |
|---|---|---|
| `SHUNT_MIN_LINES` / `SHUNT_MAX_BYTES` | 350 行 / 50 KB | 厳しい上限（ログ・生成ファイル、節約モードのコード） |
| `SHUNT_AUTO_LINES` / `SHUNT_AUTO_BYTES` | 2000 行 / 200 KB | 緩い上限（通常モードのコード） |
| `SHUNT_LOG_PATTERNS` | `*.log,*.log.*,*.out,*.min.js,*.min.css,*.map,*.lock,package-lock.json,composer.lock,yarn.lock,pnpm-lock.yaml` | ログ・生成ファイルとみなすファイル名（カンマ区切り） |

行数か容量のどちらかが上限を超えたら止める。容量が上限を超えていれば行数は数えない。

### 判定しないもの

- 画像・PDF・ノートブック（`.png` `.jpg` `.jpeg` `.gif` `.webp` `.bmp` `.ico` `.tif` `.tiff` `.pdf` `.ipynb`）と、先頭 8 KB に NUL を含むバイナリ
- `bulk-reader` サブエージェント（止められたファイルを読む役なので、すべて通す）
- その他のサブエージェントが読む通常のコード（ログ・生成ファイルだけ判定する。メッセージは bulk-reader を勧めない）

### `check_file_size.py`（Read）

- `offset` / `limit` 付きの読み込みは常に通す（編集に必要な範囲読みを妨げない）。
- 全文読み込みが上限を超えたら止め、目的別の読み方を返す: ログなら grep で絞ってから範囲読み、内容把握なら bulk-reader、編集・調査なら Grep と範囲読み。

### `check_bash_read.py`（Bash）

Read のフックを `cat` などで迂回させないためのもの。コマンドを `shlex` で文・パイプラインの段に分けて判定する。

止めるもの:
- `cat` / `less` / `more` / `bat` / `nl` で上限を超えるファイルを出す
- `head` / `tail` で上限を超える量を出す（`tail -n 5000 app.log`、`tail -n +1 big.kt`、`cat app.log | tail -n 3000` など）

通すもの:
- パイプラインに読み出し系（上の 2 種と `tee`）以外のコマンド（`grep` `awk` `sed` `wc` `sort` `jq` など）が入っている
- 最終出力がファイルへのリダイレクト（`> file`。`/dev/stdout` などは除く）。`2>` や `1>&2` はリダイレクトとみなさない
- 引用符の対応が取れないなど解析できない行

出力量の見積もり: ファイル全体を出すときは実際の行数と容量。`head` / `tail` の末尾 N 行は、先頭 64 KB から求めた平均の行の長さ × N。
後段の `head` / `tail` に行数の指定があれば、それで頭打ちにする。古い書き方（`head -500`）・`--lines=` / `--bytes=` も解釈する。

## limit-guard（`limit-guard.sh`・`check_usage.sh`）

ヘッドレス実行が 5 時間枠を使い切ってエラーで止まらないよう、ツール呼び出しの前に使用率を見て、閾値を超えていればリセットまで待つ。

- **対話では待たない**: `CLAUDE_CODE_ENTRYPOINT` が `CC_GUARD_SKIP_ENTRYPOINTS`（既定 `claude-desktop cli`）のどれかなら即座に通す。
  人が見ている場面では待つかどうかを本人が決めればよく、フックは完走するまでトランスクリプトに何も残さないため、無言で数時間止まる害のほうが大きい。
  ヘッドレスは `sdk-cli`。未設定・未知の値は待つ側に倒す（保護が黙って消えるより、余計に待つほうが気づける）。
- **短い間隔で取り直しながら待つ**: 1 回の `sleep` でリセットまで眠らない。リセット直後の API が新しい `resets_at` と更新前の使用率を混ぜて返すことがあり、
  1 回の `sleep` だとその誤った値を掴んで次の枠まで 5 時間眠り直すため。眠るのは一度に `CC_GUARD_INTERVAL` 秒までで、そのたびにキャッシュを捨てて取り直す。
- **待ちの上限**: `CC_GUARD_MAX_WAIT` は、`settings.json` のフックの `timeout`（19800 秒）より短くする。Claude Code に強制終了される前に自分で抜けるため。
- 待ち始め・再開時のメッセージは stderr に出す（終了コードは常に `0`）。

| 変数 | 既定 | 意味 |
|---|---|---|
| `CC_GUARD_THRESHOLD` | `90` | この使用率（%）を超えたら待つ |
| `CC_GUARD_BUFFER` | `120` | リセット時刻から余分に待つ秒数 |
| `CC_GUARD_INTERVAL` | `120` | 使用率を取り直す間隔（秒） |
| `CC_GUARD_MAX_WAIT` | `19500` | 待つ時間の上限（秒） |
| `CC_GUARD_SKIP_ENTRYPOINTS` | `claude-desktop cli` | 待たないエントリポイント（空白区切り） |
| `CC_GUARD_CACHE_TTL` | `60` | `check_usage.sh` のキャッシュの有効秒数 |
| `CC_GUARD_FAKE` | — | テスト用。`"<使用率> <リセット時刻の epoch 秒>"` を渡すと API を呼ばずにその値を使う |

### `check_usage.sh`

- 出力は 1 行 `"<使用率%> <リセット時刻の epoch 秒>"`（例 `42 1770412938`）。取れなければ前回のキャッシュ、それも無ければ `0 0`（= 待たない）。
- API のレート制限が厳しいため、結果を `~/.claude/cc-guard-usage.txt` に `CC_GUARD_CACHE_TTL` 秒キャッシュする（ユーザー単位のコピーと共有）。
- OAuth トークンは `${CLAUDE_CONFIG_DIR:-~/.claude}/.credentials.json`、無ければ macOS のキーチェーン（`Claude Code-credentials`）から読み、
  `https://api.anthropic.com/api/oauth/usage` の `five_hour.utilization` / `five_hour.resets_at` を使う。使用率が 0〜1 の小数で返ったら 100 倍する。

## 手で確かめる

```sh
R=$(git rev-parse --show-toplevel)
seq 1 5000 > /tmp/big.log
# 止まる（終了 2）
echo "{\"tool_input\":{\"file_path\":\"/tmp/big.log\"},\"cwd\":\"$R\"}" | CLAUDE_PROJECT_DIR=$R /usr/bin/python3 $R/.claude/hooks/check_file_size.py; echo $?
# ユーザー単位のコピーは譲る（終了 0）
echo "{\"tool_input\":{\"file_path\":\"/tmp/big.log\"},\"cwd\":\"$R\"}" | CLAUDE_PROJECT_DIR=$R /usr/bin/python3 ~/.claude/hooks/check_file_size.py; echo $?
# 待ちに入って、上限 0 秒ですぐ抜ける
CLAUDE_CODE_ENTRYPOINT=sdk-cli CC_GUARD_FAKE="99 9999999999" CC_GUARD_MAX_WAIT=0 CLAUDE_PROJECT_DIR=$R bash $R/.claude/hooks/limit-guard.sh
```
