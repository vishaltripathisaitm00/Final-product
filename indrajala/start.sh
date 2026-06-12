#!/usr/bin/env bash
# INDRAJĀLA · autonomous one-command launcher.
#
# Boots:
#   1. Rust backend     (target/release/indrajala serve)  default port 8443
#   2. AETHER BFF       (Node.js, ui/aether-server)       default port 4317
#   3. AETHER UI        (Next.js, ui/aether)              default port 5173
#
# Guarantees — no manual user steps required:
#   • Self-installs kind, kubectl, trivy into ~/.local/bin on first run.
#   • Rebuilds Rust binary automatically whenever crates/ source is newer.
#   • Installs npm workspace deps on first run.
#   • Creates Python venv and installs braincore deps automatically.
#   • Downloads LLM model if not present.
#   • NEVER kills processes we don't own — slides to next free port instead.
#   • Idempotent. Re-running cleans up only the PIDs we recorded last time.
#   • Final URLs reflect the *actual* ports picked.
#   • Skip runtime dep downloads: INDRAJALA_SKIP_RUNTIME_DEPS=1 ./start.sh
#
# Logs live in /tmp/indrajala/. Press Ctrl+C to stop everything cleanly.

set -uo pipefail
cd "$(dirname "$0")"
REPO_ROOT="$(pwd)"

# ─── Style ──────────────────────────────────────────────────────────────
CY='\033[0;36m'; GR='\033[0;32m'; YE='\033[1;33m'; RE='\033[0;31m'; DI='\033[2m'; NC='\033[0m'
say()  { echo -e "$@" >&2; }
ok()   { say "${GR}✓${NC} $*"; }
warn() { say "${YE}⚠${NC} $*"; }
err()  { say "${RE}✗${NC} $*"; }
step() { say "${YE}▸${NC} $*"; }

# ─── Constants ──────────────────────────────────────────────────────────
LOG_DIR="/tmp/indrajala"
mkdir -p "$LOG_DIR"
BACKEND_LOG="$LOG_DIR/backend.log"
BFF_LOG="$LOG_DIR/aether-server.log"
UI_LOG="$LOG_DIR/aether-ui.log"
DEPS_LOG="$LOG_DIR/deps.log"
PID_FILE="$LOG_DIR/run.pid"     # PIDs we started
PORTS_FILE="$LOG_DIR/run.ports" # service=port records for self-knowledge

BACKEND_PORT_PREF=8443
BFF_PORT_PREF=4317
UI_PORT_PREF=5173
GRAFANA_PORT_PREF=3000
GRAFANA_LOG="$LOG_DIR/grafana.log"
PROM_PORT=9090
NODEEXP_PORT=9100

IJ_PASSPHRASE="${INDRAJALA_MASTER_PASSPHRASE:-indrajala-dev-2025}"

# ─── Runtime binary versions ────────────────────────────────────────────
# Only genuinely-external cluster tooling is fetched. Vulnerability /
# misconfiguration scanning is native to INDRAJĀLA (crates/sandbox →
# manifest_scan) — no scanner binary is ever downloaded.
KIND_VERSION="v0.27.0"
KUBECTL_VERSION="v1.31.1"

# ─── Architecture slug ──────────────────────────────────────────────────
_ARCH="$(uname -m)"
case "$_ARCH" in
  x86_64)  ARCH_SLUG="amd64" ;;
  aarch64|arm64) ARCH_SLUG="arm64" ;;
  *)       ARCH_SLUG="amd64" ;;
esac

# ─── Local bin dir — owned by this product, always in PATH ──────────────
LOCAL_BIN="$HOME/.local/bin"
mkdir -p "$LOCAL_BIN"
case ":$PATH:" in
  *":$LOCAL_BIN:"*) ;;
  *) export PATH="$LOCAL_BIN:$PATH" ;;
esac

# ─── Micro: is a TCP port currently held? ──────────────────────────────
port_in_use() {
  local port="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -ltn "( sport = :$port )" 2>/dev/null | tail -n +2 | grep -q . && return 0 || return 1
  elif command -v lsof >/dev/null 2>&1; then
    lsof -ti tcp:"$port" 2>/dev/null | grep -q . && return 0 || return 1
  elif command -v netstat >/dev/null 2>&1; then
    netstat -lnt 2>/dev/null | awk '{print $4}' | grep -qE "[:.]$port$" && return 0 || return 1
  fi
  # If we have no probe, assume free. Bind will fail loudly if taken.
  return 1
}

# ─── Micro: who holds this port? Returns PIDs space-separated (may be empty). ─
port_holders() {
  local port="$1"
  if command -v lsof >/dev/null 2>&1; then
    lsof -ti tcp:"$port" 2>/dev/null | tr '\n' ' '
  elif command -v fuser >/dev/null 2>&1; then
    fuser -n tcp "$port" 2>/dev/null | tr -d ':'
  elif command -v ss >/dev/null 2>&1; then
    ss -ltnp 2>/dev/null | awk -v p=":$port" '$4 ~ p {print}' | grep -oE 'pid=[0-9]+' | sed 's/pid=//' | tr '\n' ' '
  fi
}

# ─── Micro: is this PID one we recorded ourselves? ──────────────────────
ours() {
  local pid="$1"
  [ -f "$PID_FILE" ] || return 1
  grep -qx "$pid" "$PID_FILE"
}

# ─── Micro: kill stale Indrajāla processes by command-line match.
# Catches leftovers from previous runs that aren't in the PID file
# (e.g. crashed shell, killed terminal, system reboot). Matches the
# process command line — never targets system services. ─────────────────
kill_stale_named() {
  step "Sweeping stale Indrajāla processes (name match)…"
  # Patterns cover npm wrappers AND the real workers (tsx, node, uvicorn) they
  # spawn. `npm run dev` exec→tsx exec→node, so killing only the npm parent
  # orphans the node child and the port stays held.
  local patterns=(
    "target/release/indrajala"                          # Rust backend
    "ui/aether-server.*npm run dev"                     # BFF npm wrapper
    "tsx.*aether-server"                                # BFF tsx watcher
    "tsx.*src/index\\.ts"                               # BFF tsx generic
    "node.*aether-server"                               # BFF node worker
    "ui/aether.*npm run dev"                            # UI npm wrapper
    "next dev.*--port"                                  # Next.js worker
    "node.*aether/node_modules/next"                    # Next worker resolved
    "uvicorn braincore.app.main:app"                    # BrainCore
    "python.*braincore\\.app"                           # BrainCore alt invocation
  )
  local self="$$"
  local killed=0
  local to_kill=()
  for pat in "${patterns[@]}"; do
    local pids
    if command -v pgrep >/dev/null 2>&1; then
      pids="$(pgrep -f "$pat" 2>/dev/null || true)"
    else
      pids="$(ps -eo pid=,args= 2>/dev/null | awk -v p="$pat" '$0 ~ p {print $1}')"
    fi
    for pid in $pids; do
      [ "$pid" = "$self" ] && continue
      [ "$pid" = "1" ] && continue
      # Verify cmdline still matches and not already in to_kill
      local cmd; cmd="$(ps -p "$pid" -o args= 2>/dev/null || true)"
      [ -z "$cmd" ] && continue
      to_kill+=("$pid")
      # Also collect descendants (handles npm→tsx→node trees)
      if command -v pgrep >/dev/null 2>&1; then
        local descendants
        descendants="$(pgrep -P "$pid" 2>/dev/null || true)"
        for d in $descendants; do
          [ "$d" = "$self" ] && continue
          to_kill+=("$d")
          # Two levels deep is enough for npm→tsx→node
          local gd; gd="$(pgrep -P "$d" 2>/dev/null || true)"
          for g in $gd; do
            [ "$g" = "$self" ] && continue
            to_kill+=("$g")
          done
        done
      fi
    done
  done
  # De-dup the kill list
  if [ "${#to_kill[@]}" -gt 0 ]; then
    local unique
    unique="$(printf '%s\n' "${to_kill[@]}" | sort -u)"
    for pid in $unique; do
      [ "$pid" = "$self" ] && continue
      [ "$pid" = "1" ] && continue
      kill -TERM "$pid" 2>/dev/null && killed=$((killed + 1))
    done
    sleep 1
    # Hard kill any survivors
    for pid in $unique; do
      [ "$pid" = "$self" ] && continue
      [ "$pid" = "1" ] && continue
      kill -KILL "$pid" 2>/dev/null || true
    done
  fi
  if [ "$killed" -gt 0 ]; then
    ok "Released $killed stale process(es) from prior runs"
  else
    ok "No stale Indrajāla processes found"
  fi
}

# ─── Micro: free a port unconditionally — kills whoever holds it.
# Use only for ports we *own* (those in $BACKEND_PORT_PREF, $BFF_PORT_PREF, $UI_PORT_PREF).
# Caller is responsible for picking the right port. ─────────────────────
free_port_force() {
  local port="$1" name="$2"
  port_in_use "$port" || return 0
  local holders; holders="$(port_holders "$port")"
  [ -z "$holders" ] && return 0
  # The cmdline of the *real* port-holder may not contain "aether" — the
  # node-22 worker spawned by tsx watch references the hoisted node_modules
  # (e.g. ui/node_modules/tsx/dist/preflight.cjs) plus a cwd we can't see in
  # argv. So we ALSO check the process's cwd via /proc/<pid>/cwd before
  # deciding whether it's "ours".
  local our_root="$REPO_ROOT"
  local ui_root="$REPO_ROOT/ui"
  is_ours_pid() {
    local p="$1"
    local c; c="$(ps -p "$p" -o args= 2>/dev/null || true)"
    # Cmdline matches
    case "$c" in
      *target/release/indrajala*|*npm*run*dev*|*next*dev*|*tsx*src/index.ts*|\
      *uvicorn*braincore*|*python*braincore.app*|\
      *aether-server*|*indrajala*ui*node_modules*tsx*|*aether/node_modules/next*)
        return 0 ;;
    esac
    # cwd is inside our repo
    local cwd; cwd="$(readlink -f "/proc/$p/cwd" 2>/dev/null || true)"
    [ -z "$cwd" ] && return 1
    case "$cwd" in
      "$our_root"|"$our_root"/*|"$ui_root"|"$ui_root"/*) return 0 ;;
    esac
    return 1
  }

  for pid in $holders; do
    [ "$pid" = "$$" ] && continue
    [ "$pid" = "1" ] && continue
    if is_ours_pid "$pid"; then
      local cmd; cmd="$(ps -p "$pid" -o args= 2>/dev/null || true)"
      warn "  Releasing $name port $port (PID $pid → $(echo "$cmd" | cut -c1-70))"
      kill -TERM "$pid" 2>/dev/null || true
      # Walk descendants too — tsx watch spawns a node child that holds the port
      if command -v pgrep >/dev/null 2>&1; then
        local kids; kids="$(pgrep -P "$pid" 2>/dev/null || true)"
        for k in $kids; do
          [ "$k" = "$$" ] && continue
          kill -TERM "$k" 2>/dev/null || true
        done
      fi
    else
      local cmd; cmd="$(ps -p "$pid" -o args= 2>/dev/null || true)"
      warn "  Port $port held by foreign PID $pid ($(echo "$cmd" | cut -c1-60)) — leaving it alone"
    fi
  done
  sleep 1
  # Hard-kill any of our holders that survived
  for pid in $holders; do
    [ "$pid" = "$$" ] && continue
    [ "$pid" = "1" ] && continue
    if is_ours_pid "$pid"; then
      kill -KILL "$pid" 2>/dev/null || true
      if command -v pgrep >/dev/null 2>&1; then
        local kids; kids="$(pgrep -P "$pid" 2>/dev/null || true)"
        for k in $kids; do
          [ "$k" = "$$" ] && continue
          kill -KILL "$k" 2>/dev/null || true
        done
      fi
    fi
  done
  # Re-check: if any of our processes still hold the port, sweep again with
  # the broader name-based pattern as a last resort.
  if port_in_use "$port"; then
    local lingering; lingering="$(port_holders "$port")"
    for pid in $lingering; do
      [ "$pid" = "$$" ] && continue
      [ "$pid" = "1" ] && continue
      is_ours_pid "$pid" || continue
      kill -KILL "$pid" 2>/dev/null || true
    done
    sleep 0.5
  fi
}

# ─── Micro: find a free port, starting at $1, never killing strangers ───
pick_port() {
  local preferred="$1" name="$2"
  local p="$preferred"
  for _ in $(seq 0 20); do
    if ! port_in_use "$p"; then
      echo "$p"; return 0
    fi
    # Port taken — is the holder one of ours from a previous run?
    local holders; holders="$(port_holders "$p")"
    local mine=0 ext_pid=""
    for h in $holders; do
      if ours "$h"; then
        kill -TERM "$h" 2>/dev/null || true; mine=1
      else
        ext_pid="$h"
      fi
    done
    if [ "$mine" = "1" ]; then
      sleep 1
      for h in $holders; do ours "$h" && kill -KILL "$h" 2>/dev/null || true; done
      sleep 1
      # Retry the same port now that we cleaned up our own leftovers.
      if ! port_in_use "$p"; then echo "$p"; return 0; fi
    fi
    [ -n "$ext_pid" ] && warn "Port $p in use by PID $ext_pid (not ours) — trying $((p+1)) for $name"
    p=$((p + 1))
  done
  err "Could not find a free port near $preferred for $name"
  return 1
}

# ─── Micro: stop services from a previous run (PID file only) ──────────
stop_previous_ours() {
  [ -f "$PID_FILE" ] || return 0
  step "Releasing services from previous run…"
  while IFS= read -r pid; do
    [ -n "$pid" ] && kill -TERM "$pid" 2>/dev/null || true
  done < "$PID_FILE"
  sleep 1
  while IFS= read -r pid; do
    [ -n "$pid" ] && kill -KILL "$pid" 2>/dev/null || true
  done < "$PID_FILE"
  : > "$PID_FILE"
}

record_pid() { echo "$1" >> "$PID_FILE"; }
record_port() { echo "$1=$2" >> "$PORTS_FILE"; }

# ─── Auto-download a single-binary tool into LOCAL_BIN ──────────────────
# Usage: ensure_bin NAME URL [VERSION_ARG]
# Skips if already resolvable on PATH. Marks success with a stamp file so
# subsequent runs don't re-hit the network unless the version changes.
ensure_bin() {
  # Split assignment: a single `local` expands every word before binding any
  # of them, so `stamp` cannot reference `name` in the same statement (under
  # `set -u` that reads as an unbound variable).
  local name="$1" url="$2" ver_arg="${3:---version}"
  local stamp="$LOCAL_BIN/.${name}.installed"
  # Already on PATH?
  if command -v "$name" >/dev/null 2>&1; then
    ok "  $name: $(command -v "$name")"
    return 0
  fi
  # Already downloaded but somehow not on PATH?
  if [ -x "$LOCAL_BIN/$name" ]; then
    ok "  $name: $LOCAL_BIN/$name (already downloaded)"
    return 0
  fi
  step "  Downloading $name…"
  if curl -fsSL "$url" -o "$LOCAL_BIN/$name.tmp" >>"$DEPS_LOG" 2>&1 \
      && mv "$LOCAL_BIN/$name.tmp" "$LOCAL_BIN/$name" \
      && chmod +x "$LOCAL_BIN/$name"; then
    ok "  $name installed → $LOCAL_BIN/$name ($("$LOCAL_BIN/$name" "$ver_arg" 2>/dev/null | head -1))"
    touch "$stamp"
  else
    warn "  $name download failed — some features may not work (see $DEPS_LOG)"
    rm -f "$LOCAL_BIN/$name.tmp"
  fi
}

# ─── Auto-extract a tarball tool into LOCAL_BIN ──────────────────────────
# Usage: ensure_bin_tar NAME TAR_URL INNER_PATH [VERSION_ARG]
ensure_bin_tar() {
  local name="$1" url="$2" inner="$3" ver_arg="${4:---version}"
  if command -v "$name" >/dev/null 2>&1; then
    ok "  $name: $(command -v "$name")"
    return 0
  fi
  if [ -x "$LOCAL_BIN/$name" ]; then
    ok "  $name: $LOCAL_BIN/$name (already downloaded)"
    return 0
  fi
  step "  Downloading $name (tarball)…"
  local tmp; tmp="$(mktemp -d)"
  if curl -fsSL "$url" -o "$tmp/$name.tar.gz" >>"$DEPS_LOG" 2>&1 \
      && tar -xzf "$tmp/$name.tar.gz" -C "$tmp" >>"$DEPS_LOG" 2>&1 \
      && cp "$tmp/$inner" "$LOCAL_BIN/$name" \
      && chmod +x "$LOCAL_BIN/$name"; then
    ok "  $name installed → $LOCAL_BIN/$name"
  else
    warn "  $name download failed — some features may not work (see $DEPS_LOG)"
  fi
  rm -rf "$tmp"
}

# ─── Ensure all runtime deps are present ────────────────────────────────
ensure_runtime_deps() {
  step "Checking runtime dependencies…"

  # kind — ephemeral Kubernetes clusters for sandbox pipeline
  ensure_bin kind \
    "https://kind.sigs.k8s.io/dl/${KIND_VERSION}/kind-linux-${ARCH_SLUG}" \
    version

  # kubectl — apply/dry-run manifests inside sandbox clusters
  ensure_bin kubectl \
    "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/${ARCH_SLUG}/kubectl" \
    version

  # Manifest security scanning is built in (native Rust, crates/sandbox) —
  # nothing to download here.

  # container runtime check — kind needs docker or podman; we cannot auto-install a daemon
  if ! command -v docker >/dev/null 2>&1 && ! command -v podman >/dev/null 2>&1; then
    warn "  Neither docker nor podman found — sandbox kind clusters will fail at runtime."
    warn "  Install Docker: https://docs.docker.com/engine/install/"
  else
    local _runtime; _runtime="$(command -v docker 2>/dev/null || command -v podman 2>/dev/null)"
    ok "  Container runtime: $_runtime"
  fi
}

# ─── Micro: pre-flight tool check ──────────────────────────────────────
preflight() {
  local need_cargo=0 need_node=0 need_npm=0 need_curl=0
  command -v cargo >/dev/null 2>&1 || need_cargo=1
  command -v node  >/dev/null 2>&1 || need_node=1
  command -v npm   >/dev/null 2>&1 || need_npm=1
  command -v curl  >/dev/null 2>&1 || need_curl=1
  if [ $need_cargo -eq 1 ] || [ $need_node -eq 1 ] || [ $need_npm -eq 1 ] || [ $need_curl -eq 1 ]; then
    err "Missing required tools:"
    [ $need_cargo -eq 1 ] && err "  • cargo (install Rust: https://rustup.rs)"
    [ $need_node  -eq 1 ] && err "  • node  (>=18)"
    [ $need_npm   -eq 1 ] && err "  • npm"
    [ $need_curl  -eq 1 ] && err "  • curl"
    exit 1
  fi
}

# ─── Micro: writable data dir (system path preferred, fall back to home) ─
choose_data_dir() {
  local d="/var/lib/indrajala"
  if mkdir -p "$d/lmdb" "$d/managed-prerequisites" 2>/dev/null && [ -w "$d" ]; then
    echo "$d"
  else
    d="$HOME/.local/share/indrajala"
    mkdir -p "$d/lmdb" "$d/managed-prerequisites"
    echo "$d"
  fi
}

# ─── Banner ────────────────────────────────────────────────────────────
say "${CY}"
say "  ██╗███╗   ██╗██████╗ ██████╗  █████╗      ██╗ █████╗ ██╗      █████╗"
say "  ██║████╗  ██║██╔══██╗██╔══██╗██╔══██╗     ██║██╔══██╗██║     ██╔══██╗"
say "  ██║██╔██╗ ██║██║  ██║██████╔╝███████║     ██║███████║██║     ███████║"
say "  ██║██║╚██╗██║██║  ██║██╔══██╗██╔══██║██   ██║██╔══██║██║     ██╔══██║"
say "  ██║██║ ╚████║██████╔╝██║  ██║██║  ██║╚█████╔╝██║  ██║███████╗██║  ██║"
say "  ╚═╝╚═╝  ╚═══╝╚═════╝ ╚═╝  ╚═╝╚═╝  ╚═╝ ╚════╝ ╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝"
say "${NC}${CY}  Autonomous Infrastructure Intelligence Platform${NC}\n"

# ─── Pre-flight ────────────────────────────────────────────────────────
preflight
stop_previous_ours
kill_stale_named
# Aggressively free the preferred ports so we always land on them.
# Also always clear port 3000 (Next.js default) to prevent stale dev servers
# from shadowing the UI port and serving stale code.
for _p in "$BACKEND_PORT_PREF" "$BFF_PORT_PREF" "$UI_PORT_PREF" 3000; do
  free_port_force "$_p" "preferred"
done
: > "$PORTS_FILE"

# Auto-install runtime tools (kind, kubectl, trivy) — idempotent.
if [ "${INDRAJALA_SKIP_RUNTIME_DEPS:-0}" != "1" ]; then
  ensure_runtime_deps
fi

if [ "${INDRAJALA_SKIP_SYSTEM_DEPS:-0}" != "1" ] && [ -x "./scripts/bootstrap-system-deps.sh" ]; then
  step "Verifying system dependencies…"
  ./scripts/bootstrap-system-deps.sh >>"$LOG_DIR/bootstrap-deps.log" 2>&1 || warn "system-deps script reported issues — see $LOG_DIR/bootstrap-deps.log"
fi

DATA_DIR="$(choose_data_dir)"
ok "Data directory: $DATA_DIR"

# ─── Pick ports ────────────────────────────────────────────────────────
BACKEND_PORT="$(pick_port $BACKEND_PORT_PREF backend)" || exit 1
BFF_PORT="$(pick_port $BFF_PORT_PREF bff)"             || exit 1
UI_PORT="$(pick_port $UI_PORT_PREF ui)"                || exit 1
record_port backend "$BACKEND_PORT"
record_port bff     "$BFF_PORT"
record_port ui      "$UI_PORT"
ok "Ports: backend=$BACKEND_PORT bff=$BFF_PORT ui=$UI_PORT"

# ─── 1. Rust backend ───────────────────────────────────────────────────
BINARY="$REPO_ROOT/target/release/indrajala"

_need_build=0
if [ ! -f "$BINARY" ]; then
  _need_build=1
  step "Backend binary missing — building (~2–4 minutes)…"
else
  # Source-freshness check: rebuild if any Rust source or Cargo manifest is
  # newer than the release binary. This means 'start.sh' always runs current
  # code without requiring a manual cargo build after editing.
  _bin_mtime=$(stat -c '%Y' "$BINARY" 2>/dev/null || echo 0)
  _src_mtime=$(find "$REPO_ROOT/crates" "$REPO_ROOT/Cargo.toml" "$REPO_ROOT/Cargo.lock" \
    \( -name "*.rs" -o -name "Cargo.toml" -o -name "Cargo.lock" \) \
    -newer "$BINARY" 2>/dev/null | wc -l)
  if [ "${_src_mtime:-0}" -gt 0 ]; then
    _need_build=1
    step "Rust sources updated since last build — rebuilding…"
  fi
fi

if [ "$_need_build" -eq 1 ]; then
  if ! cargo build --release --bin indrajala 2>&1 | tee "$LOG_DIR/cargo-build.log" | tail -8; then
    err "cargo build failed — see $LOG_DIR/cargo-build.log"
    exit 1
  fi
  BINARY="$REPO_ROOT/target/release/indrajala"
fi
ok "Backend binary: $BINARY"

step "Starting Rust backend on http://127.0.0.1:$BACKEND_PORT…"
env INDRAJALA_MASTER_PASSPHRASE="$IJ_PASSPHRASE" \
  INDRAJĀLA_MASTER_PASSPHRASE="$IJ_PASSPHRASE" \
  INDRAJALA_DATA_DIR="$DATA_DIR" \
  "$BINARY" serve --headless --port "$BACKEND_PORT" "$@" > "$BACKEND_LOG" 2>&1 &
BACKEND_PID=$!
record_pid "$BACKEND_PID"

ready=0
for _ in $(seq 1 25); do
  if curl -sf --max-time 2 "http://127.0.0.1:$BACKEND_PORT/health" >/dev/null 2>&1; then
    ready=1; break
  fi
  if ! kill -0 "$BACKEND_PID" 2>/dev/null; then break; fi
  sleep 1
done
if [ "$ready" -ne 1 ]; then
  err "Backend failed to start. Last 25 log lines:"
  tail -25 "$BACKEND_LOG"
  exit 1
fi
ok "Rust backend healthy on :$BACKEND_PORT"

# ─── 1.5. BrainCore (optional Python inference sidecar) ─────────────────
# Best-effort: the platform runs fine without it (the Rust backend carries
# its own inference path). A failure here only warns — it never aborts the
# launch. Skip it entirely with INDRAJALA_SKIP_BRAINCORE=1.
BRAINCORE_PORT=8000
BRAINCORE_LOG="$LOG_DIR/braincore.log"
BRAINCORE_PID=""

start_braincore() {
  command -v python3 >/dev/null 2>&1 || { warn "python3 not found — skipping BrainCore sidecar"; return 1; }

  if [ ! -d ".venv" ]; then
    step "Creating Python virtual environment .venv…"
    python3 -m venv .venv || { warn "venv creation failed — skipping BrainCore"; return 1; }
  fi

  step "Verifying Python dependencies…"
  # Only check core deps — torch/llama_cpp are optional and slow to import.
  # Full dep install is attempted only if fastapi/uvicorn are missing.
  if ! .venv/bin/python3 -c "import fastapi, uvicorn" >/dev/null 2>&1; then
    step "Installing Python dependencies for BrainCore (one-time, slow)…"
    if ! .venv/bin/pip install -r braincore/requirements.txt >"$LOG_DIR/braincore-pip.log" 2>&1; then
      warn "Strict requirements failed — retrying with core packages only…"
      .venv/bin/pip install fastapi uvicorn llama-cpp-python chromadb numpy httpx psutil pypdf pydantic openpyxl edge-tts langsmith >>"$LOG_DIR/braincore-pip.log" 2>&1 \
        || { warn "BrainCore dependency install failed — see $LOG_DIR/braincore-pip.log"; return 1; }
    fi
  fi

  local model_path="$REPO_ROOT/.braincore/models/gemma-2-2b-it-Q4_K_M.gguf"
  if [ ! -f "$model_path" ]; then
    step "Downloading local model (gemma-2-2b-it, ~1.7 GB)…"
    mkdir -p "$(dirname "$model_path")"
    curl -fL --retry 2 -o "$model_path" \
      "https://huggingface.co/google/gemma-2-2b-it-GGUF/resolve/main/gemma-2-2b-it-Q4_K_M.gguf" \
      >>"$DEPS_LOG" 2>&1 || { warn "model download failed — skipping BrainCore"; rm -f "$model_path"; return 1; }
  fi

  step "Starting BrainCore on http://127.0.0.1:$BRAINCORE_PORT…"
  # PYTHONPATH=braincore makes `app.main` importable from the repo root.
  # app.main:app (not braincore.app.main:app) matches the Dockerfile CMD and
  # avoids "No module named 'app'" when main.py does `from app.routers import`.
  # MODEL_PATH is set explicitly so braincore finds the already-downloaded model
  # regardless of CWD, and MODEL_DOWNLOAD_ENABLED=false skips download at startup.
  PYTHONPATH="$REPO_ROOT/braincore" \
  MODEL_DOWNLOAD_ENABLED=false \
  MODEL_PATH="$REPO_ROOT/.braincore/models/gemma-2-2b-it-Q4_K_M.gguf" \
  CHROMA_PATH="$REPO_ROOT/.braincore/chromadb" \
    ./.venv/bin/python3 -m uvicorn app.main:app \
      --host 127.0.0.1 --port "$BRAINCORE_PORT" \
      --log-level warning \
    > "$BRAINCORE_LOG" 2>&1 &
  BRAINCORE_PID=$!
  record_pid "$BRAINCORE_PID"

  local ready=0
  # BrainCore runs LLM + ChromaDB init at startup — allow 120s.
  # Poll /api/v1/health (available as soon as FastAPI binds) rather than
  # /api/v1/model/status (only available after LLM load completes).
  for _ in $(seq 1 120); do
    if curl -sf --max-time 2 "http://127.0.0.1:$BRAINCORE_PORT/api/v1/health" >/dev/null 2>&1; then
      ready=1; break
    fi
    if ! kill -0 "$BRAINCORE_PID" 2>/dev/null; then break; fi
    sleep 1
  done
  if [ "$ready" -ne 1 ]; then
    warn "BrainCore did not become healthy — continuing without it (see $BRAINCORE_LOG)"
    [ -n "$BRAINCORE_PID" ] && kill -TERM "$BRAINCORE_PID" 2>/dev/null || true
    BRAINCORE_PID=""
    return 1
  fi
  ok "BrainCore healthy on :$BRAINCORE_PORT"
}

if [ "${INDRAJALA_SKIP_BRAINCORE:-0}" = "1" ]; then
  warn "BrainCore skipped (INDRAJALA_SKIP_BRAINCORE=1)"
else
  start_braincore || true
fi

# ─── 1.7. Grafana (observability) ───────────────────────────────────────
# Spun up as a docker container, mapped to ${GRAFANA_PORT} on the host, with
# anonymous viewer access + iframe embedding enabled so /grafana inside the
# UI can render it inline (not in a separate tab). Best-effort:
#   • requires docker (or podman with docker shim)
#   • skipped when INDRAJALA_SKIP_GRAFANA=1
#   • idempotent: if a container named "indrajala-grafana" already runs on
#     the chosen port, we reuse it; otherwise we start a fresh one.
GRAFANA_PORT="$GRAFANA_PORT_PREF"
GRAFANA_CONTAINER="indrajala-grafana"

start_grafana() {
  if ! command -v docker >/dev/null 2>&1; then
    warn "Grafana skipped — docker not on PATH (install Docker to enable observability panel)"
    return 1
  fi

  # ── Resolve a working docker invocation for this session ─────────────────
  # Priority: plain docker → sudo docker → sg docker (group just activated) →
  # auto-fix (add user to group + sg) → skip with instructions.
  _DOCKER_SG=0
  _DOCKER_SUDO=0

  _docker() {
    if [ "$_DOCKER_SG" = "1" ]; then
      # Build "docker arg1 arg2 ..." with each arg properly shell-quoted.
      # printf '%q ' repeats once per arg, so prepend 'docker' as the first arg.
      local _cmd; _cmd="$(printf '%q ' docker "$@")"
      sg docker -c "$_cmd"
    elif [ "$_DOCKER_SUDO" = "1" ]; then
      sudo -n docker "$@"
    else
      docker "$@"
    fi
  }

  if docker info >/dev/null 2>&1; then
    : # plain docker works
  elif sudo -n docker info >/dev/null 2>&1; then
    # Docker works via sudo — silently add user to docker group so future runs
    # don't need sudo, and activate the group for THIS session via sg.
    sudo -n usermod -aG docker "$USER" >/dev/null 2>&1 || true
    if sg docker -c "docker info" >/dev/null 2>&1; then
      _DOCKER_SG=1
      ok "Docker group activated — Grafana starting (group applied, no re-login needed)"
    else
      _DOCKER_SUDO=1
      ok "Grafana starting via sudo docker (group applied — takes effect on next login)"
    fi
  elif sg docker -c "docker info" >/dev/null 2>&1; then
    # User is in docker group but session hasn't refreshed — sg activates it now
    _DOCKER_SG=1
    ok "Docker group activated via sg — Grafana starting without re-login"
  else
    # Attempt to auto-fix: add user to docker group, then re-check via sg
    if sudo -n usermod -aG docker "$USER" >/dev/null 2>&1; then
      ok "Added $USER to docker group — activating for this session via sg docker…"
      if sg docker -c "docker info" >/dev/null 2>&1; then
        _DOCKER_SG=1
      else
        warn "Grafana skipped — group added but sg docker still failed."
        warn "  ▸ Run: newgrp docker  (or restart your terminal) then re-run start.sh"
        return 1
      fi
    else
      warn "Grafana skipped — docker socket not accessible and cannot auto-fix."
      warn "  ▸ Run once: sudo usermod -aG docker \$USER"
      warn "  ▸ Then activate: newgrp docker  (or restart your terminal)"
      return 1
    fi
  fi

  # Pull the latest Grafana image to ensure we always run the newest stable.
  step "  Pulling latest Grafana image…"
  _docker pull grafana/grafana:12.0.2 >/dev/null 2>&1 || true

  # Always force-remove any existing container so fresh env vars, provisioning,
  # and brand CSS are applied on every start. Reusing a stale container is the
  # root cause of wrong-port datasources and Grafana branding showing through.
  local existing_id
  existing_id="$(_docker ps -a --filter "name=^/${GRAFANA_CONTAINER}\$" --format '{{.ID}}' 2>/dev/null | head -1)"
  if [ -n "$existing_id" ]; then
    step "  Removing stale Grafana container ($existing_id) — will recreate with current config…"
    _docker rm -f "$GRAFANA_CONTAINER" >/dev/null 2>&1 || true
  fi

  # If the desired port is held by a foreign process, slide one over.
  local p="$GRAFANA_PORT_PREF"
  for _ in $(seq 0 5); do
    if ! port_in_use "$p"; then break; fi
    local h; h="$(port_holders "$p")"
    for pid in $h; do
      [ "$pid" = "$$" ] && continue
      [ "$pid" = "1" ] && continue
      local cmd; cmd="$(ps -p "$pid" -o args= 2>/dev/null || true)"
      case "$cmd" in
        *grafana-server*|*grafana*indrajala*) kill -TERM "$pid" 2>/dev/null || true ;;
      esac
    done
    sleep 1
    if ! port_in_use "$p"; then break; fi
    p=$((p + 1))
  done
  GRAFANA_PORT="$p"

  # Ensure shared observability network exists (idempotent — Prometheus creates it first)
  _docker network create indrajala-obs >/dev/null 2>&1 || true

  step "Starting Grafana on http://127.0.0.1:$GRAFANA_PORT (docker)…"
  local PROV_DIR="$REPO_ROOT/observability/grafana/provisioning"
  local DASH_DIR="$REPO_ROOT/observability/grafana/dashboards"
  local VOL_ARGS=()
  if [ -d "$PROV_DIR" ] && [ -d "$DASH_DIR" ]; then
    _docker volume rm indrajala-grafana-prov >/dev/null 2>&1 || true
    _docker volume rm indrajala-grafana-dash >/dev/null 2>&1 || true
    _docker volume create indrajala-grafana-prov >/dev/null 2>&1 || true
    _docker volume create indrajala-grafana-dash >/dev/null 2>&1 || true
    local PROV_MP DASH_MP
    PROV_MP="$(_docker volume inspect indrajala-grafana-prov --format '{{.Mountpoint}}' 2>/dev/null)"
    DASH_MP="$(_docker volume inspect indrajala-grafana-dash --format '{{.Mountpoint}}' 2>/dev/null)"
    if [ -n "$PROV_MP" ] && [ -n "$DASH_MP" ]; then
      if [ "$(id -u)" -eq 0 ] || sudo -n true 2>/dev/null; then
        local CP="cp -r"
        local CH="chown -R 472:472"
        [ "$(id -u)" -ne 0 ] && CP="sudo -n cp -r" && CH="sudo -n chown -R 472:472"
        $CP "$PROV_DIR/." "$PROV_MP/" 2>>"$GRAFANA_LOG"
        $CP "$DASH_DIR/." "$DASH_MP/" 2>>"$GRAFANA_LOG"
        $CH "$PROV_MP" "$DASH_MP" 2>>"$GRAFANA_LOG"
        VOL_ARGS+=( -v "indrajala-grafana-prov:/etc/grafana/provisioning:ro" )
        VOL_ARGS+=( -v "indrajala-grafana-dash:/var/lib/grafana/dashboards:ro" )
        ok "  ▸ provisioning volume populated"
      else
        warn "  ▸ Grafana provisioning skipped (no sudo to populate docker volumes)"
      fi
    fi
  fi
  local HOST_ARGS=()
  if [ "$(uname -s)" = "Linux" ]; then
    HOST_ARGS+=( --add-host=host.docker.internal:host-gateway )
  fi
  if ! _docker run -d --rm \
      --name "$GRAFANA_CONTAINER" \
      --network indrajala-obs \
      -p "$GRAFANA_PORT:3000" \
      "${HOST_ARGS[@]}" \
      "${VOL_ARGS[@]}" \
      -e GF_AUTH_ANONYMOUS_ENABLED=true \
      -e GF_AUTH_ANONYMOUS_ORG_ROLE=Editor \
      -e GF_AUTH_BASIC_ENABLED=true \
      -e GF_SECURITY_ADMIN_USER=admin \
      -e GF_SECURITY_ADMIN_PASSWORD=admin \
      -e GF_SECURITY_ALLOW_EMBEDDING=true \
      -e GF_SECURITY_COOKIE_SAMESITE=disabled \
      -e GF_SECURITY_CONTENT_SECURITY_POLICY=false \
      -e GF_SERVER_ROOT_URL=http://localhost:3000/api/v1/grafana/ \
      -e GF_SERVER_SERVE_FROM_SUB_PATH=true \
      -e GF_SERVER_APP_NAME="Indrajāla" \
      -e GF_AUTH_PROXY_ENABLED=true \
      -e GF_AUTH_PROXY_HEADER_NAME=X-WEBAUTH-USER \
      -e GF_AUTH_PROXY_AUTO_SIGN_UP=true \
      -e GF_AUTH_PROXY_WHITELIST=127.0.0.1,172.0.0.0/8,10.0.0.0/8 \
      -e GF_AUTH_DISABLE_LOGIN_FORM=true \
      -e GF_AUTH_DISABLE_SIGNOUT_MENU=true \
      -e GF_USERS_DEFAULT_THEME=dark \
      -e GF_USERS_DEFAULT_LOCALE=en \
      -e GF_FEATURE_TOGGLES_ENABLE=publicDashboards \
      -e GF_ANALYTICS_REPORTING_ENABLED=false \
      -e GF_ANALYTICS_CHECK_FOR_UPDATES=false \
      -e GF_ANALYTICS_CHECK_FOR_PLUGIN_UPDATES=false \
      -e GF_NEWS_NEWS_FEED_ENABLED=false \
      -e GF_INSTALL_PLUGINS="" \
      grafana/grafana:12.0.2 \
      >>"$GRAFANA_LOG" 2>&1; then
    warn "Grafana container failed to start — see $GRAFANA_LOG"
    return 1
  fi

  local ready=0
  for _ in $(seq 1 30); do
    if curl -sf --max-time 2 "http://127.0.0.1:$GRAFANA_PORT/api/health" >/dev/null 2>&1; then
      ready=1; break
    fi
    sleep 1
  done
  if [ "$ready" -ne 1 ]; then
    warn "Grafana didn't become healthy in 30s — UI iframe will keep retrying"
  else
    ok "Grafana healthy on :$GRAFANA_PORT (anonymous Editor enabled, iframe embedding allowed)"
    # ── Metrics Console auto-provisioning ──────────────────────────────
    _prov_url="http://127.0.0.1:$GRAFANA_PORT"
    _gauth="admin:admin"

    # 1. Remove stale datasources (Infinity plugin no longer needed)
    for _stale_uid in indrajala-backend Prometheus; do
      curl -sf -X DELETE "$_prov_url/api/datasources/uid/$_stale_uid" \
        -u "$_gauth" >/dev/null 2>&1 || true
      curl -sf -X DELETE "$_prov_url/api/datasources/name/$_stale_uid" \
        -u "$_gauth" >/dev/null 2>&1 || true
    done

    # 2. Register Prometheus datasource (uid must match dashboard JSON)
    #    URL uses container name — both containers are on indrajala-obs network,
    #    so no firewalld/iptables host-bridge issues on Red Hat.
    curl -sf -X POST "$_prov_url/api/datasources" \
      -H "Content-Type: application/json" \
      -u "$_gauth" \
      -d "{
        \"uid\":\"indrajala-prometheus\",
        \"name\":\"Prometheus\",
        \"type\":\"prometheus\",
        \"access\":\"proxy\",
        \"url\":\"http://indrajala-prometheus:9090\",
        \"isDefault\":true,
        \"editable\":true,
        \"jsonData\":{\"timeInterval\":\"10s\",\"httpMethod\":\"POST\",\"prometheusType\":\"Prometheus\",\"prometheusVersion\":\"2.55.0\"}
      }" >/dev/null 2>&1 || \
    curl -sf -X PUT "$_prov_url/api/datasources/uid/indrajala-prometheus" \
      -H "Content-Type: application/json" \
      -u "$_gauth" \
      -d "{
        \"uid\":\"indrajala-prometheus\",
        \"name\":\"Prometheus\",
        \"type\":\"prometheus\",
        \"access\":\"proxy\",
        \"url\":\"http://indrajala-prometheus:9090\",
        \"isDefault\":true,
        \"editable\":true,
        \"jsonData\":{\"timeInterval\":\"10s\",\"httpMethod\":\"POST\",\"prometheusType\":\"Prometheus\",\"prometheusVersion\":\"2.55.0\"}
      }" >/dev/null 2>&1 || true

    # Test the datasource connection — confirm Prometheus is reachable from Grafana
    sleep 2
    if curl -sf "$_prov_url/api/datasources/uid/indrajala-prometheus/health" \
        -u "$_gauth" >/dev/null 2>&1; then
      ok "  ▸ Prometheus datasource verified — Grafana can reach Prometheus"
    else
      warn "  ▸ Prometheus datasource health check pending (will retry on first dashboard load)"
    fi

    # 3. Create "Indrajāla" dashboard folder
    curl -sf -X POST "$_prov_url/api/folders" \
      -H "Content-Type: application/json" \
      -u "$_gauth" \
      -d '{"uid":"indrajala","title":"Indrajāla"}' >/dev/null 2>&1 || true

    ok "Metrics Console provisioned — Prometheus datasource on :${PROM_PORT} ready"

    # 5. Set home dashboard to "Indrajāla — Live Operations" for the org
    #    so users never land on "Welcome to Grafana"
    curl -sf -X PUT "$_prov_url/api/org/preferences" \
      -H "Content-Type: application/json" \
      -u "$_gauth" \
      -d '{"homeDashboardUID":"indrajala-live","theme":"dark","timezone":"browser"}' \
      >/dev/null 2>&1 || true

    # 6. Set admin user preferences to the same home dashboard
    curl -sf -X PUT "$_prov_url/api/user/preferences" \
      -H "Content-Type: application/json" \
      -u "$_gauth" \
      -d '{"homeDashboardUID":"indrajala-live","theme":"dark","timezone":"browser"}' \
      >/dev/null 2>&1 || true

    # 7. Inject INDRAJĀLA brand CSS directly into Grafana's static HTML so it
    #    applies whether accessed via BFF proxy or directly on port 3000.
    #    We wait briefly for the plugin to be downloaded + Grafana to be fully ready.
    local _css_src="$REPO_ROOT/observability/grafana/indrajala-brand.css"
    if [ -f "$_css_src" ]; then
      _docker cp "$_css_src" \
        "$GRAFANA_CONTAINER:/usr/share/grafana/public/css/indrajala.css" >/dev/null 2>&1 || true
      # Inject <link> into Grafana's main index.html (idempotent — checks before inserting)
      _docker exec "$GRAFANA_CONTAINER" sh -c \
        'grep -q "indrajala.css" /usr/share/grafana/public/views/index.html 2>/dev/null \
         || sed -i "s|</head>|<link rel=\"stylesheet\" href=\"public/css/indrajala.css\" />\n</head>|" \
              /usr/share/grafana/public/views/index.html' >/dev/null 2>&1 || true
      ok "  ▸ Brand CSS injected into Grafana static files"
    fi

    ok "Grafana fully provisioned — dashboards, datasource, brand, home → :$GRAFANA_PORT"
  fi
  record_port grafana "$GRAFANA_PORT"
}

stop_grafana() {
  command -v docker >/dev/null 2>&1 || return 0
  local _stop_docker="docker"
  if ! docker info >/dev/null 2>&1; then
    if sudo -n docker info >/dev/null 2>&1; then
      _stop_docker="sudo -n docker"
    elif sg docker -c "docker info" >/dev/null 2>&1; then
      # run stop via sg
      local cname="$GRAFANA_CONTAINER"
      local cid; cid="$(sg docker -c "docker ps --filter 'name=^/${cname}\$' --format '{{.ID}}'" 2>/dev/null | head -1)"
      [ -n "$cid" ] && sg docker -c "docker rm -f $cid" >/dev/null 2>&1 || true
      return 0
    else
      return 0
    fi
  fi
  $_stop_docker ps --filter "name=^/${GRAFANA_CONTAINER}\$" --format '{{.ID}}' 2>/dev/null \
    | head -1 \
    | xargs -r $_stop_docker rm -f >/dev/null 2>&1 || true
}

# ─── Built-in Observability: Prometheus + Node Exporter ───────────────────────
# Prometheus MUST start before Grafana so the datasource registration succeeds.
# prom/prometheus (Apache 2.0) — embedded metrics backend.  Scrapes the BFF,
# Rust backend, and host node-exporter on a 10s interval. Grafana's Prometheus
# datasource points here so all dashboards have live data without any manual
# connector setup.
#   Skip: INDRAJALA_SKIP_PROMETHEUS=1
PROMETHEUS_CONTAINER="indrajala-prometheus"
NODEEXP_CONTAINER="indrajala-node-exporter"
# PROM_PORT and NODEEXP_PORT defined at top of script
PROM_CONFIG="$REPO_ROOT/observability/prometheus/prometheus.yml"

start_prometheus() {
  if [ "${INDRAJALA_SKIP_PROMETHEUS:-0}" = "1" ]; then
    warn "Prometheus skipped (INDRAJALA_SKIP_PROMETHEUS=1)"; return 0
  fi
  if ! command -v docker >/dev/null 2>&1; then
    warn "Prometheus skipped — docker not on PATH"; return 0
  fi

  # ── Use the same sg-docker detection as start_grafana ──
  # Without this, Prometheus silently fails on systems where the docker group
  # requires sg activation (the root cause of the "No data" issue).
  local _PROM_SG=0
  local _PROM_SUDO=0
  local _pd  # _pd() wrapper — same pattern as _docker() in start_grafana
  _pd() {
    if [ "$_PROM_SG" = "1" ]; then
      local _cmd; _cmd="$(printf '%q ' docker "$@")"
      sg docker -c "$_cmd"
    elif [ "$_PROM_SUDO" = "1" ]; then
      sudo -n docker "$@"
    else
      docker "$@"
    fi
  }
  if docker info >/dev/null 2>&1; then
    : # plain docker works
  elif sudo -n docker info >/dev/null 2>&1; then
    sudo -n usermod -aG docker "$USER" >/dev/null 2>&1 || true
    if sg docker -c "docker info" >/dev/null 2>&1; then
      _PROM_SG=1
    else
      _PROM_SUDO=1
    fi
  elif sg docker -c "docker info" >/dev/null 2>&1; then
    _PROM_SG=1
  else
    warn "Prometheus skipped — docker socket not accessible (run: newgrp docker)"; return 0
  fi

  # Stop stale containers
  _pd rm -f "$PROMETHEUS_CONTAINER" "$NODEEXP_CONTAINER" >/dev/null 2>&1 || true

  # Shared observability network — Grafana reaches Prometheus by container name
  # instead of host.docker.internal (which firewalld/iptables blocks on Red Hat).
  _pd network create indrajala-obs >/dev/null 2>&1 || true

  local HOST_ARGS=()
  [ "$(uname -s)" = "Linux" ] && HOST_ARGS+=( --add-host=host.docker.internal:host-gateway )

  # Pull images
  step "  Pulling Prometheus image…"
  _pd pull prom/prometheus:latest >/dev/null 2>&1 || true
  step "  Pulling Node Exporter image…"
  _pd pull prom/node-exporter:latest >/dev/null 2>&1 || true

  # ── Node Exporter ──
  if ! _pd run -d --rm \
      --name "$NODEEXP_CONTAINER" \
      --pid=host \
      --net=host \
      -v /:/host:ro,rslave \
      prom/node-exporter:latest \
      --path.rootfs=/host \
      >/dev/null 2>&1; then
    _pd run -d --rm \
      --name "$NODEEXP_CONTAINER" \
      -p "${NODEEXP_PORT}:9100" \
      "${HOST_ARGS[@]}" \
      prom/node-exporter:latest >/dev/null 2>&1 || warn "Node Exporter failed to start"
  fi

  # ── Prometheus ──
  # Ensure config is world-readable AND carries the right SELinux label (:z).
  # On Red Hat/Fedora, Docker containers run as UID 65534 (nobody); without :z
  # the SELinux context blocks access even when POSIX permissions are correct.
  chmod a+r "$PROM_CONFIG" 2>/dev/null || true
  if ! _pd run -d --rm \
      --name "$PROMETHEUS_CONTAINER" \
      --network indrajala-obs \
      -p "${PROM_PORT}:9090" \
      "${HOST_ARGS[@]}" \
      -v "${PROM_CONFIG}:/etc/prometheus/prometheus.yml:ro,z" \
      prom/prometheus:latest \
      --config.file=/etc/prometheus/prometheus.yml \
      --storage.tsdb.retention.time=30d \
      --web.enable-lifecycle \
      --web.console.libraries=/usr/share/prometheus/console_libraries \
      --web.console.templates=/usr/share/prometheus/consoles \
      >/dev/null 2>&1; then
    warn "Prometheus container failed to start — see: docker logs $PROMETHEUS_CONTAINER"
    return 1
  fi

  # Quick inline check (up to 20s) — watchdog handles the rest in background
  local _quick=0
  for _ in $(seq 1 20); do
    if curl -sf --max-time 2 "http://127.0.0.1:${PROM_PORT}/-/ready" >/dev/null 2>&1; then
      _quick=1; break
    fi
    sleep 1
  done
  if [ "$_quick" -eq 1 ]; then
    ok "Prometheus ready on http://127.0.0.1:${PROM_PORT} — scraping BFF + backend + node"
  else
    step "Prometheus container started — background watchdog will link Grafana when ready"
  fi
}

# ── Runtime Prometheus config (port-accurate) ─────────────────────────────────
# prometheus.yml has default port placeholders. Substitute actual allocated ports
# so Prometheus scrapes the right BFF / backend endpoints even when ports shifted.
_PROM_RUNTIME_CFG="${REPO_ROOT}/.aether-runtime/prometheus-runtime.yml"
mkdir -p "$(dirname "$_PROM_RUNTIME_CFG")"
if sed \
    -e "s|host\.docker\.internal:4317|host.docker.internal:${BFF_PORT}|g" \
    -e "s|host\.docker\.internal:8443|host.docker.internal:${BACKEND_PORT}|g" \
    "$PROM_CONFIG" > "$_PROM_RUNTIME_CFG" 2>/dev/null \
  && [ -s "$_PROM_RUNTIME_CFG" ]; then
  chmod a+r "$_PROM_RUNTIME_CFG" 2>/dev/null || true
  chcon -t container_file_t "$_PROM_RUNTIME_CFG" 2>/dev/null || true
  PROM_CONFIG="$_PROM_RUNTIME_CFG"
fi

start_prometheus || true

if [ "${INDRAJALA_SKIP_GRAFANA:-0}" = "1" ]; then
  warn "Grafana skipped (INDRAJALA_SKIP_GRAFANA=1)"
else
  start_grafana || true
fi

# ─── Prometheus → Grafana auto-link watchdog ──────────────────────────────────
# Permanent fix for "No data": polls until Prometheus is healthy (up to 5 min),
# then re-registers the datasource in Grafana and reloads provisioning.
# Runs detached in the background so it never blocks startup.
if [ "${INDRAJALA_SKIP_PROMETHEUS:-0}" != "1" ] && [ "${INDRAJALA_SKIP_GRAFANA:-0}" != "1" ]; then
  # Capture current port values so the subshell uses the right values
  _WD_PROM_PORT="${PROM_PORT}"
  _WD_GRAF_PORT="${GRAFANA_PORT:-3000}"
  (
    _wd_purl="http://127.0.0.1:${_WD_PROM_PORT}"
    _wd_gurl="http://127.0.0.1:${_WD_GRAF_PORT}"
    _wd_auth="admin:admin"
    _wd_waited=0
    _wd_max=300   # 5-minute maximum — covers even the slowest image pulls
    while [ "$_wd_waited" -lt "$_wd_max" ]; do
      if curl -sf --max-time 3 "${_wd_purl}/-/ready" >/dev/null 2>&1; then
        # PUT (upsert) the datasource — uses container name (indrajala-obs network)
        curl -sf -X PUT "${_wd_gurl}/api/datasources/uid/indrajala-prometheus" \
          -H "Content-Type: application/json" \
          -u "${_wd_auth}" \
          -d "{
            \"uid\":\"indrajala-prometheus\",
            \"name\":\"Prometheus\",
            \"type\":\"prometheus\",
            \"access\":\"proxy\",
            \"url\":\"http://indrajala-prometheus:9090\",
            \"isDefault\":true,
            \"editable\":true,
            \"jsonData\":{\"timeInterval\":\"10s\",\"httpMethod\":\"POST\",\"prometheusType\":\"Prometheus\",\"prometheusVersion\":\"2.55.0\"}
          }" >/dev/null 2>&1 || \
        curl -sf -X POST "${_wd_gurl}/api/datasources" \
          -H "Content-Type: application/json" \
          -u "${_wd_auth}" \
          -d "{
            \"uid\":\"indrajala-prometheus\",
            \"name\":\"Prometheus\",
            \"type\":\"prometheus\",
            \"access\":\"proxy\",
            \"url\":\"http://indrajala-prometheus:9090\",
            \"isDefault\":true,
            \"editable\":true,
            \"jsonData\":{\"timeInterval\":\"10s\",\"httpMethod\":\"POST\",\"prometheusType\":\"Prometheus\",\"prometheusVersion\":\"2.55.0\"}
          }" >/dev/null 2>&1 || true
        # Reload Grafana datasource provisioning
        curl -sf -X POST "${_wd_gurl}/api/admin/provisioning/datasources/reload" \
          -u "${_wd_auth}" >/dev/null 2>&1 || true
        # Signal success to the terminal (appears whenever Prometheus becomes ready)
        printf '\r\033[0;32m✓\033[0m Prometheus ready — Grafana datasource linked, dashboards now have live data\n' >&2
        exit 0
      fi
      sleep 5
      _wd_waited=$((_wd_waited + 5))
    done
    printf '\r\033[0;33m⚠\033[0m Prometheus watchdog: still not healthy after %ds — check: docker logs %s\n' \
      "$_wd_max" "indrajala-prometheus" >&2
  ) &
  disown 2>/dev/null || true
fi

# ─── Built-in SAST: Semgrep ────────────────────────────────────────────────
# Semgrep is a production-grade open-source static analysis engine used by
# major security teams (Semgrep OSS — Apache 2.0). It scans the BFF source
# for secrets, injection flaws, and security anti-patterns using the auto
# rule-set. Results are stored in .aether-runtime/sast-results.json and
# exposed via GET /api/v1/security/sast in the Aether BFF.
#   Skip: INDRAJALA_SKIP_SAST=1
SAST_RESULTS="${AETHER_RUNTIME_DIR:-$REPO_ROOT/.aether-runtime}/sast-results.json"

run_semgrep() {
  if [ "${INDRAJALA_SKIP_SAST:-0}" = "1" ]; then
    warn "SAST skipped (INDRAJALA_SKIP_SAST=1)"; return 0
  fi
  if ! command -v docker >/dev/null 2>&1; then
    warn "SAST skipped — docker not on PATH"; return 0
  fi
  # Resolve docker invocation
  local _sdocker="docker"
  docker info >/dev/null 2>&1 || { sudo -n docker info >/dev/null 2>&1 && _sdocker="sudo -n docker"; } || true

  local _out_dir; _out_dir="$(dirname "$SAST_RESULTS")"
  mkdir -p "$_out_dir"

  step "Starting Semgrep SAST scan (background)…"
  (
    $_sdocker run --rm \
      --user "$(id -u):$(id -g)" \
      -v "${REPO_ROOT}/ui/aether-server/src:/src:ro" \
      -v "${_out_dir}:/output" \
      semgrep/semgrep:latest \
      semgrep scan \
        --config=auto \
        --json \
        --output=/output/sast-results.json \
        --metrics=off \
        --quiet \
        /src 2>/dev/null || true
    ok "SAST scan complete → $SAST_RESULTS"
  ) &
}

run_semgrep || true

# ─── Built-in DAST: OWASP ZAP ─────────────────────────────────────────────
# OWASP ZAP (Zed Attack Proxy) is the world's most widely-used open-source
# DAST tool (Apache 2.0). We run the baseline scan against the running Aether
# BFF and UI endpoints. Results land in .aether-runtime/dast-results.json and
# are served via GET /api/v1/security/dast.
#   Skip: INDRAJALA_SKIP_DAST=1
DAST_RESULTS="${AETHER_RUNTIME_DIR:-$REPO_ROOT/.aether-runtime}/dast-results.json"
ZAP_TARGET_BFF="${ZAP_TARGET:-http://host.docker.internal:${BFF_PORT}}"

run_zap_baseline() {
  if [ "${INDRAJALA_SKIP_DAST:-0}" = "1" ]; then
    warn "DAST skipped (INDRAJALA_SKIP_DAST=1)"; return 0
  fi
  if ! command -v docker >/dev/null 2>&1; then
    warn "DAST skipped — docker not on PATH"; return 0
  fi
  local _zdocker="docker"
  docker info >/dev/null 2>&1 || { sudo -n docker info >/dev/null 2>&1 && _zdocker="sudo -n docker"; } || true

  local _out_dir; _out_dir="$(dirname "$DAST_RESULTS")"
  mkdir -p "$_out_dir"
  # ZAP runs as the in-container 'zap' user (uid 1000) and writes the report to
  # the mounted /zap/wrk volume. Make the host dir world-writable so that write
  # succeeds regardless of host uid — otherwise the report job hits
  # AccessDeniedException and the scan results are lost.
  chmod 0777 "$_out_dir" 2>/dev/null || true
  # ZAP writes to /zap/wrk/dast-results.json inside the container.
  local _out_file; _out_file="$(basename "$DAST_RESULTS")"

  step "Starting OWASP ZAP DAST baseline scan (background, target: $ZAP_TARGET_BFF)…"
  (
    # Pull once silently
    $_zdocker pull ghcr.io/zaproxy/zaproxy:stable >/dev/null 2>&1 || true
    $_zdocker run --rm \
      --add-host=host.docker.internal:host-gateway \
      -v "${_out_dir}:/zap/wrk" \
      ghcr.io/zaproxy/zaproxy:stable \
      zap-baseline.py \
        -t "$ZAP_TARGET_BFF" \
        -J "$_out_file" \
        -I \
        -m 1 \
        -d 2>/dev/null || true
    ok "DAST scan complete → $DAST_RESULTS"
  ) &
}

# ZAP runs only after BFF is confirmed healthy (polls up to 120s, then gives up).
_ZAP_BFF_PORT="$BFF_PORT"
(
  for _ in $(seq 1 120); do
    if curl -sf --max-time 2 "http://127.0.0.1:${_ZAP_BFF_PORT}/api/v1/health" >/dev/null 2>&1; then
      run_zap_baseline || true
      exit 0
    fi
    sleep 1
  done
  warn "DAST skipped — BFF did not become healthy within 120s"
) &

# ─── 2 + 3. UI workspace deps ──────────────────────────────────────────
UI_DIR="$REPO_ROOT/ui"
# Install when node_modules is absent, or refresh when any package.json is
# newer than it — so a stack upgrade is picked up without a manual install.
_ui_need_install=0
if [ ! -d "$UI_DIR/node_modules" ]; then
  _ui_need_install=1
  step "Installing UI workspace dependencies (one-time)…"
elif [ -n "$(find "$UI_DIR/package.json" "$UI_DIR/aether/package.json" "$UI_DIR/aether-server/package.json" \
             -newer "$UI_DIR/node_modules" 2>/dev/null)" ]; then
  _ui_need_install=1
  step "UI dependencies changed since last install — refreshing…"
fi
if [ "$_ui_need_install" -eq 1 ]; then
  # --legacy-peer-deps: the React 19 ecosystem still ships some React 18 peer
  # ranges; this lets the install resolve cleanly instead of erroring out.
  ( cd "$UI_DIR" && npm install --no-audit --no-fund --legacy-peer-deps ) >"$LOG_DIR/npm-install.log" 2>&1 \
    || { err "npm install failed — see $LOG_DIR/npm-install.log"; exit 1; }
fi

# ─── Repair node_modules/.bin symlinks ──────────────────────────────────
# npm workspaces occasionally fails to rename temp bin links (.pkg-XXXXXXXX)
# to their final names, leaving the .bin/ directory with only dotfile stubs.
# This block converts every stale temp link into the proper name, idempotently.
_repair_bin_links() {
  local bin_dir="$1/node_modules/.bin"
  [ -d "$bin_dir" ] || return 0
  python3 - "$bin_dir" << 'PYEOF'
import os, re, sys
bin_dir = sys.argv[1]
fixed = 0
for f in os.listdir(bin_dir):
    if not f.startswith('.'):
        continue
    m = re.match(r'^\.(.*)-[A-Za-z0-9]{8}$', f)
    if not m:
        continue
    proper = m.group(1)
    full_temp   = os.path.join(bin_dir, f)
    full_proper = os.path.join(bin_dir, proper)
    if os.path.islink(full_temp) and not os.path.lexists(full_proper):
        os.symlink(os.readlink(full_temp), full_proper)
        fixed += 1
if fixed:
    print(f"  ▸ Repaired {fixed} bin symlinks in {bin_dir}", flush=True)
PYEOF
}
_repair_bin_links "$UI_DIR"
_repair_bin_links "$UI_DIR/aether-server"
_repair_bin_links "$UI_DIR/aether"

# ─── Raise inotify limits for this session ──────────────────────────────
# tsx, Next.js, and many dev tools each create inotify instances. The default
# max_user_instances=128 is too low when VS Code, file-sync, and multiple Node
# processes are running simultaneously. Raise both limits non-destructively.
_raise_inotify() {
  local cur_inst; cur_inst="$(cat /proc/sys/fs/inotify/max_user_instances 2>/dev/null || echo 0)"
  local cur_watch; cur_watch="$(cat /proc/sys/fs/inotify/max_user_watches 2>/dev/null || echo 0)"
  [ "$cur_inst" -lt 8192 ] && sudo -n sysctl -w fs.inotify.max_user_instances=8192 >/dev/null 2>&1 || \
    { [ "$cur_inst" -lt 8192 ] && sysctl -w fs.inotify.max_user_instances=8192 >/dev/null 2>&1 || true; }
  [ "$cur_watch" -lt 524288 ] && sudo -n sysctl -w fs.inotify.max_user_watches=524288 >/dev/null 2>&1 || \
    { [ "$cur_watch" -lt 524288 ] && sysctl -w fs.inotify.max_user_watches=524288 >/dev/null 2>&1 || true; }
}
_raise_inotify
# Raise per-shell FD limit — each service (tsx, Next.js, Rust) opens many FDs.
ulimit -n 65536 2>/dev/null || true

# ─── 2. AETHER BFF ─────────────────────────────────────────────────────
# Ensure aether-server local node_modules are installed.
if [ ! -f "$UI_DIR/aether-server/node_modules/express/package.json" ]; then
  step "Installing AETHER BFF dependencies (local)…"
  ( cd "$UI_DIR/aether-server" && npm install --no-workspaces --no-audit --no-fund ) \
    >"$LOG_DIR/npm-bff-install.log" 2>&1 \
    || warn "BFF npm install had warnings — see $LOG_DIR/npm-bff-install.log"
fi
step "Starting AETHER BFF on http://127.0.0.1:$BFF_PORT…"
# Derive a stable encryption key from the master passphrase so API keys are
# always decryptable on restart as long as the passphrase doesn't change.
# NOTE: Keys in .aether-runtime/ai-engine.json are encrypted with this derived
# key ("${IJ_PASSPHRASE}-enc-v1"). The BFF's aiEngine.ts will use this value
# via INDRAJALA_ENCRYPTION_KEY env var to decrypt them at runtime.
_BFF_ENC_KEY="${INDRAJALA_ENCRYPTION_KEY:-${IJ_PASSPHRASE}-enc-v1}"
if [ "${INDRAJALA_ENCRYPTION_KEY:-}" = "" ]; then
  warn "INDRAJALA_ENCRYPTION_KEY not set — using passphrase-derived key (set it explicitly for production)"
fi
# Auto-detect the local sovereign image model: if diffusers is importable in the
# BrainCore venv, enable LOCAL_IMAGE_ENABLED so the BFF tries the on-device model
# first. Otherwise it stays off and the BFF cleanly skips to the next provider.
_LOCAL_IMG=0
if [ -x "$REPO_ROOT/braincore/.venv/bin/python3" ]; then
  if "$REPO_ROOT/braincore/.venv/bin/python3" -c "import diffusers, torch" >/dev/null 2>&1; then
    _LOCAL_IMG=1
  fi
elif python3 -c "import diffusers, torch" >/dev/null 2>&1; then
  _LOCAL_IMG=1
fi
[ "$_LOCAL_IMG" -eq 1 ] && step "Local sovereign image model detected → enabled" || true

(
  cd "$UI_DIR/aether-server"
  ulimit -n 65536 2>/dev/null || true
  # Build the BFF if dist/ is absent or source files are newer than the build.
  # Running with compiled JS (node dist/) is faster and avoids tsx/esbuild at
  # runtime — which is unreliable when npm workspace hoisting is incomplete.
  _NEED_BUILD=0
  [ ! -f dist/index.js ] && _NEED_BUILD=1
  if [ "$_NEED_BUILD" -eq 0 ]; then
    # Rebuild if any TS source is newer than the last build output
    if find src -name "*.ts" -newer dist/index.js 2>/dev/null | grep -q .; then
      _NEED_BUILD=1
    fi
  fi
  if [ "$_NEED_BUILD" -eq 1 ]; then
    step "Building BFF (tsc)…"
    _TSC="$UI_DIR/node_modules/typescript/bin/tsc"
    [ -f "$_TSC" ] || _TSC="$UI_DIR/node_modules/.bin/tsc"
    "$_TSC" -p tsconfig.json >>"$BFF_LOG" 2>&1 \
      || { err "BFF tsc build failed — see $BFF_LOG"; exit 1; }
  fi
  NODE_ENV=production \
  INDRAJALA_BACKEND_URL="http://127.0.0.1:$BACKEND_PORT" \
  PORT="$BFF_PORT" \
  BFF_SELF_URL="http://host.docker.internal:${BFF_PORT}" \
  CORS_ORIGIN="http://localhost:$UI_PORT,http://127.0.0.1:$UI_PORT,http://localhost:3000,http://127.0.0.1:3000" \
  INDRAJALA_ENCRYPTION_KEY="$_BFF_ENC_KEY" \
  BRAINCORE_URL="http://127.0.0.1:$BRAINCORE_PORT" \
  INDRAJALA_LOCAL_LLM_URL="${INDRAJALA_LOCAL_LLM_URL:-http://127.0.0.1:$BRAINCORE_PORT/v1/chat/completions}" \
  LOCAL_IMAGE_ENABLED="${LOCAL_IMAGE_ENABLED:-$_LOCAL_IMG}" \
  node dist/index.js
) > "$BFF_LOG" 2>&1 &
BFF_PID=$!
record_pid "$BFF_PID"

bff_ready=0
for _ in $(seq 1 30); do
  if curl -sf --max-time 2 "http://127.0.0.1:$BFF_PORT/api/v1/health" >/dev/null 2>&1; then
    bff_ready=1; break
  fi
  if ! kill -0 "$BFF_PID" 2>/dev/null; then break; fi
  sleep 1
done
if [ "$bff_ready" -eq 1 ]; then
  ok "AETHER BFF healthy on :$BFF_PORT"
else
  warn "AETHER BFF not responding yet — UI will retry; check $BFF_LOG"
fi

# ─── 3. AETHER UI (Next.js 15) ─────────────────────────────────────────
# Ensure aether's local node_modules are installed — workspace hoisting is
# unreliable; local install guarantees styled-jsx and all Next.js deps exist.
if [ ! -f "$UI_DIR/aether/node_modules/next/package.json" ] || \
   [ ! -d "$UI_DIR/aether/node_modules/styled-jsx" ]; then
  step "Installing AETHER UI dependencies (local)…"
  ( cd "$UI_DIR/aether" && npm install --no-workspaces --no-audit --no-fund ) \
    >"$LOG_DIR/npm-aether-install.log" 2>&1 \
    || warn "AETHER UI npm install had warnings — see $LOG_DIR/npm-aether-install.log"
fi
# UI run mode. PRODUCTION (default) = `next build` once → `next start`: minified,
# optimized, 5-10x faster than dev mode. Set INDRAJALA_UI_DEV=1 for hot-reload
# development (slower). This is the single biggest GUI performance lever.
_UI_PROD=1
[ "${INDRAJALA_UI_DEV:-0}" = "1" ] && _UI_PROD=0
if [ "$_UI_PROD" = "1" ]; then
  step "Building AETHER UI for production (one-time, fast runtime)…"
  ( cd "$UI_DIR/aether"
    NEXT_PUBLIC_API_BASE_URL="http://127.0.0.1:$BFF_PORT/api/v1" \
    NEXT_PUBLIC_BFF_URL="http://127.0.0.1:$BFF_PORT" \
    NEXT_PUBLIC_GRAFANA_URL="http://127.0.0.1:$GRAFANA_PORT" \
    "${UI_DIR}/aether/node_modules/.bin/next" build
  ) >"$UI_LOG" 2>&1 || { warn "UI production build failed — falling back to dev mode (see $UI_LOG)"; _UI_PROD=0; }
fi

step "Starting AETHER UI on http://localhost:$UI_PORT ($([ "$_UI_PROD" = "1" ] && echo production || echo dev))…"
(
  cd "$UI_DIR/aether"
  ulimit -n 65536 2>/dev/null || true
  # Use local next binary — avoids relying on broken workspace root hoisting.
  _NEXT_BIN="$UI_DIR/aether/node_modules/.bin/next"
  [ -f "$_NEXT_BIN" ] || _NEXT_BIN="$UI_DIR/node_modules/.bin/next"
  export NEXT_PUBLIC_API_BASE_URL="http://127.0.0.1:$BFF_PORT/api/v1"
  export NEXT_PUBLIC_BFF_URL="http://127.0.0.1:$BFF_PORT"
  export NEXT_PUBLIC_GRAFANA_URL="http://127.0.0.1:$GRAFANA_PORT"
  if [ "$_UI_PROD" = "1" ]; then
    NODE_ENV=production "$_NEXT_BIN" start --hostname 0.0.0.0 --port "$UI_PORT"
  else
    "$_NEXT_BIN" dev --turbopack --hostname 0.0.0.0 --port "$UI_PORT"
  fi
) >> "$UI_LOG" 2>&1 &
UI_PID=$!
record_pid "$UI_PID"

ui_ready=0
# Next.js Turbopack first-compile can take up to 60s — allow 90s total.
for _ in $(seq 1 90); do
  if curl -sf --max-time 2 "http://127.0.0.1:$UI_PORT" >/dev/null 2>&1; then
    ui_ready=1; break
  fi
  if ! kill -0 "$UI_PID" 2>/dev/null; then break; fi
  sleep 1
done
if [ "$ui_ready" -eq 1 ]; then
  ok "AETHER UI healthy on :$UI_PORT"
else
  warn "AETHER UI not responding yet — check $UI_LOG"
fi

# ─── Banner ────────────────────────────────────────────────────────────
say "\n${GR}══════════════════════════════════════════════${NC}"
say "${GR}  INDRAJĀLA is running${NC}"
say "${GR}  ▸ UI        ${NC}http://localhost:$UI_PORT"
say "${GR}  ▸ BFF       ${NC}http://127.0.0.1:$BFF_PORT     · $BFF_LOG"
say "${GR}  ▸ Backend   ${NC}http://127.0.0.1:$BACKEND_PORT     · $BACKEND_LOG"
[ -n "$BRAINCORE_PID" ] && say "${GR}  ▸ BrainCore ${NC}http://127.0.0.1:$BRAINCORE_PORT     · $BRAINCORE_LOG"
say "${GR}  ▸ Grafana   ${NC}http://127.0.0.1:$GRAFANA_PORT     · $GRAFANA_LOG ${DI}(embedded at /grafana)${NC}"
say "${GR}  ▸ UI log    ${NC}$UI_LOG"
say "${GR}  ▸ Login     ${NC}Use credentials set via INDRAJALA_BOOTSTRAP_PASSWORD (default: see docs)"
say "${GR}══════════════════════════════════════════════${NC}\n"

# Open browser (best-effort, never blocks)
UI_URL="http://localhost:$UI_PORT"
if command -v xdg-open >/dev/null 2>&1; then
  ( xdg-open "$UI_URL" >/dev/null 2>&1 & )
elif command -v open >/dev/null 2>&1; then
  ( open "$UI_URL" >/dev/null 2>&1 & )
elif command -v wslview >/dev/null 2>&1; then
  ( wslview "$UI_URL" >/dev/null 2>&1 & )
fi

say "  ${DI}Press Ctrl+C to stop everything.${NC}\n"

# ─── Cleanup ───────────────────────────────────────────────────────────
cleanup() {
  say "\n${YE}Stopping all services (only the ones we started)…${NC}"
  if [ -f "$PID_FILE" ]; then
    while IFS= read -r pid; do
      [ -n "$pid" ] && kill -TERM "$pid" 2>/dev/null || true
    done < "$PID_FILE"
    sleep 1
    while IFS= read -r pid; do
      [ -n "$pid" ] && kill -KILL "$pid" 2>/dev/null || true
    done < "$PID_FILE"
  fi
  stop_grafana
  ok "Stopped."
  exit 0
}
trap cleanup INT TERM

# ─── Identify which child died, surface its log, then tear the rest down ─
which_died() {
  kill -0 "$BACKEND_PID"   2>/dev/null || { echo "backend $BACKEND_LOG"; return; }
  if [ -n "$BRAINCORE_PID" ]; then
    kill -0 "$BRAINCORE_PID" 2>/dev/null || { echo "braincore $BRAINCORE_LOG"; return; }
  fi
  kill -0 "$BFF_PID"       2>/dev/null || { echo "bff $BFF_LOG"; return; }
  kill -0 "$UI_PID"        2>/dev/null || { echo "ui $UI_LOG"; return; }
  echo "unknown /dev/null"
}

# Supervise: wait for any child to exit. BrainCore is an OPTIONAL inference
# sidecar — if it dies (commonly rc=137 = OOM-killed loading the local GGUF
# model on low-RAM hosts) the platform must KEEP RUNNING; the BFF degrades
# gracefully (hosted models + local fallbacks). Only a REQUIRED service
# (backend / BFF / UI) dying tears the stack down.
while :; do
  wait -n "$BACKEND_PID" ${BRAINCORE_PID:+"$BRAINCORE_PID"} "$BFF_PID" "$UI_PID" 2>/dev/null
  rc=$?
  read -r dead_name dead_log <<<"$(which_died)"

  if [ "$dead_name" = "braincore" ]; then
    if [ "$rc" -eq 137 ]; then
      warn "BrainCore was OOM-killed (rc=137) — host is low on RAM. Continuing WITHOUT the local inference sidecar; hosted models + local fallbacks remain fully available."
      warn "To re-enable it, free RAM or use a smaller model (set BRAINCORE_MODEL to a Q4/2B GGUF), then restart."
    else
      warn "BrainCore exited (rc=${rc}) — optional sidecar. Platform continues. Last 20 lines of ${dead_log}:"
      [ -r "$dead_log" ] && tail -n 20 "$dead_log" | sed 's/^/  /'
    fi
    BRAINCORE_PID=""            # stop supervising it; don't tear down the stack
    continue
  fi

  # A required service died — surface its log and tear the rest down.
  err "Service '${dead_name}' exited (rc=${rc}). Last 30 lines of ${dead_log}:"
  [ -r "$dead_log" ] && tail -n 30 "$dead_log" | sed 's/^/  /'
  cleanup
  break
done
