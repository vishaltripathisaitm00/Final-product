#!/usr/bin/env python3
"""Lightweight LoRA/PEFT job entrypoint.

This script is intentionally dependency-tolerant: when PEFT/transformers are
present it can be extended to run real adapter training, and when they are not
present it still writes a reproducible job manifest for the platform audit
timeline.
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="gemma2:2b")
    parser.add_argument("--dataset", default="/data/training")
    parser.add_argument("--output", default="/models/lora")
    parser.add_argument("--epochs", type=int, default=3)
    parser.add_argument("--rank", type=int, default=16)
    args = parser.parse_args()

    output = Path(args.output)
    output.mkdir(parents=True, exist_ok=True)
    manifest = {
        "status": "queued_or_manifest_only",
        "model": args.model,
        "dataset": args.dataset,
        "method": "PEFT/LoRA",
        "rank": args.rank,
        "epochs": args.epochs,
        "device": "cuda_if_available_else_cpu",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "notes": "Install transformers, peft, accelerate, and bitsandbytes in the training image to execute adapter training.",
    }
    (output / "lora-job-manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest))


if __name__ == "__main__":
    main()
