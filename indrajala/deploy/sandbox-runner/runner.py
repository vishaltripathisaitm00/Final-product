#!/usr/bin/env python3
import json
import os
import shlex
import subprocess
import tempfile
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT = int(os.getenv("RUNNER_PORT", "8080"))
WORKDIR = Path(os.getenv("RUNNER_WORKDIR", "/runner/work"))
MAX_SECONDS = int(os.getenv("RUNNER_MAX_SECONDS", "300"))
ALLOWED = {
    "ansible-playbook",
    "ansible-lint",
    "bash",
    "checkov",
    "conftest",
    "helm",
    "jq",
    "kubectl",
    "oc",
    "python3",
    "shellcheck",
    "terraform",
    "tflint",
    "trivy",
}
DENIED_PATTERNS = (" rm -rf ", " terraform destroy", " kubectl delete", " oc delete", " mkfs", " shutdown", " reboot")


def response(handler: BaseHTTPRequestHandler, code: int, body: dict) -> None:
    payload = json.dumps(body, separators=(",", ":")).encode("utf-8")
    handler.send_response(code)
    handler.send_header("content-type", "application/json")
    handler.send_header("content-length", str(len(payload)))
    handler.end_headers()
    handler.wfile.write(payload)


def safe_command(command: str) -> tuple[bool, str]:
    padded = f" {command.lower()} "
    if any(pattern in padded for pattern in DENIED_PATTERNS):
        return False, "destructive command denied"
    try:
        parts = shlex.split(command)
    except ValueError as exc:
        return False, f"invalid command: {exc}"
    if not parts:
        return False, "empty command"
    binary = Path(parts[0]).name
    if binary not in ALLOWED:
        return False, f"command not allowlisted: {binary}"
    return True, binary


class Handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        if self.path == "/health":
            response(self, 200, {"ok": True, "tools": sorted(ALLOWED)})
            return
        response(self, 404, {"error": "not_found"})

    def do_POST(self) -> None:
        if self.path != "/run":
            response(self, 404, {"error": "not_found"})
            return
        length = int(self.headers.get("content-length", "0"))
        try:
            body = json.loads(self.rfile.read(length) or b"{}")
        except json.JSONDecodeError as exc:
            response(self, 400, {"error": f"invalid_json: {exc}"})
            return
        commands = body.get("commands") or []
        files = body.get("files") or {}
        if not isinstance(commands, list) or not all(isinstance(item, str) for item in commands):
            response(self, 400, {"error": "commands must be a string array"})
            return
        if not isinstance(files, dict):
            response(self, 400, {"error": "files must be an object"})
            return
        started = time.time()
        results = []
        with tempfile.TemporaryDirectory(dir=WORKDIR) as tmp:
            root = Path(tmp)
            for name, content in files.items():
                target = (root / str(name)).resolve()
                if not str(target).startswith(str(root)):
                    response(self, 400, {"error": f"unsafe file path: {name}"})
                    return
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(str(content), encoding="utf-8")
            for command in commands:
                ok, reason = safe_command(command)
                if not ok:
                    results.append({"command": command, "exit_code": 126, "stderr": reason, "stdout": ""})
                    continue
                try:
                    proc = subprocess.run(
                        shlex.split(command),
                        cwd=root,
                        capture_output=True,
                        text=True,
                        timeout=MAX_SECONDS,
                        check=False,
                    )
                    results.append({
                        "command": command,
                        "exit_code": proc.returncode,
                        "stdout": proc.stdout[-16000:],
                        "stderr": proc.stderr[-16000:],
                    })
                except subprocess.TimeoutExpired:
                    results.append({"command": command, "exit_code": 124, "stdout": "", "stderr": "command timed out"})
        response(self, 200, {
            "ok": all(item["exit_code"] == 0 for item in results),
            "duration_ms": int((time.time() - started) * 1000),
            "results": results,
        })


if __name__ == "__main__":
    WORKDIR.mkdir(parents=True, exist_ok=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
