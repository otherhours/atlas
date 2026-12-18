#!/usr/bin/env bash
set -euo pipefail

npm ci

if [ -n "${SUPERSET_ROOT_PATH:-}" ] && [ -f "$SUPERSET_ROOT_PATH/.env" ] && [ ! -f .env ]; then
  cp "$SUPERSET_ROOT_PATH/.env" .env
fi

npm run build
