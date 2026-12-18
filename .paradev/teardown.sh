#!/usr/bin/env bash
set -euo pipefail

# Stop any Atlas server process still running from this workspace.
if command -v pkill >/dev/null 2>&1; then
  pkill -f "$PWD/src/server/main.mjs" 2>/dev/null || true
fi
