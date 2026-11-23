#!/usr/bin/env bash
#
# 開発環境の前提条件を検査する（読み取りのみ）。[NG] が 1 つでもあれば終了コード 1。
set -uo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "${APP_DIR}" || exit 1

ng=0
ok()   { echo "[OK]   $*"; }
warn() { echo "[WARN] $*"; }
fail() { echo "[NG]   $*"; ng=1; }

want_ruby="$(awk '$1 == "ruby" { print $2 }' .tool-versions 2>/dev/null || true)"
if ! command -v ruby >/dev/null 2>&1; then
  fail "ruby がありません。mise install（.tool-versions: ruby ${want_ruby}）を実行してください。"
else
  have_ruby="$(ruby -e 'print RUBY_VERSION' 2>/dev/null || true)"
  if [ "${have_ruby}" = "${want_ruby}" ]; then
    ok "ruby ${have_ruby}"
  else
    fail "ruby ${have_ruby:-不明} が使われています（期待: ${want_ruby}）。mise が rbenv 等より先に解決されるか確認してください。"
  fi
fi

if ! command -v docker >/dev/null 2>&1; then
  fail "docker がありません。Docker Desktop を入れてください。"
elif ! docker info >/dev/null 2>&1; then
  fail "Docker daemon に接続できません。Docker Desktop を起動してください。"
else
  ok "docker（daemon 接続可）"
fi

if ! command -v mkcert >/dev/null 2>&1; then
  fail "mkcert がありません。brew install mkcert を実行してください。"
else
  caroot="$(mkcert -CAROOT 2>/dev/null || true)"
  if [ -n "${caroot}" ] && [ -f "${caroot}/rootCA.pem" ]; then
    ok "mkcert（ローカル CA: ${caroot}）"
  else
    fail "mkcert のローカル CA がありません。ご自身で mkcert -install を実行してください。"
  fi
fi

if command -v mysql_config >/dev/null 2>&1; then
  ok "mysql_config（mysql2 gem のビルド用）"
else
  fail "mysql_config がありません。brew install mysql-client を実行し、\$(brew --prefix mysql-client)/bin を PATH に足してください。"
fi

for port in 3000 3308; do
  if ! command -v lsof >/dev/null 2>&1; then
    warn "lsof が無いため ${port} 番ポートの空きを検査できません。"
    break
  fi
  holder="$(lsof -nP -iTCP:"${port}" -sTCP:LISTEN 2>/dev/null | awk 'NR == 2 { print $1 }' || true)"
  if [ -z "${holder}" ]; then
    ok "${port} 番ポートは空いています"
  elif [ "${port}" = 3308 ] && [ -n "$(docker compose ps --status running --quiet db 2>/dev/null || true)" ]; then
    ok "3308 番ポートはこのプロジェクトの開発用 DB が使っています"
  elif [ "${port}" = 3308 ]; then
    fail "3308 番ポートを別のプロセス（${holder}。他のプロジェクトの DB コンテナなど）が使っています。止めてください（docker ps で確認）。"
  else
    warn "${port} 番ポートを ${holder} が使っています。"
  fi
done

if [ -f certs/server.pem ]; then
  ok "証明書 certs/server.pem があります"
else
  warn "証明書がありません（bin/setup-certs.sh で作ります）。"
fi

# 値は表示しない（有無だけを見る）
keychain_service="shelf-scan-google-books"
if ! grep -Eq '^GOOGLE_BOOKS_API_KEY=.+' .env.local 2>/dev/null; then
  warn "GOOGLE_BOOKS_API_KEY が .env.local にありません（任意。無いと Google Books が 429 になりやすい。docs/setup.md「Google Books API キー」）。"
elif grep -q "find-generic-password" .env.local \
  && ! security find-generic-password -s "${keychain_service}" >/dev/null 2>&1; then
  warn "キーチェーンに ${keychain_service} がありません（docs/setup.md「Google Books API キー」）。"
else
  ok "GOOGLE_BOOKS_API_KEY が .env.local にあります"
fi

exit "${ng}"
