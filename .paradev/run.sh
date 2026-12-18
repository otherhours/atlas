#!/usr/bin/env bash
set -euo pipefail

if [ ! -f "dist/index.html" ]; then
  echo "Building Atlas client bundle..."
  npm run build
fi

preferred_port="${ATLAS_PORT:-}"
if [ -z "$preferred_port" ] && [ -f ".env" ]; then
  env_port="$(sed -n 's/^[[:space:]]*ATLAS_PORT[[:space:]]*=[[:space:]]*\([0-9][0-9]*\).*/\1/p' .env | tail -n 1 || true)"
  if [ -n "$env_port" ]; then
    preferred_port="$env_port"
  fi
fi
preferred_port="${preferred_port:-4173}"

host="${ATLAS_HOST:-127.0.0.1}"

free_port="$(ATLAS_HOST="$host" ATLAS_PORT="$preferred_port" node -e '
import("node:net").then(async ({createServer}) => {
  const host = process.env.ATLAS_HOST || "127.0.0.1";
  const start = Number(process.env.ATLAS_PORT || 4173);
  for (let port = start; port < start + 100 && port <= 65535; port++) {
    const ok = await new Promise((resolve) => {
      const srv = createServer();
      srv.unref();
      srv.once("error", () => resolve(false));
      srv.listen(port, host, () => srv.close(() => resolve(true)));
    });
    if (ok) {
      process.stdout.write(String(port));
      return;
    }
  }
  process.exit(1);
});
')"

if [ -z "$free_port" ]; then
  echo "Could not find a free port starting at $preferred_port on $host." >&2
  exit 1
fi

if [ "$free_port" != "$preferred_port" ]; then
  echo "Port $preferred_port is in use; starting Atlas on free port $free_port."
fi

export ATLAS_PORT="$free_port"
export ATLAS_HOST="$host"

if [ -f ".env" ] && grep -qE '^[[:space:]]*ATLAS_MODE[[:space:]]*=[[:space:]]*[^[:space:]#]+' .env; then
  exec node --env-file=.env "$PWD/src/server/main.mjs"
elif [ -n "${ATLAS_MODE:-}" ]; then
  exec node "$PWD/src/server/main.mjs"
elif [ -f ".env" ]; then
  exec node --env-file=.env "$PWD/src/server/main.mjs" --demo
else
  exec node "$PWD/src/server/main.mjs" --demo
fi
