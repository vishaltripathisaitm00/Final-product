#!/bin/sh
#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

set -e

echo "[Nginx Init] Waiting for upstream services to be ready..."

# Wait for web-ng service
if wait-for-port --host web-ng --port 4000 --attempts 30 --interval 2s --quiet; then
    echo "[Nginx Init] Web-NG service is ready on port 4000"
else
    echo "[Nginx Init] ERROR: Timed out waiting for web-ng service on port 4000" >&2
    exit 1
fi

echo "[Nginx Init] All upstream services are ready!"
