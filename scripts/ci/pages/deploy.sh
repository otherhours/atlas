#!/usr/bin/env bash
set -euo pipefail
if [[ ${GITHUB_ACTIONS:-} == true ]]; then
  if [[ ${GITHUB_REPOSITORY:-} != otherhours/atlas || ${GITHUB_EVENT_NAME:-} != push ||
        ${GITHUB_REF:-} != refs/heads/main || -z ${GITHUB_SHA:-} ]]; then
    echo "Deployment requires a main push on otherhours/atlas in GitHub Actions." >&2
    exit 1
  fi
  CI_COMMIT_SHA="$GITHUB_SHA"
elif [[ ${CI_PROJECT_ID:-} != 90213969 || ${CI_PROJECT_PATH:-} != otherhours/atlas ||
      ${CI_PIPELINE_SOURCE:-} != push || ${CI_DEFAULT_BRANCH:-} != main ||
      ${CI_COMMIT_BRANCH:-} != main || ${CI_COMMIT_REF_PROTECTED:-} != true ||
      ${CI_ENVIRONMENT_NAME:-} != production || ${CI_JOB_NAME:-} != deploy-production ]]; then
  echo "Deployment requires the Atlas production job on protected main." >&2
  exit 1
fi
missing=()
for key in CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_API_TOKEN WORKSPACE_B64 CI_COMMIT_SHA; do
  if [[ -z ${!key:-} ]]; then missing+=("$key"); fi
done
if (( ${#missing[@]} )); then
  echo "Missing production CI/CD variables: ${missing[*]}" >&2
  echo "Check protected variables scoped to production in GitLab. See docs/live-pages.md." >&2
  exit 1
fi

# Keep credentials out of the dependency installs and application build.
token=$CLOUDFLARE_API_TOKEN
workspace=$WORKSPACE_B64
unset CLOUDFLARE_API_TOKEN WORKSPACE_B64
root=$(git rev-parse --show-toplevel)
cd "$root"
assert_current_head() {
  local remote
  remote=$(git ls-remote --exit-code origin refs/heads/main)
  if [[ $(git rev-parse HEAD) != "$CI_COMMIT_SHA" || ${remote%%[[:space:]]*} != "$CI_COMMIT_SHA" ]]; then
    echo "Only the current main commit may deploy." >&2
    exit 1
  fi
}
assert_current_head
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
npm ci --ignore-scripts --no-audit --no-fund
npm ci --prefix scripts/ci/pages --ignore-scripts --no-audit --no-fund
WORKSPACE_B64="$workspace" node scripts/ci/pages/workspace.mjs build "$scratch/site" --weight-log
test -s "$scratch/site/index.html"
test -s "$scratch/site/_worker.js"
assert_current_head

# A clean working directory prevents Wrangler from discovering unrelated bindings.
cd "$scratch"
CLOUDFLARE_API_TOKEN="$token" WRANGLER_SEND_METRICS=false WRANGLER_OUTPUT_FILE_PATH="$scratch/release.ndjson" \
  "$root/scripts/ci/pages/node_modules/.bin/wrangler" pages deploy "$scratch/site" \
  --project-name otherhours-atlas --branch main --commit-hash "$CI_COMMIT_SHA" --no-bundle
node "$root/scripts/ci/pages/check-release.mjs" "$scratch/release.ndjson"
