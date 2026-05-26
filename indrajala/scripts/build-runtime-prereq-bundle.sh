#!/usr/bin/env bash
set -euo pipefail

BUNDLE_DIR="${BUNDLE_DIR:-deploy/airgap/prerequisites}"
PYTHON_BIN="${PYTHON_BIN:-python3}"
mkdir -p "$BUNDLE_DIR"/{system,python,vendor,models}

have_cmd() {
  command -v "$1" >/dev/null 2>&1
}

download_apt() {
  mkdir -p "$BUNDLE_DIR/system/apt"
  packages="$(apt-cache depends --recurse --no-recommends --no-suggests --no-conflicts --no-breaks --no-replaces --no-enhances tpm2-tools yubikey-manager tesseract-ocr monado openxr-utils 2>/dev/null | awk '/^[A-Za-z0-9_.+:-]+$/ {print}' | sort -u)"
  (
    cd "$BUNDLE_DIR/system/apt"
    apt-get download $packages || true
  )
}

download_dnf() {
  mkdir -p "$BUNDLE_DIR/system/rpm"
  dnf download --resolve --destdir "$BUNDLE_DIR/system/rpm" tpm2-tools yubikey-manager tesseract monado openxr-loader || true
}

download_pacman() {
  mkdir -p "$BUNDLE_DIR/system/pacman"
  pacman -Sw --noconfirm --cachedir "$BUNDLE_DIR/system/pacman" tpm2-tools yubikey-manager tesseract monado openxr || true
}

download_brew() {
  mkdir -p "$BUNDLE_DIR/system/brew"
  brew fetch --force --build-bottle tpm2-tools ykman tesseract ollama || true
  brew --cache tpm2-tools ykman tesseract ollama 2>/dev/null | while read -r item; do
    [ -f "$item" ] && cp "$item" "$BUNDLE_DIR/system/brew/"
  done
}

download_python() {
  mkdir -p "$BUNDLE_DIR/python"
  "$PYTHON_BIN" -m pip download --dest "$BUNDLE_DIR/python" \
    brainflow \
    openai-whisper \
    piper-tts \
    pupil-labs-realtime-api || true
}

copy_vendor_inputs() {
  if [ -n "${VENDOR_PREREQ_DIR:-}" ] && [ -d "$VENDOR_PREREQ_DIR" ]; then
    find "$VENDOR_PREREQ_DIR" -maxdepth 2 -type f -exec cp {} "$BUNDLE_DIR/vendor/" \;
  fi
  if [ -n "${MODEL_PREREQ_DIR:-}" ] && [ -d "$MODEL_PREREQ_DIR" ]; then
    find "$MODEL_PREREQ_DIR" -maxdepth 2 -type f -exec cp {} "$BUNDLE_DIR/models/" \;
  fi
}

case "$(uname -s)" in
  Linux)
    if have_cmd apt-get; then
      download_apt
    elif have_cmd dnf; then
      download_dnf
    elif have_cmd pacman; then
      download_pacman
    fi
    ;;
  Darwin)
    if have_cmd brew; then
      download_brew
    fi
    ;;
esac

if have_cmd "$PYTHON_BIN"; then
  download_python
fi

copy_vendor_inputs
cp deploy/airgap/prerequisites/manifest.json "$BUNDLE_DIR/manifest.json"
tar -czf "${BUNDLE_DIR%/}.tar.gz" -C "$(dirname "$BUNDLE_DIR")" "$(basename "$BUNDLE_DIR")"
echo "Runtime prerequisite bundle ready: ${BUNDLE_DIR%/}.tar.gz"
