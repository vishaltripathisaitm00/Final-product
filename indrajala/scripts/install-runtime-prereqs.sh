#!/usr/bin/env bash
set -euo pipefail

MODE="${MODE:-auto}"
BUNDLE_DIR="${BUNDLE_DIR:-deploy/airgap/prerequisites}"
DRY_RUN="${DRY_RUN:-false}"
NO_SUDO="${NO_SUDO:-false}"
BIN="${INDRAJALA_BIN:-}"

ARGS=(prerequisites install --mode "$MODE" --bundle-dir "$BUNDLE_DIR")
if [ "$DRY_RUN" = "true" ]; then
  ARGS+=(--dry-run)
fi
if [ "$NO_SUDO" = "true" ]; then
  ARGS+=(--no-sudo)
fi
if [ "$#" -gt 0 ]; then
  ARGS+=("$@")
fi

if [ -n "$BIN" ] && command -v "$BIN" >/dev/null 2>&1; then
  exec "$BIN" "${ARGS[@]}"
fi

if [ -f Cargo.toml ] && command -v cargo >/dev/null 2>&1; then
  exec cargo run -p indrajala-cli -- "${ARGS[@]}"
fi

if [ -x target/release/indrajala ]; then
  exec target/release/indrajala "${ARGS[@]}"
fi

if [ -x target/debug/indrajala ]; then
  exec target/debug/indrajala "${ARGS[@]}"
fi

if command -v indrajala >/dev/null 2>&1; then
  exec indrajala "${ARGS[@]}"
fi

echo "indrajala binary not found and cargo is unavailable" >&2
exit 1
