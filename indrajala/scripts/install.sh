#!/usr/bin/env sh
set -eu

PREFIX="${PREFIX:-/usr/local/bin}"
CONFIG_DIR="${CONFIG_DIR:-/etc/indrajala}"
DATA_DIR="${DATA_DIR:-/var/lib/indrajala}"
LOG_DIR="${LOG_DIR:-/var/log/indrajala}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/indrajala}"
SERVICE_FILE="${SERVICE_FILE:-/etc/systemd/system/indrajala.service}"
BIN_SOURCE="${BIN_SOURCE:-target/release/indrajala}"

echo "Installing INDRAJALA..."

if [ ! -f "$BIN_SOURCE" ]; then
  echo "Release binary not found at $BIN_SOURCE. Building..."
  cargo build --release -p indrajala-cli
fi

if ! id indrajala >/dev/null 2>&1; then
  useradd --system --home "$DATA_DIR" --shell /usr/sbin/nologin indrajala
fi

mkdir -p "$PREFIX" "$CONFIG_DIR" "$DATA_DIR" "$LOG_DIR" "$BACKUP_DIR"
install -m 0755 "$BIN_SOURCE" "$PREFIX/indrajala"

if [ ! -f "$CONFIG_DIR/config.yaml" ]; then
  install -m 0640 config.example.yaml "$CONFIG_DIR/config.yaml"
fi

install -m 0644 deploy/systemd/indrajala.service "$SERVICE_FILE"
chown -R indrajala:indrajala "$DATA_DIR" "$LOG_DIR" "$BACKUP_DIR"
chmod 0750 "$CONFIG_DIR"

if command -v systemctl >/dev/null 2>&1; then
  systemctl daemon-reload
  systemctl enable indrajala.service
fi

echo "INDRAJALA installed."
echo "Binary: $PREFIX/indrajala"
echo "Config: $CONFIG_DIR/config.yaml"
echo "Service: $SERVICE_FILE"
