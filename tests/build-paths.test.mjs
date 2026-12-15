import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

test('build inputs require a complete manifest with single-line paths', () => {
  const check = input => spawnSync(process.execPath, ['scripts/ci/check-build-paths.mjs'], {input}).status;
  assert.equal(check('src/client/main.jsx\0docs/Atlas setup.md\0'), 0);
  for (const input of ['', 'incomplete', '\0', ...['\n','\r','\u2028','\u2029'].map(c => 'a' + c + 'b\0')]) {
    assert.equal(check(input), 1);
  }
});
