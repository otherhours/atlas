import test from 'node:test';
import assert from 'node:assert/strict';
import { runBatch } from '../src/client/batch.js';

test('stop waits for the in-flight operation and never starts the next record', async () => {
  const control = new AbortController();
  const calls = [];
  const results = await runBatch([1, 2, 3], async item => {
    calls.push(item);
    control.abort();
  }, control.signal, () => {});
  assert.deepEqual(calls, [1]);
  assert.deepEqual(results.map(r => r.status), ['Saved', 'Not attempted', 'Not attempted']);
});

test('failed, stale and uncertain outcomes are separate and stop the queue', async () => {
  for (const [status, expected] of [[422, 'Failed'], [409, 'Conflict'], [503, 'Unconfirmed'], [undefined, 'Unconfirmed']]) {
    const results = await runBatch([1, 2, 3], async item => {
      if (item === 2) throw Object.assign(new Error('Check record'), { status });
    }, new AbortController().signal, () => {});
    assert.deepEqual(results.map(r => r.status), ['Saved', expected, 'Not attempted']);
  }
});
