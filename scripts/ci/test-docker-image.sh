#!/bin/sh
# Build the final runtime once; use named volumes so this also works with a remote DinD daemon.
set -eu
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d)
name="atlas-image-${CI_JOB_ID:-local-$(basename "$tmp" | tr '.' '-')}"
image=""
cleanup() {
  docker rm -f "$name-workspace" "$name-running" >/dev/null 2>&1 || :
  docker volume rm "$name-workspace" "$name-running" >/dev/null 2>&1 || :
  rm -rf "$tmp"
}
trap cleanup EXIT
trap 'exit 1' INT TERM

docker build --iidfile "$tmp/image-id" .
image=$(cat "$tmp/image-id")
test -n "$image"

for profile in workspace running; do
  volume="$name-$profile"
  docker volume create "$volume" >/dev/null
  tar -C "examples/$profile" -cf "$tmp/$profile.tar" .
  docker run --rm -i --network none --read-only --user 0:0 \
    --mount "type=volume,src=$volume,dst=/workspace" "$image" \
    tar -C /workspace -xf - < "$tmp/$profile.tar"
  docker run --detach --name "$volume" --read-only --network none \
    --mount "type=volume,src=$volume,dst=/workspace,readonly" \
    --env ATLAS_CONFIG_DIR=/workspace "$image" >/dev/null
  test "$(docker inspect --format '{{.Image}}' "$volume")" = "$image"
  docker exec -i "$volume" node --input-type=module - "$profile" < scripts/ci/check-release-instance.mjs
done

# Give one operator their own page definition while leaving the image and other install intact.
docker run --rm -i --read-only --network none --user 0:0 \
  --mount "type=volume,src=$name-running,dst=/workspace" "$image" node --input-type=module - <<'JS'
import {readFile, writeFile} from 'node:fs/promises';
const config = JSON.parse(await readFile('/workspace/atlas.json','utf8'));
const page = {id:'training-log',title:'Training log',blocks:[{id:'recent',type:'table',title:'Training sessions',view:'run-history'}]};
config.home = page.id;
config.pages.push(page.id);
await writeFile('/workspace/pages/training-log.json',JSON.stringify(page));
await writeFile('/workspace/atlas.json',JSON.stringify(config));
JS

docker restart "$name-running" >/dev/null
test "$(docker inspect --format '{{.Image}}' "$name-running")" = "$image"
docker exec -i "$name-running" node --input-type=module - revised < scripts/ci/check-release-instance.mjs
docker exec -i "$name-workspace" node --input-type=module - workspace < scripts/ci/check-release-instance.mjs
echo "Release image $image passed both external configurations and the configuration-only restart."
