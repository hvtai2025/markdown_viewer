#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "Stopping existing server.js process (if any)..."
pkill -f "node server.js" || true

echo "Clearing cached HTML output..."
rm -f "$SCRIPT_DIR"/output/*.html

echo "Starting server.js..."
node server.js
