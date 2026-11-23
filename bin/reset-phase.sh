#!/usr/bin/env bash
#
# my-app/ を「Phase N を実行する直前」の状態へ戻す。
#   bin/reset-phase.sh 1        テンプレート状態（Rails 未生成・DB 無し）へ
#   bin/reset-phase.sh <N>      Phase N-1 の完了時点（bin/run-trial.sh が保存したスナップショット）へ
#   --yes                       確認を省く
#
# 開発用 DB と本番構成のボリュームは常に破棄する（N >= 2 ではスナップショットのマイグレーションと seeds で作り直す）。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR="${ROOT}/my-app"
PHASE_MAX=4
SNAPSHOT_DIR="${CC_TRIAL_SNAPSHOT_DIR:-${HOME}/claude-trial-snapshots/simple-shelf-scan}"

PHASE=""
ASSUME_YES=""
for arg in "$@"; do
  case "${arg}" in
    --yes) ASSUME_YES=1 ;;
    *) PHASE="${arg}" ;;
  esac
done
case "${PHASE}" in ''|*[!0-9]*) echo "使い方: bin/reset-phase.sh <1〜${PHASE_MAX}> [--yes]" >&2; exit 1 ;; esac
if [ "${PHASE}" -lt 1 ] || [ "${PHASE}" -gt "${PHASE_MAX}" ]; then
  echo "フェーズ番号は 1〜${PHASE_MAX} です（${PHASE}）。" >&2; exit 1
fi

RESTORE=""
if [ "${PHASE}" -gt 1 ]; then
  RESTORE="${SNAPSHOT_DIR}/phase$((PHASE - 1))"
  if [ ! -f "${RESTORE}/Gemfile" ]; then
    echo "Phase $((PHASE - 1)) のスナップショットがありません（${RESTORE}）。bin/reset-phase.sh 1 から実行し直してください。" >&2
    exit 1
  fi
fi

if ! docker info >/dev/null 2>&1; then
  echo "Docker daemon に接続できません。Docker Desktop を起動してから再実行してください。" >&2
  exit 1
fi

# テンプレートへの未コミットの修正は、掃除で消えるので先に見せる。
changed="$(git -C "${ROOT}" status --porcelain --untracked-files=no -- my-app)"
# Rails が生成しない置き場の未追跡ファイルは、テンプレートの新規ファイルとみなす。
untracked="$(git -C "${ROOT}" status --porcelain --untracked-files=all -- \
  my-app/docs my-app/phases my-app/.claude my-app/docker 'my-app/bin/*.sh' 'my-app/compose*.yaml' \
  | grep '^??' | grep -v -e '/settings\.local\.json$' || true)"
changed="$(printf '%s\n%s' "${changed}" "${untracked}" | sed '/^$/d')"
if [ -n "${changed}" ]; then
  echo "次のテンプレートの変更は未コミットで、リセットすると消えます:"
  printf '%s\n' "${changed}" | sed 's/^/   /'
  if [ -n "${ASSUME_YES}" ]; then
    echo "--yes では未コミットの変更を破棄しません。コミットしてから再実行してください。" >&2
    exit 1
  fi
fi

echo "実行すること:"
echo "   - 開発サーバーの停止、開発用 DB・本番構成のコンテナとボリュームの破棄（元に戻せません）"
echo "   - my-app/ の未追跡・除外ファイルの削除と、追跡ファイルの復元"
[ -n "${RESTORE}" ] && echo "   - Phase $((PHASE - 1)) の完了時点のファイルの復元と DB の再構築"
echo "   - Phase ${PHASE} 以降のスナップショットの削除"
if [ -z "${ASSUME_YES}" ]; then
  if [ ! -t 0 ]; then
    echo "確認が必要なため端末から実行してください（または --yes）。" >&2
    exit 1
  fi
  printf "続けますか？ [y/N]: "
  read -r answer
  case "${answer}" in [yY]|[yY][eE][sS]) ;; *) echo "取りやめました。"; exit 1 ;; esac
fi

pkill -f "rails server|puma" 2>/dev/null || true

if [ -f "${APP_DIR}/compose.production.yaml" ]; then
  # ${VAR:?} は down でも補間が必須。値は破棄に使わないのでダミーで満たす
  SECRET_KEY_BASE=x DB_PASSWORD=x DB_ROOT_PASSWORD=x \
    docker compose -f "${APP_DIR}/compose.production.yaml" down -v --remove-orphans 2>/dev/null || true
fi
docker compose -f "${APP_DIR}/compose.yaml" down -v 2>/dev/null || true

git -C "${ROOT}" clean -fdxq -e /my-app/.claude/settings.local.json -e /my-app/CLAUDE.local.md -e /my-app/.env.local -- my-app
git -C "${ROOT}" checkout -- my-app

for dir in "${SNAPSHOT_DIR}"/phase*; do
  [ -d "${dir}" ] || continue
  n="${dir##*/phase}"
  if [ "${n}" -ge "${PHASE}" ]; then
    rm -rf "${dir}"
  fi
done

if [ -z "${RESTORE}" ]; then
  echo "✅ my-app/ はテンプレート状態に戻りました。続きは bin/run-trial.sh 1 <終了フェーズ>。"
  exit 0
fi

rsync -a "${RESTORE}/" "${APP_DIR}/"
# スナップショット内のテンプレートは取得時点の版なので、コミット済みの最新に戻す
git -C "${ROOT}" checkout -- my-app
docker compose -f "${APP_DIR}/compose.yaml" up -d --wait db
cd "${APP_DIR}"
if command -v mise >/dev/null 2>&1; then
  mise exec -- bin/rails db:prepare
else
  bin/rails db:prepare
fi
echo "✅ my-app/ は Phase $((PHASE - 1)) の完了時点に戻りました。続きは bin/run-trial.sh ${PHASE} <終了フェーズ>。"
