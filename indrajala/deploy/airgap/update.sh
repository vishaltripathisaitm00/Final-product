#!/usr/bin/env sh
set -eu

ARCHIVE_PATH="${1:-}"
TARGET_DIR="${TARGET_DIR:-/opt/indrajala-airgap}"

if [ -z "$ARCHIVE_PATH" ]; then
  echo "Usage: $0 <indrajala-update-archive.tar.gz>"
  exit 1
fi

mkdir -p "$TARGET_DIR"
tar xzf "$ARCHIVE_PATH" -C "$TARGET_DIR"
echo "Air-gap update extracted to $TARGET_DIR"
