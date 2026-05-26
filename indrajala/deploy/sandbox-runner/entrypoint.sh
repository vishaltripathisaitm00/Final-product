#!/usr/bin/env sh
set -eu
mkdir -p "${RUNNER_WORKDIR:-/runner/work}"
exec python3 /runner/runner.py
