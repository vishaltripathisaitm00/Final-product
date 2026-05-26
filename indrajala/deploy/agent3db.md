## User

Set up database and startup for `/home/vistripa/Documents/product-development/indrajala`.

## TASK 1: Check if SQLite DB has tables (migrations)

Run:
```bash
sqlite3 /var/lib/indrajala/indrajala.db ".tables" 2>/dev/null | head -5 || echo "no tables yet"
```

## TASK 2: Run migrations if tables don't exist

Check what migration files exist:
```bash
ls /home/vistripa/Documents/product-development/indrajala/migrations/
```

Check if the backend auto-runs migrations on startup by reading:
```bash
grep -n "migrate\|CREATE TABLE\|sqlx" /home/vistripa/Documents/product-development/indrajala/crates/web/src/state.rs | head -20
```

Also check:
```bash
grep -rn "migrate\|sqlx::migrate" /home/vistripa/Documents/product-development/indrajala/crates/ --include="*.rs" | head -10
```

If migrations are embedded via `sqlx::migrate!()`, they run automatically on startup. Report what you find.

## TASK 3: Create a comprehensive startup script

Create `/home/vistripa/Documents/product-development/indrajala/start-dev.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail

# INDRAJĀLA — Development Start Script
# Usage: ./start-dev.sh

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONFIG="$SCRIPT_DIR/config.yaml"
BINARY="$SCRIPT_DIR/target/release/indrajala"
UI_DIR="$SCRIPT_DIR/indrajala-ui"
LOG_FILE="/tmp/indrajala-backend.log"
PID_FILE="/tmp/indrajala.pid"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${CYAN}  _____ _   _ ____  ____      _      _   _    _     _    ${NC}"
echo -e "${CYAN} |_   _| \ | |  _ \|  _ \    / \    | | / \  | |   / \   ${NC}"
echo -e "${CYAN}   | | |  \| | | | | |_) |  / _ \   | |/ _ \ | |  / _ \  ${NC}"
echo -e "${CYAN}   | | | |\  | |_| |  _ <  / ___ \  | / ___ \| |_/ ___ \ ${NC}"
echo -e "${CYAN}   |_| |_| \_|____/|_| \_\/_/   \_\ |_/_/   \_\__/_/   \_\ ${NC}"
echo ""
echo -e "${CYAN}INDRAJĀLA — Autonomous Infrastructure Platform${NC}"
echo ""

# ── Kill existing backend ─────────────────────────────────────────────────────
if [ -f "$PID_FILE" ]; then
    OLD_PID=$(cat "$PID_FILE" 2>/dev/null || echo "")
    if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
        echo -e "${YELLOW}Stopping existing backend (PID $OLD_PID)...${NC}"
        kill "$OLD_PID" 2>/dev/null || true
        sleep 1
    fi
    rm -f "$PID_FILE"
fi

# ── Check binary ──────────────────────────────────────────────────────────────
if [ ! -f "$BINARY" ]; then
    echo -e "${YELLOW}Binary not found. Building...${NC}"
    cd "$SCRIPT_DIR"
    cargo build --release --bin indrajala
fi

# ── Check config ──────────────────────────────────────────────────────────────
if [ ! -f "$CONFIG" ]; then
    echo -e "${RED}Error: config.yaml not found at $CONFIG${NC}"
    exit 1
fi

# ── Ensure data directories ───────────────────────────────────────────────────
mkdir -p /var/lib/indrajala/lmdb /var/log/indrajala 2>/dev/null || true

# ── Start backend ─────────────────────────────────────────────────────────────
echo -e "${GREEN}Starting INDRAJĀLA backend on port 8443...${NC}"
INDRAJALA_CONFIG="$CONFIG" "$BINARY" serve --headless --port 8443 > "$LOG_FILE" 2>&1 &
BACKEND_PID=$!
echo $BACKEND_PID > "$PID_FILE"

# ── Wait for health ───────────────────────────────────────────────────────────
echo -n "Waiting for backend"
for i in $(seq 1 15); do
    sleep 1
    echo -n "."
    if curl -sf --max-time 2 http://127.0.0.1:8443/health > /dev/null 2>&1; then
        echo ""
        echo -e "${GREEN}✓ Backend healthy at http://127.0.0.1:8443${NC}"
        break
    fi
    if [ "$i" -eq 15 ]; then
        echo ""
        echo -e "${RED}✗ Backend failed to start. Check $LOG_FILE${NC}"
        cat "$LOG_FILE" | tail -10
        exit 1
    fi
done

# ── Start Next.js frontend ────────────────────────────────────────────────────
echo -e "${GREEN}Starting INDRAJĀLA UI on port 3000...${NC}"
cd "$UI_DIR"
NEXT_PUBLIC_INDRAJALA_API_URL=http://127.0.0.1:8443 npm run dev &
UI_PID=$!

echo ""
echo -e "${GREEN}════════════════════════════════════════════${NC}"
echo -e "${GREEN}  INDRAJĀLA is running!${NC}"
echo -e "${GREEN}  UI:      http://localhost:3000${NC}"
echo -e "${GREEN}  Backend: http://127.0.0.1:8443${NC}"
echo -e "${GREEN}  Health:  http://127.0.0.1:8443/health${NC}"
echo -e "${GREEN}  Logs:    $LOG_FILE${NC}"
echo -e "${GREEN}════════════════════════════════════════════${NC}"
echo ""
echo "Press Ctrl+C to stop all services."

# ── Trap Ctrl+C ───────────────────────────────────────────────────────────────
trap 'echo ""; echo "Stopping..."; kill $BACKEND_PID $UI_PID 2>/dev/null; rm -f "$PID_FILE"; exit 0' INT TERM

wait
```

Make it executable:
```bash
chmod +x /home/vistripa/Documents/product-development/indrajala/start-dev.sh
```

## TASK 4: Create a stop script

Create `/home/vistripa/Documents/product-development/indrajala/stop-dev.sh`:
```bash
#!/usr/bin/env bash
PID_FILE="/tmp/indrajala.pid"
if [ -f "$PID_FILE" ]; then
    PID=$(cat "$PID_FILE")
    kill "$PID" 2>/dev/null && echo "Backend stopped (PID $PID)" || echo "Backend was not running"
    rm -f "$PID_FILE"
else
    # Kill by name
    pkill -f "indrajala serve" 2>/dev/null && echo "Backend stopped" || echo "Backend was not running"
fi
# Kill frontend
pkill -f "next dev" 2>/dev/null || true
echo "All services stopped."
```

```bash
chmod +x /home/vistripa/Documents/product-development/indrajala/stop-dev.sh
```

## TASK 5: Update indrajala-ui .env.local to use the running backend

```bash
cat > /home/vistripa/Documents/product-development/indrajala/indrajala-ui/.env.local << 'ENVEOF'
# INDRAJĀLA Backend API — running on localhost:8443
NEXT_PUBLIC_INDRAJALA_API_URL=http://127.0.0.1:8443

# NextAuth
AUTH_SECRET=indrajala-ui-dev-secret-change-in-production
NEXTAUTH_SECRET=indrajala-ui-dev-secret-change-in-production
NEXTAUTH_URL=http://localhost:3000
ENVEOF
echo "env written"
```

## TASK 6: Verify DB has tables

```bash
sqlite3 /var/lib/indrajala/indrajala.db ".tables" 2>/dev/null && echo "tables present" || echo "DB empty"
```

## TASK 7: Test all critical endpoints

```bash
curl -s http://127.0.0.1:8443/health | python3 -m json.tool 2>/dev/null || curl -s http://127.0.0.1:8443/health
curl -s http://127.0.0.1:8443/api/v1/platforms
curl -s http://127.0.0.1:8443/api/v1/events | head -100
curl -s http://127.0.0.1:8443/api/v1/metrics/runtime
curl -s http://127.0.0.1:8443/api/v1/predict/all
curl -s http://127.0.0.1:8443/api/v1/oracle/status
curl -s http://127.0.0.1:8443/api/v1/workspaces
```

Report all outputs.


## Assistant

<thinking>
Let me work through each task systematically. Let me start by running the commands to check the current state of things.
</thinking>

Let me work through all tasks systematically, starting with parallel checks.

**Tool Call: sqlite3 /var/lib/indrajala/indrajala.db ".tables" 2>/dev/null | head -5 || echo "no tables yet"**
Status: Completed

Terminal:
```
audit_log             failed_auth_attempts  schema_version
auth_sessions         platform_config




```


**Tool Call: ls /home/vistripa/Documents/product-development/indrajala/migrations/ 2>/dev/null || echo "no migrations dir"**
Status: Completed

Terminal:
```
0001_initial.sql			   0005_scim_provisioning.sql
0002_approval_workflow.sql		   0006_sla_cost_tracking.sql
0003_gitops_terraform_ansible.sql	   0007_secrets_rotation_plugins.sql
0004_connectors_webhooks_integrations.sql  0008_cloud_finops.sql


```


