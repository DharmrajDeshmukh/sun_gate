#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "=================================================="
echo "  sun_gate - One-Time Friend Setup (macOS/Linux)"
echo "=================================================="
echo ""

# 1. Check Node.js (v18+ required; v22.5+ recommended for local SQLite fallback)
if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js is NOT installed."
  echo "Download and install Node.js LTS from: https://nodejs.org/"
  exit 1
fi

NODE_VER="$(node -v)"
NODE_MAJOR="$(echo "$NODE_VER" | sed 's/^v//' | cut -d. -f1)"
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "[ERROR] Node.js v18+ is required (found $NODE_VER)."
  echo "Please upgrade from: https://nodejs.org/"
  exit 1
fi
echo "[OK] Node.js found: $NODE_VER"

# 2. Ensure .env exists
if [ ! -f ".env" ]; then
  if [ -f ".env.example" ]; then
    cp ".env.example" ".env"
    echo ""
    echo "[ACTION NEEDED] Created .env from .env.example!"
    echo "Open .env and paste the shared Supabase keys sent by your group admin:"
    echo "  VITE_APP_MODE=shared"
    echo "  VITE_SUPABASE_URL=..."
    echo "  VITE_SUPABASE_ANON_KEY=..."
    echo ""
  else
    echo "[WARNING] .env.example not found. Please create .env manually."
  fi
else
  echo "[OK] .env file already exists."
fi

# 3. Install dependencies once
echo ""
echo "Installing dependencies (one time only)..."
npm install

echo ""
echo "=================================================="
echo "  Setup Complete!"
echo "=================================================="
echo "1. Make sure your .env file has the shared Supabase keys."
echo "2. Launch sun_gate with:"
echo ""
echo "     npm run dev"
echo ""
echo "   Then open http://localhost:5173 in your browser."
echo ""
