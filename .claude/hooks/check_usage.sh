#!/usr/bin/env bash
# 説明は同じディレクトリの README.md
set -euo pipefail

CACHE="$HOME/.claude/cc-guard-usage.txt"
TTL="${CC_GUARD_CACHE_TTL:-60}"
CREDS="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/.credentials.json"
now=$(date +%s)

if [[ -f "$CACHE" ]]; then
  mtime=$(stat -c %Y "$CACHE" 2>/dev/null || stat -f %m "$CACHE")
  (( now - mtime < TTL )) && { cat "$CACHE"; exit 0; }
fi

token=$(jq -r '.claudeAiOauth.accessToken // empty' "$CREDS" 2>/dev/null || true)
if [[ -z "$token" && "$(uname)" == "Darwin" ]]; then
  token=$(security find-generic-password -s "Claude Code-credentials" -w 2>/dev/null \
        | jq -r '.claudeAiOauth.accessToken // empty' || true)
fi
[[ -z "$token" ]] && { [[ -f "$CACHE" ]] && cat "$CACHE" || echo "0 0"; exit 0; }

resp=$(curl -sS --max-time 10 \
  -H "Authorization: Bearer $token" \
  -H "anthropic-beta: oauth-2025-04-20" \
  -H "User-Agent: claude-code/2.0.0" \
  -H "Content-Type: application/json" \
  "https://api.anthropic.com/api/oauth/usage" 2>/dev/null || true)

util=$(echo "$resp"  | jq -r '.five_hour.utilization // empty' || true)
resets=$(echo "$resp" | jq -r '.five_hour.resets_at   // empty' || true)
[[ -z "$util" || -z "$resets" ]] && { [[ -f "$CACHE" ]] && cat "$CACHE" || echo "0 0"; exit 0; }

pct=$(awk -v u="$util" 'BEGIN{ if (u<=1.0) u*=100; printf "%.0f", u }')
epoch=$(date -d "$resets" +%s 2>/dev/null \
  || python3 -c "from datetime import datetime;print(int(datetime.fromisoformat('$resets'.replace('Z','+00:00')).timestamp()))")

echo "$pct $epoch" | tee "$CACHE"
