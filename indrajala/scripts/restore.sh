#!/usr/bin/env sh
set -eu

if [ "${1:-}" = "" ]; then
  echo "Usage: $0 <backup-archive.tar.gz>"
  exit 1
fi

ARCHIVE="$1"

if [ ! -f "$ARCHIVE" ]; then
  echo "Backup archive not found: $ARCHIVE"
  exit 1
fi

if command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet indrajala.service; then
  echo "Stopping service before restore..."
  systemctl stop indrajala.service
  RESTART_AFTER=1
else
  RESTART_AFTER=0
fi

tar -xzf "$ARCHIVE" -C /

if [ "$RESTART_AFTER" -eq 1 ]; then
  systemctl start indrajala.service
fi

echo "Restore complete from $ARCHIVE"
