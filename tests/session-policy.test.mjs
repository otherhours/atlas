import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSessionStale, standardIdleMs, standardLifetimeMs, trustedTabLifetimeMs } from '../src/client/session-policy.js';

const now = 10 * trustedTabLifetimeMs;
test('standard sessions keep the existing idle and absolute limits', () => {
  assert.equal(isSessionStale({started: now-standardIdleMs+1, active: now-standardIdleMs+1}, now), false);
  assert.equal(isSessionStale({started: now-standardIdleMs, active: now-standardIdleMs}, now), true);
  assert.equal(isSessionStale({started: now-standardLifetimeMs, active: now-1}, now), true);
});
test('opted-in trusted tabs survive inactivity but never exceed one day', () => {
  assert.equal(isSessionStale({started: now-trustedTabLifetimeMs+1, active: now-trustedTabLifetimeMs+1, trustedTab:true}, now), false);
  assert.equal(isSessionStale({started: now-trustedTabLifetimeMs, active: now-1, trustedTab:true}, now), true);
  assert.equal(isSessionStale({started: now-standardIdleMs, active: now-standardIdleMs, trustedTab:'true'}, now), true);
});
test('invalid or future timestamps fail closed', () => {
  for (const session of [null, {}, {started:now+1,active:now+1,trustedTab:true}, {started:now,active:now-1,trustedTab:true}]) {
    assert.equal(isSessionStale(session, now), true);
  }
});
