#!/usr/bin/env bash
set -euo pipefail

# Source-first pattern:
# - v2_repo/litellm/.github/workflows/test-linting.yml wires a fast local
#   no-hardcoded-secret test before optional external secret scanning.
# - v2_repo/litellm/tests/litellm/test_no_hardcoded_secrets.py specifically
#   blocks committed Basic auth credentials. We mirror that deterministic check
#   and add Indrajala-specific production default checks.

ROOT="${1:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
violations="$(mktemp)"
filtered="$(mktemp)"
compose_defaults="$(mktemp)"
trap 'rm -f "$violations" "$filtered" "$compose_defaults"' EXIT

secret_assignment_pattern='(?i)(password|passwd|pwd|token|secret|api[_-]?key)\s*[:=]\s*['"'"'"]?[A-Za-z0-9_./+=-]{16,}'

rg -n --pcre2 "$secret_assignment_pattern" "$ROOT" \
  --glob '!target/**' \
  --glob '!**/target/**' \
  --glob '!third-party/**' \
  --glob '!**/third-party/**' \
  --glob '!ui/**/node_modules/**' \
  --glob '!ui/aether-server/bin/**' \
  --glob '!**/*.lock' \
  --glob '!**/*.log' \
  --glob '!observability/grafana/**' \
  --glob '!**/tests/**' \
  --glob '!**/*test*' \
  --glob '!**/*_test.rs' \
  --glob '!**/*.md' \
  >"$violations" || true

if [[ -s "$violations" ]]; then
  rg -v \
    -e 'tokenSecret:' \
    -e 'process\.env\.' \
    -e 'std::env' \
    -e 'env::var' \
    -e 'configured_token' \
    -e 'configured\.get' \
    -e '= store\.' \
    -e '= challenge_authorize\(' \
    -e 'input\.password' \
    -e 'platform\.api_key' \
    -e 'auth_token' \
    -e 'continue_token' \
    -e 'contains\("api_key"\)' \
    -e 'crates/security-guard/src/' \
    -e 'crates/security-auditor/src/' \
    -e 'crates/security/src/policy\.rs' \
    "$violations" >"$filtered" || true
fi

if [[ -s "$filtered" ]]; then
  printf 'Potential hardcoded secret assignments found:\n' >&2
  cat "$filtered" >&2
  exit 1
fi

if rg -n '\$\{(POSTGRES_PASSWORD|QDRANT_API_KEY|MINIO_ROOT_PASSWORD):-' "$ROOT/docker-compose.yml" >"$compose_defaults" 2>/dev/null; then
  printf 'Secret environment variables must not have committed default fallbacks:\n' >&2
  cat "$compose_defaults" >&2
  exit 1
fi

python3 - "$ROOT" <<'PY'
import base64
import os
import re
import sys

root = sys.argv[1]
basic_auth = re.compile(r"""['"]Basic\s+([A-Za-z0-9+/]{16,}={0,2})['"]""")
skip_dirs = {
    ".git",
    "target",
    "node_modules",
    "third-party",
    "__pycache__",
}
skip_prefixes = ("observability/grafana", "ui/aether-server/bin")
skip_ext = {".lock", ".log"}
violations = []

def skipped(path: str) -> bool:
    rel = os.path.relpath(path, root)
    if any(rel == prefix or rel.startswith(prefix + os.sep) for prefix in skip_prefixes):
        return True
    parts = set(rel.split(os.sep))
    if parts.intersection(skip_dirs):
        return True
    _, ext = os.path.splitext(path)
    return ext in skip_ext

for current, dirs, files in os.walk(root):
    dirs[:] = [
        d for d in dirs
        if d not in skip_dirs and not skipped(os.path.join(current, d))
    ]
    if skipped(current):
        continue
    for name in files:
        path = os.path.join(current, name)
        if skipped(path):
            continue
        try:
            with open(path, "r", encoding="utf-8", errors="ignore") as handle:
                for line_no, line in enumerate(handle, start=1):
                    for match in basic_auth.finditer(line):
                        raw = match.group(1)
                        padded = raw + "=" * (-len(raw) % 4)
                        try:
                            decoded = base64.b64decode(padded).decode(
                                "utf-8", errors="ignore"
                            )
                        except Exception:
                            continue
                        if ":" in decoded:
                            rel = os.path.relpath(path, root)
                            violations.append(f"{rel}:{line_no}: {match.group(0)}")
        except OSError:
            continue

if violations:
    print("Hardcoded Basic auth credentials found:", file=sys.stderr)
    print("\n".join(violations), file=sys.stderr)
    sys.exit(1)
PY

printf 'Indrajala secret scan passed.\n'
