#!/usr/bin/env bash
# scripts/install-piper-voices.sh — INDRAJĀLA
#
# Downloads the Piper TTS binary + the six locked voice models that back
# INDRAJĀLA's offline, self-hosted product voice. Run this once per host
# before bringing aether-server up; voices are then served entirely from
# disk with no network call.
#
# Footprint:
#   piper binary       ~30 MB
#   6 voice ONNX models ~150 MB total
#   total:             ~180 MB on disk
#
# Idempotent — re-running skips anything that's already in place.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SERVER_DIR="${REPO_ROOT}/ui/aether-server"
BIN_DIR="${SERVER_DIR}/bin"
MODELS_DIR="${SERVER_DIR}/models/piper"

PIPER_VERSION="${PIPER_VERSION:-2023.11.14-2}"
PIPER_BASE_URL="https://github.com/rhasspy/piper/releases/download/${PIPER_VERSION}"
VOICES_BASE_URL="https://huggingface.co/rhasspy/piper-voices/resolve/main"

mkdir -p "${BIN_DIR}" "${MODELS_DIR}"

# ── 1. Detect platform ──────────────────────────────────────────────────────

UNAME_S="$(uname -s)"
UNAME_M="$(uname -m)"
case "${UNAME_S}-${UNAME_M}" in
  Linux-x86_64)   PIPER_PKG="piper_linux_x86_64.tar.gz" ;;
  Linux-aarch64)  PIPER_PKG="piper_linux_aarch64.tar.gz" ;;
  Linux-armv7l)   PIPER_PKG="piper_linux_armv7l.tar.gz" ;;
  Darwin-x86_64)  PIPER_PKG="piper_macos_x64.tar.gz" ;;
  Darwin-arm64)   PIPER_PKG="piper_macos_aarch64.tar.gz" ;;
  *) echo "✘ unsupported platform: ${UNAME_S}-${UNAME_M}" >&2; exit 1 ;;
esac

# ── 2. Install Piper binary ─────────────────────────────────────────────────

PIPER_BIN="${BIN_DIR}/piper"
if [[ -x "${PIPER_BIN}" ]]; then
  echo "✔ piper binary already present at ${PIPER_BIN}"
else
  echo "→ downloading piper ${PIPER_VERSION} (${PIPER_PKG})"
  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf "${TMP_DIR}"' EXIT
  curl -fsSL "${PIPER_BASE_URL}/${PIPER_PKG}" -o "${TMP_DIR}/piper.tar.gz"
  tar -xzf "${TMP_DIR}/piper.tar.gz" -C "${TMP_DIR}"
  # Piper releases unpack into a `piper/` directory with the binary inside.
  cp "${TMP_DIR}/piper/piper" "${PIPER_BIN}"
  # On Linux the release also ships libpiper_phonemize + espeak-ng-data;
  # copy them next to the binary so it can find them.
  if [[ -d "${TMP_DIR}/piper/espeak-ng-data" ]]; then
    cp -r "${TMP_DIR}/piper/espeak-ng-data" "${BIN_DIR}/"
  fi
  find "${TMP_DIR}/piper" -maxdepth 1 -name 'libpiper_phonemize*' -exec cp {} "${BIN_DIR}/" \;
  find "${TMP_DIR}/piper" -maxdepth 1 -name 'libonnxruntime*'     -exec cp {} "${BIN_DIR}/" \;
  chmod +x "${PIPER_BIN}"
  echo "✔ piper installed → ${PIPER_BIN}"
fi

# ── 3. Voice catalogue (must match ui/aether/src/lib/voice-config.ts) ──────
# Format: "<voice_basename>  <hf_path_relative_to_VOICES_BASE_URL>"

VOICES=(
  "en_GB-jenny_dioco-medium    en/en_GB/jenny_dioco/medium/en_GB-jenny_dioco-medium"
  "en_GB-alan-low              en/en_GB/alan/low/en_GB-alan-low"
  "hi_IN-priyamvada-medium     hi/hi_IN/priyamvada/medium/hi_IN-priyamvada-medium"
  "hi_IN-pratham-medium        hi/hi_IN/pratham/medium/hi_IN-pratham-medium"
  "en_US-amy-medium            en/en_US/amy/medium/en_US-amy-medium"
  "en_US-ryan-high             en/en_US/ryan/high/en_US-ryan-high"
)

# ── 4. Download voice models ────────────────────────────────────────────────

download_if_missing() {
  local url="$1" out="$2"
  if [[ -s "${out}" ]]; then
    return 0
  fi
  echo "→ ${out##*/}"
  curl -fsSL "${url}" -o "${out}.partial"
  mv "${out}.partial" "${out}"
}

for entry in "${VOICES[@]}"; do
  read -r basename relpath <<< "${entry}"
  onnx_url="${VOICES_BASE_URL}/${relpath}.onnx"
  cfg_url="${VOICES_BASE_URL}/${relpath}.onnx.json"
  onnx_out="${MODELS_DIR}/${basename}.onnx"
  cfg_out="${MODELS_DIR}/${basename}.onnx.json"
  download_if_missing "${onnx_url}" "${onnx_out}"
  download_if_missing "${cfg_url}"  "${cfg_out}"
done

# ── 5. Smoke test ───────────────────────────────────────────────────────────

if "${PIPER_BIN}" --help >/dev/null 2>&1; then
  echo
  echo "✔ Piper TTS ready."
  echo "   binary : ${PIPER_BIN}"
  echo "   models : ${MODELS_DIR}"
  echo
  echo "Export these (or set them in aether-server/.env) if your runtime"
  echo "lives somewhere unusual:"
  echo "   PIPER_BIN=${PIPER_BIN}"
  echo "   PIPER_MODELS_DIR=${MODELS_DIR}"
else
  echo "✘ piper binary refused to start. Check ${PIPER_BIN}" >&2
  exit 2
fi
