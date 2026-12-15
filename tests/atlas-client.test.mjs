import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoAdapter } from '../src/server/demo.mjs';
import { createLiveAdapter } from '../src/server/live.mjs';
import { viewPage, supportsUpcoming } from '../src/server/query.mjs';
import { isOpenTask } from '../src/client/format.js';

const source = {
  id: 'tasks', fields: { id: 'number', due_at: 'timestamp', status: 'text', task: 'text' },
  identity: ['id'], schema: 'public', relation: 'tasks',
};
const config = { timezone: 'America/New_York', sources: [source] };
const view = {
  id: 'all-work', source: 'tasks', select: ['task', 'status', 'due_at'],
  order: [{ field: 'due_at', direction: 'asc' }],
};
const request = viewPage(new URLSearchParams('limit=100&offset=0&upcoming=1'));

test('upcoming tasks skip 5,000 past rows before paging, preserve filters and use local midnight', async () => {
  const row = (id, due_at, status) => ({ id, task: 'Task ' + id, due_at, status });
  const past = Array.from({ length: 5000 }, (_, i) => row(i, '2026-03-08T04:59:59Z', 'Open'));
  const later = Array.from({ length: 20 }, (_, i) => row(5000 + i, '2026-03-08T05:00:00Z',
    [' Complete ', 'CLOSED', 'Done ', 'Completed', null][i] ?? (i === 4 ? null : 'Open')));
  const adapter = createDemoAdapter(config, { tasks: [...past, ...later.reverse()] }, {
    now: () => new Date('2026-03-08T15:00:00Z'),
  });
  const { rows } = await adapter.rows(view, request);
  assert.equal(rows.length, 20);
  assert.deepEqual(rows.filter(isOpenTask).slice(0, 5).map(r => r.task),
    ['Task 5004', 'Task 5005', 'Task 5006', 'Task 5007', 'Task 5008']);
  assert.equal((await adapter.rows(view, { limit: 1 })).rows[0].task, 'Task 0');
  const filtered = { ...view, filters: [{ field: 'status', op: 'eq', value: 'Open' }] };
  assert.equal((await adapter.rows(filtered, request)).rows.length, 15);
  assert.equal(filtered.filters.length, 1);
});

test('date-only previews use the workspace day and order before paging without changing the original view', async () => {
  const dates = { ...source, fields: { ...source.fields, due_at: 'date' } };
  const descending = { ...view, order: [{ field: 'due_at', direction: 'desc' }] };
  const tasks = ['2026-03-09', '2026-03-07', '2026-03-08'].map((due_at, id) => ({ id, due_at }));
  const adapter = createDemoAdapter({ ...config, sources: [dates] }, { tasks }, {
    now: () => new Date('2026-03-09T03:30:00Z'), // Still March 8 in New York.
  });
  const page = await adapter.rows(descending, { ...request, limit: 1 });
  assert.equal(page.rows[0].due_at, '2026-03-08');
  assert.equal(page.hasMore, true);
  assert.equal((await adapter.rows(descending, { limit: 1 })).rows[0].due_at, '2026-03-09');
});

test('limited and text views retain their own paging without an upcoming shortcut', async () => {
  const adapter = createDemoAdapter(config, {});
  await assert.rejects(adapter.rows({ ...view, limit: 3 }, request), { status: 400 });
  await assert.rejects(adapter.rows({ ...view, limit: 3 }, { ...request, offset: 3 }), { status: 400 });
  assert.equal(supportsUpcoming(view, { fields: { due_at: 'text' } }), false);
  for (const invalid of ['upcoming=2', 'upcoming=1&upcoming=1', 'filter=0', 'limit=2&limit=3']) {
    assert.throws(() => viewPage(new URLSearchParams(invalid)), { status: 400 });
  }
});

test('live preview applies the same lower bound and stable tie breaker to the configured projection', async () => {
  let seen;
  const adapter = createLiveAdapter(config, {
    SUPABASE_URL: 'https://fixture.invalid',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
    ATLAS_OWNER_ID: '00000000-0000-4000-8000-000000000001',
  }, async url => {
    seen = url.searchParams;
    return Response.json([], { headers: { 'content-range': '*/0' } });
  });
  await adapter.rows({ ...view, filters: [{ field: 'status', op: 'eq', value: 'Open' }] }, request, 'fixture');
  assert.match(seen.get('due_at'), /^gte\.\d{4}-\d\d-\d\dT0[45]:00:00\.000Z$/);
  assert.equal(seen.get('status'), 'eq.Open');
  assert.equal(seen.get('order'), '"due_at".asc.nullslast,"id".asc.nullslast');
  assert.equal(seen.get('select'), '"task","status","due_at"');
});

test('the client requires acknowledgements and keeps both deadline and cancellation signals', async t => {
  const { api } = await import('../src/client/session.js');
  let reply, deadline, calls = 0;
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    if (path === '/api/session-config') return Response.json({ mode: 'demo' });
    calls++;
    return reply(options.signal);
  });
  const path = '/api/sources/tasks/rows';
  for (const [method, payload, status, receipt] of [
    ['POST', { record: { task: 'A' } }, 201, { row: { task: 'A' } }],
    ['PATCH', { identity: { id: 1 }, changes: { task: 'B' } }, 200, { row: { id: 1, task: 'B' } }],
    ['DELETE', { identity: { id: 1 } }, 200, { deleted: true }],
  ]) {
    const options = { method, body: JSON.stringify(payload) };
    for (const body of ['{', '', 'null', '{"row":{}}', '{"deleted":false}', '{"row":[]}']) {
      reply = () => new Response(body, { status });
      const before = calls;
      await assert.rejects(api(path, options), { status: 502, message: /could not be confirmed/ });
      assert.equal(calls, before + 1);
    }
    reply = () => Response.json(receipt, { status: 202 });
    await assert.rejects(api(path, options), { status: 502 });
    reply = () => Response.json(receipt, { status });
    assert.deepEqual(await api(path, options), receipt);
  }
  const rows = '/api/views/all-work/rows';
  for (const body of [null, { rows: [null], hasMore: false }, { rows: [] }]) {
    reply = () => Response.json(body);
    await assert.rejects(api(rows), { status: 502 });
  }
  t.mock.method(AbortSignal, 'timeout', ms => {
    assert.equal(ms, 20000);
    deadline = new AbortController();
    return deadline.signal;
  });
  for (const cancel of [false, true]) {
    const caller = new AbortController();
    reply = signal => {
      (cancel ? caller : deadline).abort();
      signal.throwIfAborted();
      assert.fail('The request should have been aborted');
    };
    await assert.rejects(api(rows, { signal: caller.signal }), cancel ? { name: 'AbortError' } : { status: 503 });
    assert.equal(caller.signal.aborted, cancel);
  }
});
