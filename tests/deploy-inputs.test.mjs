import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

test('the protected job reports every missing input before attempting any external command', () => {
  const identity = {
    CI_PROJECT_ID: '90213969', CI_PROJECT_PATH: 'otherhours/atlas',
    CI_DEFAULT_BRANCH: 'main', CI_COMMIT_BRANCH: 'main', CI_COMMIT_REF_PROTECTED: 'true',
    CI_PIPELINE_SOURCE: 'push', CI_ENVIRONMENT_NAME: 'production',
    CI_JOB_NAME: 'deploy-production', PATH: '/nonexistent',
  };
  const run = overrides => spawnSync('/bin/bash', ['scripts/ci/pages/deploy.sh'], {
    env: { ...identity, ...overrides }, encoding: 'utf8',
  });
  const missing = run({ CLOUDFLARE_API_TOKEN: '', CI_COMMIT_SHA: 'fixture-sha' });
  assert.equal(missing.status, 1);
  assert.equal(missing.stdout, '');
  assert.match(missing.stderr, /CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_API_TOKEN WORKSPACE_B64/);
  assert.doesNotMatch(missing.stderr, /fixture-sha|CI_COMMIT_SHA/);
  const partial = run({ CLOUDFLARE_ACCOUNT_ID: 'fixture-account',
    CLOUDFLARE_API_TOKEN: 'fixture-token', WORKSPACE_B64: 'fixture-workspace' });
  assert.equal(partial.status, 1);
  assert.equal(partial.stdout, '');
  assert.match(partial.stderr, /Missing production CI\/CD variables: CI_COMMIT_SHA/);
  assert.doesNotMatch(partial.stderr, /fixture-/);
  const blocked = run({ CI_COMMIT_REF_PROTECTED: 'false' });
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /Deployment requires/);
  assert.doesNotMatch(blocked.stderr, /Missing production/);
});
