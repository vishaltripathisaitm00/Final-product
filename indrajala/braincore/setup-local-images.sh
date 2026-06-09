#!/usr/bin/env bash
# ==============================================================================
# Indrajāla — one-time setup for LOCAL sovereign image generation.
# Installs the diffusion stack and pre-downloads the model so the product can
# create real photorealistic images with NO API key, NO internet, NO cost.
#
# Usage:   ./setup-local-images.sh
# Then:    export LOCAL_IMAGE_ENABLED=1   (start.sh already exports it once present)
# ==============================================================================
set -euo pipefail

cd "$(dirname "$0")"

echo "▸ Indrajāla local image model setup"
echo "  Installing torch + diffusers (this downloads a few GB the first time)…"

PY="${PYTHON:-python3}"

# Prefer the project venv if present.
if [ -d ".venv" ]; then
  # shellcheck disable=SC1091
  source .venv/bin/activate
fi

$PY -m pip install --upgrade pip >/dev/null

# CPU-friendly install; if an NVIDIA GPU + CUDA is present, pip picks the GPU wheel.
$PY -m pip install \
  "torch" \
  "diffusers>=0.30" \
  "transformers>=4.44" \
  "accelerate>=0.33" \
  "sentencepiece" \
  "protobuf" \
  "pillow"

echo "▸ Detecting hardware and pre-fetching the right model…"
$PY - <<'PYEOF'
import torch
from diffusers import AutoPipelineForText2Image

if torch.cuda.is_available():
    model, device, dtype = "black-forest-labs/FLUX.1-schnell", "cuda", torch.float16
    print(f"  GPU detected → {model} (highest quality)")
elif getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
    model, device, dtype = "stabilityai/sdxl-turbo", "mps", torch.float16
    print(f"  Apple GPU → {model}")
else:
    model, device, dtype = "stabilityai/sdxl-turbo", "cpu", torch.float32
    print(f"  CPU only → {model} (fast turbo model, practical on CPU)")

print("  Downloading + warming the pipeline (one-time)…")
pipe = AutoPipelineForText2Image.from_pretrained(model, torch_dtype=dtype)
pipe = pipe.to(device)
print("  ✓ Model ready and cached.")
PYEOF

echo
echo "✅ Local sovereign image generation is installed."
echo "   Enable it for the BFF with:  export LOCAL_IMAGE_ENABLED=1"
echo "   (start.sh exports this automatically once the model is present.)"
echo "   Then ask Nārada: \"create a lion picture\" → real photo, fully offline."
