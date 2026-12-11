#!/usr/bin/env bash
#
# 完成した my-app/ を独立したリポジトリとしてコピーし、git を初期化する。
#   bin/init-project.sh <コピー先>     例: bin/init-project.sh ~/works/PrivateProjects/simple-shelf-scan-app
#
# phases/ と、CLAUDE.md の scaffold-only マーカー内は持ち込まない。
# compose の name: はコピー先のディレクトリ名に変える（トライアルの DB ボリュームと分けるため）。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR="${ROOT}/my-app"

if [ "$#" -ne 1 ]; then
  echo "使い方: bin/init-project.sh <コピー先>" >&2; exit 1
fi
DEST="$1"
if [ ! -f "${APP_DIR}/Gemfile" ]; then
  echo "my-app/ にアプリがまだ生成されていません。" >&2; exit 1
fi
if [ -e "${DEST}" ] && [ -n "$(ls -A "${DEST}" 2>/dev/null)" ]; then
  echo "コピー先が空ではありません: ${DEST}" >&2; exit 1
fi
# compose の name: がトライアルと同じだと DB ボリュームを共有してしまう
TRIAL_NAME="$(awk '/^name:/ { print $2; exit }' "${APP_DIR}/compose.yaml")"
case "$(basename "${DEST}")" in
  "${TRIAL_NAME}"|"${TRIAL_NAME}-production")
    echo "コピー先のディレクトリ名がトライアルの compose 名（${TRIAL_NAME}）と同じです。別の名前にしてください。" >&2; exit 1 ;;
esac

mkdir -p "${DEST}"
DEST="$(cd "${DEST}" && pwd)"
NAME="$(basename "${DEST}")"

rsync -a \
  --exclude '/phases/' \
  --exclude '/.claude/commands/phase.md' \
  --exclude '/.claude/settings.local.json' \
  --exclude '/CLAUDE.local.md' \
  --exclude '/log/*' --exclude '/tmp/*' --exclude '/storage/*' \
  --exclude '/.env' --exclude '/.env.local' --exclude '/.env.production' --exclude '/certs/*.pem' \
  "${APP_DIR}/" "${DEST}/"

# scaffold-only マーカー内を削除
awk '/<!-- scaffold-only:start -->/ { skip = 1; next } /<!-- scaffold-only:end -->/ { skip = 0; next } !skip' \
  "${DEST}/CLAUDE.md" > "${DEST}/CLAUDE.md.tmp" && mv "${DEST}/CLAUDE.md.tmp" "${DEST}/CLAUDE.md"

sed -i '' "s/^name: simple-shelf-scan-production$/name: ${NAME}-production/; s/^name: simple-shelf-scan$/name: ${NAME}/" \
  "${DEST}/compose.yaml" "${DEST}/compose.production.yaml"

touch "${DEST}/log/.keep" "${DEST}/tmp/.keep" "${DEST}/storage/.keep" 2>/dev/null || true
git -C "${DEST}" init -q -b main

echo "✅ ${DEST} にコピーしました。"
echo "   次: cd ${DEST} && cp .env.example .env && bin/setup-certs.sh && docker compose up -d --wait db && bin/setup"
if grep -rn "phases/\|/phase \|scaffold\|Phase [0-9]" "${DEST}/CLAUDE.md" "${DEST}/docs" "${DEST}/.claude" "${DEST}/bin/doctor.sh" "${DEST}/bin/ci-brief.sh" 2>/dev/null; then
  echo "⚠ 上の行にキット由来の記述が残っています。" >&2
fi
