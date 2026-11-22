#!/usr/bin/env bash
#
# Puma が使う証明書を mkcert で発行する。
#   certs/server.pem / certs/server-key.pem を localhost・127.0.0.1・LAN の IP・<ホスト名>.local 向けに作る。
# LAN の IP が変わったら再実行する。
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
CERT_DIR="${APP_DIR}/certs"

if ! command -v mkcert >/dev/null 2>&1; then
  echo "mkcert がありません。brew install mkcert && mkcert -install を実行してください。" >&2
  exit 1
fi

lan_ip() {
  # macOS: 既定ルートのインターフェースの IP。Linux: hostname -I の先頭
  if command -v route >/dev/null 2>&1 && command -v ipconfig >/dev/null 2>&1; then
    local iface
    iface="$(route -n get default 2>/dev/null | awk '/interface:/ { print $2 }' || true)"
    [ -n "${iface}" ] && ipconfig getifaddr "${iface}" 2>/dev/null && return 0
  fi
  if command -v hostname >/dev/null 2>&1; then
    hostname -I 2>/dev/null | awk '{ print $1 }' && return 0
  fi
  return 1
}

ip="$(lan_ip || true)"
host_local="$(hostname -s 2>/dev/null || hostname).local"

names=(localhost 127.0.0.1 ::1 "${host_local}")
if [ -n "${ip}" ]; then
  names+=("${ip}")
else
  echo "[warn] LAN の IP を判別できませんでした。スマホからは ${host_local} で接続してください。" >&2
fi

mkdir -p "${CERT_DIR}"
mkcert -cert-file "${CERT_DIR}/server.pem" -key-file "${CERT_DIR}/server-key.pem" "${names[@]}"

echo
echo "発行しました: certs/server.pem（対象: ${names[*]}）"
echo "スマホには $(mkcert -CAROOT)/rootCA.pem を入れて信頼する（docs/setup.md「証明書」）。"
