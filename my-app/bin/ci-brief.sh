#!/usr/bin/env bash
#
# bin/ci を実行し、各ステップの成否の行と、失敗したステップの出力だけを出す。
# 全出力は log/ci.log に残す。終了コードは bin/ci のもの。
set -uo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "${APP_DIR}" || exit 1

log="log/ci.log"
mkdir -p log
bin/ci "$@" > "${log}" 2>&1
status=$?

# 色コードを外し、「✅ … passed in」「❌ … failed in」の行で区切る。
# 成否の行が 1 つも無ければ（bin/ci が途中で落ちた・出力形式が違う）全文を出す。
sed $'s/\x1b\\[[0-9;]*m//g' "${log}" | awk -v status="${status}" '
  /^(✅|❌) .* (passed|failed) in / {
    if ($0 ~ /^❌/) {
      while (n > 0 && buf[n] ~ /^[[:space:]]*$/) n--
      for (i = 1; i <= n; i++) if (started || buf[i] !~ /^[[:space:]]*$/) { print buf[i]; started = 1 }
    }
    print
    n = 0; started = 0; marked = 1
    next
  }
  { buf[++n] = $0; all[++total] = $0 }
  END {
    if (!marked) { for (i = 1; i <= total; i++) print all[i]; exit }
    if (status != 0 && n > 0) for (i = 1; i <= n; i++) print buf[i]
  }
'
echo "（全出力: ${log}）"
exit "${status}"
