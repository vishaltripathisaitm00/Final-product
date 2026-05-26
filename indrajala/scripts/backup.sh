#!/usr/bin/env sh
set -eu

STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/indrajala}"
CONFIG_DIR="${CONFIG_DIR:-/etc/indrajala}"
DATA_DIR="${DATA_DIR:-/var/lib/indrajala}"
LOG_DIR="${LOG_DIR:-/var/log/indrajala}"
ARCHIVE="$BACKUP_DIR/indrajala-$STAMP.tar.gz"

mkdir -p "$BACKUP_DIR"

if command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet indrajala.service; then
  echo "Stopping service for consistent backup..."
  systemctl stop indrajala.service
  RESTART_AFTER=1
else
  RESTART_AFTER=0
fi

tar -czf "$ARCHIVE" "$CONFIG_DIR" "$DATA_DIR" "$LOG_DIR"

if [ "$RESTART_AFTER" -eq 1 ]; then
  systemctl start indrajala.service
fi

echo "Backup written to $ARCHIVE"
