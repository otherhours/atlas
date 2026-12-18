#!/usr/bin/env bash
set -euo pipefail

# Copy untracked local environment and config files from the main checkout.
if [ -n "${SUPERSET_ROOT_PATH:-}" ] && [ -d "$SUPERSET_ROOT_PATH" ]; then
  root_real="$(cd "$SUPERSET_ROOT_PATH" && pwd -P)"
  cur_real="$(pwd -P)"
  if [ "$root_real" != "$cur_real" ]; then
    shopt -s nullglob dotglob
    for src in "$SUPERSET_ROOT_PATH"/.env "$SUPERSET_ROOT_PATH"/.env.*; do
      [ -f "$src" ] || continue
      name="$(basename "$src")"
      case "$name" in
        .env.example) continue ;;
      esac
      if [ ! -e "$name" ]; then
        cp "$src" "$name"
        echo "Copied $name from main checkout"
      fi
    done
    shopt -u nullglob dotglob

    if [ -d "$SUPERSET_ROOT_PATH/config.local" ] && [ ! -e "config.local" ]; then
      cp -R "$SUPERSET_ROOT_PATH/config.local" "config.local"
      echo "Copied config.local/ from main checkout"
    fi
  fi
fi

# Install dependencies and build the client bundle served by the Node server.
npm ci
npm run build
