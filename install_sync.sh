#!/usr/bin/env bash

# Exit immediately if a command exits with a non-zero status
set -e

SERVICE_NAME="github-autosync"
SYSTEMD_DIR="${HOME}/.config/systemd/user"
SERVICE_FILE="${SYSTEMD_DIR}/${SERVICE_NAME}.service"
SCRIPT_PATH="/home/vistripa/Documents/product-development/final-product/github_autosync.py"

echo "=========================================================="
echo "🛡️ Installing GitHub Auto-Sync Systemd User Service..."
echo "=========================================================="

# Ensure systemd user folder exists
mkdir -p "${SYSTEMD_DIR}"

# Create Systemd service configuration
cat <<EOF > "${SERVICE_FILE}"
[Unit]
Description=GitHub Workspace Auto-Sync Daemon
After=network.target

[Service]
Type=simple
ExecStart=${SCRIPT_PATH}
Restart=always
RestartSec=10
WorkingDirectory=/home/vistripa/Documents/product-development/final-product

[Install]
WantedBy=default.target
EOF

echo "✅ Created systemd service file: ${SERVICE_FILE}"

# Make sure daemon script is executable
chmod +x "${SCRIPT_PATH}"

# Reload systemd user configuration
echo "🔄 Reloading systemd user daemon..."
systemctl --user daemon-reload

# Enable service to start automatically on login
echo "🚀 Enabling service on system startup..."
systemctl --user enable "${SERVICE_NAME}.service"

# Start service immediately
echo "🔌 Starting service now..."
systemctl --user restart "${SERVICE_NAME}.service"

echo "=========================================================="
echo "🎉 Installation complete!"
echo "📈 Checking status..."
echo "=========================================================="

systemctl --user status "${SERVICE_NAME}.service"
