#!/bin/bash
set -e

PROJECT_DIR="/home/vistripa/Documents/product-development/indrajala"
cd "$PROJECT_DIR"

echo "🚀 Starting INDRAJĀLA Backend..."
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# Load environment variables from .env.backend
if [ -f .env.backend ]; then
    echo "✓ Loading environment from .env.backend"
    export $(cat .env.backend | grep -v '^#' | xargs)
else
    echo "⚠ .env.backend not found. Create it with:"
    echo "  cp .env.backend.example .env.backend"
    exit 1
fi

# Build the project in release mode
echo ""
echo "📦 Building backend (this may take 2-5 minutes)..."
cargo build --release -p indrajala-cli --bin indrajala 2>&1 | grep -E "(Compiling|Finished|error)" || true

if [ $? -ne 0 ]; then
    echo "❌ Build failed. Check errors above."
    exit 1
fi

echo ""
echo "✓ Build successful!"
echo ""
echo "🎯 Starting server on http://localhost:8080"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "Available endpoints:"
echo "  • API:      http://localhost:8080/api/v1/"
echo "  • Frontend: http://localhost:5173 (Vite dev server)"
echo "  • Settings: http://localhost:5173/settings"
echo ""
echo "Press Ctrl+C to stop the server"
echo ""

# Run the backend
./target/release/indrajala
