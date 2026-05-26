#!/usr/bin/env sh
set -eu

PREFIX="${PREFIX:-/usr/local/bin}"
SERVICE_FILE="${SERVICE_FILE:-/etc/systemd/system/indrajala.service}"

if command -v systemctl >/dev/null 2>&1; then
  systemctl disable --now indrajala.service 2>/dev/null || true
  systemctl daemon-reload || true
fi

rm -f "$PREFIX/indrajala"
rm -f "$SERVICE_FILE"

echo "INDRAJALA binary and service definition removed."
echo "Configuration and data directories were preserved intentionally."
