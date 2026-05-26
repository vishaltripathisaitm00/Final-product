"""Signed-manifest model update helper for BrainCore."""

from __future__ import annotations

import hashlib
import os
from datetime import datetime, timezone
from typing import Any, Dict, Optional

import httpx


async def check_model_update(
    manifest_url: str,
    models_path: str,
    current_model_path: str,
    internal_token: Optional[str] = None,
) -> Dict[str, Any]:
    if not manifest_url:
        return {
            "status": "skipped",
            "reason": "manifestUrl is not configured",
            "checked_at": datetime.now(timezone.utc).isoformat(),
        }

    headers = {"X-Internal-Token": internal_token} if internal_token else {}
    async with httpx.AsyncClient(timeout=30.0) as client:
        manifest_resp = await client.get(manifest_url, headers=headers, follow_redirects=True)
        manifest_resp.raise_for_status()
        manifest = manifest_resp.json()

        model_url = manifest.get("url")
        sha256 = manifest.get("sha256")
        filename = manifest.get("filename") or os.path.basename(model_url or "")
        if not model_url or not sha256 or not filename:
            return {"status": "error", "reason": "manifest missing url, sha256, or filename"}

        target = os.path.join(models_path, filename)
        tmp_target = f"{target}.tmp"
        async with client.stream("GET", model_url, follow_redirects=True) as response:
            response.raise_for_status()
            digest = hashlib.sha256()
            with open(tmp_target, "wb") as handle:
                async for chunk in response.aiter_bytes():
                    digest.update(chunk)
                    handle.write(chunk)

    actual = digest.hexdigest()
    if actual.lower() != str(sha256).lower():
        os.remove(tmp_target)
        return {"status": "error", "reason": "sha256 mismatch", "expected": sha256, "actual": actual}

    os.replace(tmp_target, target)
    if target != current_model_path and os.path.exists(current_model_path):
        os.replace(target, current_model_path)

    return {
        "status": "updated",
        "model_file": os.path.basename(current_model_path),
        "checked_at": datetime.now(timezone.utc).isoformat(),
    }
