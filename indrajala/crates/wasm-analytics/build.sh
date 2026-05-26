#!/bin/bash
set -e

WASM_DIR="$(cd "$(dirname "$0")" && pwd)"
TARGET="wasm32-unknown-unknown"
RELEASE_DIR="$WASM_DIR/target/$TARGET/release"

echo "Building INDRAJĀLA WASM Analytics Module..."

if ! rustup target list --installed | grep -q "$TARGET"; then
    echo "Installing $TARGET target..."
    rustup target add "$TARGET"
fi

rm -rf "$RELEASE_DIR"

echo "Compiling with size optimizations..."
RUSTFLAGS="-C opt-level=z -C lto=fat -C codegen-units=1 -C strip=symbols" \
cargo build --target "$TARGET" --release

if command -v wasm-bindgen &> /dev/null; then
    echo "Generating JS bindings..."
    wasm-bindgen "$RELEASE_DIR/indrajala_wasm_analytics.wasm" \
        --out-dir "$RELEASE_DIR" \
        --target web \
        --no-typescript \
        --remove-name-section \
        --remove-producers-section
else
    echo "wasm-bindgen not found, installing..."
    cargo install wasm-bindgen-cli
    wasm-bindgen "$RELEASE_DIR/indrajala_wasm_analytics.wasm" \
        --out-dir "$RELEASE_DIR" \
        --target web \
        --no-typescript \
        --remove-name-section \
        --remove-producers-section
fi

if command -v wasm-opt &> /dev/null; then
    echo "Optimizing with wasm-opt..."
    wasm-opt "$RELEASE_DIR/indrajala_wasm_analytics_bg.wasm" \
        -O4 \
        --dce \
        --strip-debug \
        --strip-producers \
        -o "$RELEASE_DIR/indrajala_wasm_analytics.wasm"
    mv "$RELEASE_DIR/indrajala_wasm_analytics.wasm" "$RELEASE_DIR/indrajala_wasm_analytics_bg.wasm"
fi

cp "$RELEASE_DIR/indrajala_wasm_analytics_bg.wasm" "$RELEASE_DIR/indrajala_wasm_analytics.wasm"
cp "$RELEASE_DIR/indrajala_wasm_analytics.js" "$RELEASE_DIR/analytics.js"

WASM_SIZE=$(stat -c%s "$RELEASE_DIR/indrajala_wasm_analytics.wasm" 2>/dev/null || stat -f%z "$RELEASE_DIR/indrajala_wasm_analytics.wasm" 2>/dev/null)
JS_SIZE=$(stat -c%s "$RELEASE_DIR/indrajala_wasm_analytics.js" 2>/dev/null || stat -f%z "$RELEASE_DIR/indrajala_wasm_analytics.js" 2>/dev/null)

echo ""
echo "Build complete!"
echo "WASM size: $(($WASM_SIZE / 1024)) KB"
echo "JS size: $(($JS_SIZE / 1024)) KB"
echo ""
echo "Files:"
echo "  - $RELEASE_DIR/indrajala_wasm_analytics.wasm"
echo "  - $RELEASE_DIR/indrajala_wasm_analytics.js"
echo "  - $RELEASE_DIR/analytics.js"
