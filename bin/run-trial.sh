#!/usr/bin/env bash
#
# フェーズトライアルを、フェーズごとに別の `claude -p` セッションで順に実行する。
#   bin/run-trial.sh <フェーズ>          そのフェーズだけ
#   bin/run-trial.sh <開始> <終了>       開始〜終了を順に
#
# 環境変数: CC_TRIAL_MODEL（既定 sonnet）、CC_TRIAL_LOG_DIR（既定 ~/claude-trial-logs/simple-shelf-scan）、
#           CC_TRIAL_SNAPSHOT_DIR（既定 ~/claude-trial-snapshots/simple-shelf-scan）
# Phase 1 から始めるときは、先に bin/reset-phase.sh 1 を実行しておく（このスクリプトはデータを消さない）。
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "${ROOT}" || exit 1

PHASE_MAX=4
PROMPT_FILE="${ROOT}/prompts/trial-phase.md"
MODEL="${CC_TRIAL_MODEL:-sonnet}"
LOG_DIR="${CC_TRIAL_LOG_DIR:-${HOME}/claude-trial-logs/simple-shelf-scan}"
SNAPSHOT_DIR="${CC_TRIAL_SNAPSHOT_DIR:-${HOME}/claude-trial-snapshots/simple-shelf-scan}"

if [ "$#" -lt 1 ] || [ "$#" -gt 2 ]; then
  sed -n '3,9p' "$0" | sed 's/^# \{0,1\}//'
  exit 1
fi
FROM="$1"
TO="${2:-$1}"
for n in "${FROM}" "${TO}"; do
  case "${n}" in ''|*[!0-9]*) echo "フェーズ番号は数字で指定してください（${n}）。" >&2; exit 1 ;; esac
  if [ "${n}" -lt 1 ] || [ "${n}" -gt "${PHASE_MAX}" ]; then
    echo "フェーズ番号は 1〜${PHASE_MAX} です（${n}）。" >&2; exit 1
  fi
done
if [ "${FROM}" -gt "${TO}" ]; then
  echo "開始フェーズが終了フェーズより後です（${FROM}〜${TO}）。" >&2; exit 1
fi

# デスクトップアプリ等から起動されたとき、親セッションの設定が子の `claude -p` に引き継がれないようにする。
for v in $(compgen -e); do
  case "${v}" in CLAUDECODE|CLAUDE_*) unset "${v}" ;; esac
done

# 子の Bash ツールはコマンドごとにログインプロファイルを読み直し、rbenv 等が PATH を上書きする。
# CLAUDE_ENV_FILE はプロファイルの後に読まれるので、そこで my-app/.tool-versions の版を PATH の先頭に置く。
if command -v mise >/dev/null 2>&1; then
  MISE_PATHS="$(mise bin-paths -C "${ROOT}/my-app" 2>/dev/null | paste -sd: - || true)"
  if [ -n "${MISE_PATHS}" ]; then
    CLAUDE_ENV_FILE="$(mktemp "${TMPDIR:-/tmp}/run-trial-env.XXXXXX")"
    printf 'export PATH="%s:$PATH"\n' "${MISE_PATHS}" > "${CLAUDE_ENV_FILE}"
    export CLAUDE_ENV_FILE
    trap 'rm -f "${CLAUDE_ENV_FILE}"' EXIT
  fi
fi

mkdir -p "${LOG_DIR}" "${SNAPSHOT_DIR}"
echo "モデル: ${MODEL} / 対象: Phase ${FROM}〜${TO} / ログ: ${LOG_DIR}"

# 子セッションのトランスクリプトの置き場（Claude Code はプロジェクトのパスの / と . を - にした名前で保存する）
TRANSCRIPT_DIR="${HOME}/.claude/projects/$(echo "${ROOT}" | sed 's/[\/.]/-/g')"

# エラーで返ったツール呼び出し（権限拒否を含む）をトランスクリプトから抜き出す。報告には書かせず、これを一次情報にする。
report_tool_errors() {
  local transcript="$1"
  if ! command -v jq >/dev/null 2>&1 || [ ! -f "${transcript}" ]; then
    echo "[tool-errors] 抽出できません（jq かトランスクリプトがありません）"
    return
  fi
  jq -rs '
    ([.[] | select(.type == "assistant") | .message.content[]? | select(.type == "tool_use")
      | {key: .id, value: "\(.name): \(.input.command // .input.file_path // (.input | tostring))"}] | from_entries) as $calls
    | [.[] | select(.type == "user") | .message.content[]? | select(type == "object" and .type == "tool_result" and .is_error == true)
      | {call: ($calls[.tool_use_id] // "?"),
         error: (.content | if type == "array" then (map(.text? // "") | join(" ")) else . end)}]
    | "[tool-errors] \(length) 件",
      (.[] | "- \(.call | split("\n")[0] | .[0:160])\n    → \(.error | gsub("\n"; " ") | .[0:200])")
  ' "${transcript}"
}

phase="${FROM}"
while [ "${phase}" -le "${TO}" ]; do
  log="${LOG_DIR}/phase${phase}-$(date '+%Y%m%d-%H%M%S').log"
  echo "===== Phase ${phase} 開始 $(date '+%H:%M:%S') ====="
  session_id="$(uuidgen | tr '[:upper:]' '[:lower:]')"
  echo "[trial-session] phase=${phase} model=${MODEL} transcript=${TRANSCRIPT_DIR}/${session_id}.jsonl" | tee "${log}"

  claude -p --model "${MODEL}" --session-id "${session_id}" --plugin-dir "${ROOT}/mods/trial-guard" "$(cat "${PROMPT_FILE}")

---

**この実行での対象は Phase ${phase} のみ。**" 2>&1 | tee -a "${log}"

  report_tool_errors "${TRANSCRIPT_DIR}/${session_id}.jsonl" | tee -a "${log}"

  # 終了コードでは判定できない（前提条件で止まっても 0 で終わる）ため、マーカーで判定する。
  if grep -q "^\[phase-result\] phase=${phase} status=ok" "${log}"; then
    rm -rf "${SNAPSHOT_DIR:?}/phase${phase}"
    rsync -a --exclude '/log/*' --exclude '/tmp/*' --exclude '/.env.local' "${ROOT}/my-app/" "${SNAPSHOT_DIR}/phase${phase}/"
    echo "===== Phase ${phase} 完了 $(date '+%H:%M:%S')（スナップショット: ${SNAPSHOT_DIR}/phase${phase}） ====="
    phase=$((phase + 1))
    continue
  fi

  echo >&2
  if grep -q "^\[phase-result\] phase=${phase} status=aborted" "${log}"; then
    echo "Phase ${phase} が中断しました: $(grep "^\[phase-result\]" "${log}" | tail -1)" >&2
  elif [ "$(wc -l < "${log}")" -le 6 ]; then
    echo "Phase ${phase}: セッションがほとんど何も出力しませんでした（認証切れ・モデル名の誤りなど実行環境側の可能性）。" >&2
  else
    echo "Phase ${phase}: 結果マーカーが見つかりません。" >&2
  fi
  echo "ログ: ${log}" >&2
  exit 1
done

echo "Phase ${FROM}〜${TO} をすべて完了しました。"
