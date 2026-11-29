#!/usr/bin/env bash
# 説明は同じディレクトリの README.md
set -uo pipefail

HOOK_DIR="$(cd "$(dirname "$0")" && pwd -P)"
if [[ -n "${CLAUDE_PROJECT_DIR:-}" && -f "$CLAUDE_PROJECT_DIR/.claude/hooks/limit-guard.sh" ]]; then
  [[ "$(cd "$CLAUDE_PROJECT_DIR/.claude/hooks" && pwd -P)" == "$HOOK_DIR" ]] || exit 0
fi

SKIP_ENTRYPOINTS="${CC_GUARD_SKIP_ENTRYPOINTS:-claude-desktop cli}"
for ep in $SKIP_ENTRYPOINTS; do
  [[ "${CLAUDE_CODE_ENTRYPOINT:-}" == "$ep" ]] && exit 0
done

THRESHOLD="${CC_GUARD_THRESHOLD:-90}"
BUFFER="${CC_GUARD_BUFFER:-120}"
INTERVAL="${CC_GUARD_INTERVAL:-120}"
MAX_WAIT="${CC_GUARD_MAX_WAIT:-19500}"
CACHE="$HOME/.claude/cc-guard-usage.txt"

read_usage() {
  if [[ -n "${CC_GUARD_FAKE:-}" ]]; then
    echo "$CC_GUARD_FAKE"
  else
    bash "$HOOK_DIR/check_usage.sh" 2>/dev/null || echo '0 0'
  fi
}

read -r pct reset_epoch <<< "$(read_usage)"
pct=${pct:-0}; reset_epoch=${reset_epoch:-0}

(( pct > THRESHOLD )) || exit 0

start=$(date +%s)
reset_hm=$(date -r "$reset_epoch" '+%H:%M' 2>/dev/null || date -d "@$reset_epoch" '+%H:%M')
echo "⏸ 5時間制限 ${pct}% 到達。${reset_hm} のリセットまで待機します(${INTERVAL}秒ごとに再確認)" >&2

while :; do
  now=$(date +%s)
  if (( now - start >= MAX_WAIT )); then
    echo "▶ 最大待機時間に到達したため作業を再開します(使用率 ${pct}%)" >&2
    break
  fi

  target=$(( reset_epoch + BUFFER ))
  nap=$INTERVAL
  if (( now < target )); then
    remain=$(( target - now ))
    (( remain < nap )) && nap=$remain
  fi
  (( nap < 1 )) && nap=1
  sleep "$nap"

  rm -f "$CACHE"
  read -r pct reset_epoch <<< "$(read_usage)"
  pct=${pct:-0}; reset_epoch=${reset_epoch:-0}

  if (( pct <= THRESHOLD )); then
    echo "▶ 使用率 ${pct}% に低下。作業を再開します" >&2
    break
  fi
done

exit 0
