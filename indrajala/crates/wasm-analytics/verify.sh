#!/bin/bash
set -e

WASM_DIR="$(cd "$(dirname "$0")" && pwd)"
RELEASE_DIR="$WASM_DIR/target/wasm32-unknown-unknown/release"

echo "Verifying INDRAJĀLA WASM Analytics..."

if [ ! -f "$RELEASE_DIR/indrajala_wasm_analytics.wasm" ]; then
    echo "ERROR: WASM file not found at $RELEASE_DIR/indrajala_wasm_analytics.wasm"
    echo "Run ./build.sh first"
    exit 1
fi

WASM_SIZE=$(stat -c%s "$RELEASE_DIR/indrajala_wasm_analytics.wasm" 2>/dev/null || stat -f%z "$RELEASE_DIR/indrajala_wasm_analytics.wasm" 2>/dev/null)
WASM_KB=$(($WASM_SIZE / 1024))

echo "WASM size: ${WASM_KB}KB"

if [ $WASM_KB -gt 400 ]; then
    echo "WARNING: WASM exceeds 400KB target (got ${WASM_KB}KB)"
else
    echo "OK: WASM size within target (< 400KB)"
fi

if command -v wasm-validate &> /dev/null; then
    echo "Validating WASM format..."
    wasm-validate "$RELEASE_DIR/indrajala_wasm_analytics.wasm"
    echo "OK: WASM is valid"
else
    echo "Note: wasm-validate not found, skipping validation"
fi

if command -v wasm2wat &> /dev/null; then
    echo "Checking exports..."
    EXPORTS=$(wasm2wat "$RELEASE_DIR/indrajala_wasm_analytics.wasm" | grep "(export" | head -20)
    echo "Top exports:"
    echo "$EXPORTS"
else
    echo "Note: wasm2wat not found, skipping export check"
fi

if [ -f "$RELEASE_DIR/indrajala_wasm_analytics.js" ]; then
    JS_SIZE=$(stat -c%s "$RELEASE_DIR/indrajala_wasm_analytics.js" 2>/dev/null || stat -f%z "$RELEASE_DIR/indrajala_wasm_analytics.js" 2>/dev/null)
    echo "JS bindings: $(($JS_SIZE / 1024))KB"
    echo "OK: JS bindings found"
else
    echo "WARNING: JS bindings not found"
fi

echo ""
echo "Verification complete!"
echo "Target: <300KB optimized"
echo "Current: ${WASM_KB}KB"
