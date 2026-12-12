import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoAdapter } from '../src/server/demo.mjs';
import { matchesType, todayBounds } from '../src/server/query.mjs';

const source = {
  id: 'samples', fields: { 'record id': 'number', when: 'timestamp', value: 'number', label: 'text', seen: 'boolean' },
  identity: ['record id'], permissions: ['read', 'create'], writable: ['record id', 'when', 'value', 'label', 'seen'],
};
const view = { source: 'samples', select: ['record id', 'value', 'label'], order: [{ field: 'value', direction: 'asc' }] };
const makeAdapter = () => createDemoAdapter({ sources: [source], timezone: 'America/New_York' }, {
  samples: [
    { 'record id': 4, value: null, label: 'blank' },
    { 'record id': 2, value: 0, label: '寿司', when: '2026-03-08T05:00:00Z' },
    { 'record id': 1, value: 0, label: 'first', when: '2026-03-09T03:59:59Z' },
    { 'record id': 3, value: 0.5, label: 'third', when: '2026-03-09T04:00:00Z' },
  ],
}, { now: () => new Date('2026-03-08T12:00:00Z') });

test('paging applies deterministic unique ordering, projection and a hard total view limit', async () => {
  const adapter = makeAdapter();
  const page = await adapter.rows(view, { limit: 2 });
  assert.deepEqual(page, { rows: [{ 'record id': 1, value: 0, label: 'first' }, { 'record id': 2, value: 0, label: '寿司' }], hasMore: true });
  const capped = { ...view, limit: 3 };
  assert.deepEqual((await adapter.rows(capped, { offset: 2, limit: 50 })), { rows: [{ 'record id': 3, value: 0.5, label: 'third' }], hasMore: false });
  assert.deepEqual(await adapter.rows(capped, { offset: 3, limit: 2 }), { rows: [], hasMore: false });
  assert.equal((await adapter.rows(view, { offset: 3, limit: 1 })).rows[0].value, null);
  for (const bad of [{ limit: 101 }, { limit: 0 }, { offset: -1 }, { offset: 1.5 }]) await assert.rejects(adapter.rows(view, bad), { status: 400 });
});

test('timezone boundaries cover DST transitions and exclude the following midnight', async () => {
  const clock = 'America/New_York';
  assert.deepEqual(todayBounds(clock, new Date('2026-03-08T12:00:00Z')), { date: '2026-03-08', start: '2026-03-08T05:00:00.000Z', end: '2026-03-09T04:00:00.000Z' });
  assert.deepEqual(todayBounds(clock, new Date('2026-11-01T12:00:00Z')), { date: '2026-11-01', start: '2026-11-01T04:00:00.000Z', end: '2026-11-02T05:00:00.000Z' });
  const rows = await makeAdapter().rows({ ...view, filters: [{ field: 'when', op: 'today' }, { field: 'value', op: 'eq', value: 0 }] });
  assert.deepEqual(rows.rows.map(r => r['record id']), [1, 2]);
  const dated = { ...source, fields: { ...source.fields, day: 'date' } };
  const adapter = createDemoAdapter({ sources: [dated], timezone: clock }, { samples: [
    { 'record id': 1, day: '2026-03-08' }, { 'record id': 2, day: '2026-03-09' },
  ] }, { now: () => new Date('2026-03-09T01:00:00Z') });
  assert.deepEqual((await adapter.rows({ ...view, filters: [{ field: 'day', op: 'today' }] })).rows.map(r => r['record id']), [1]);
});

test('creates are instance-local, validate types, reject conflicts, and enforce writable fields', async () => {
  const first = makeAdapter(), second = makeAdapter();
  const record = { 'record id': 5, value: 2.5, seen: false };
  await first.create(source, record);
  await assert.rejects(first.create(source, record), { status: 409 });
  for (const bad of [{}, { extra: 1 }, { seen: 'false' }, { value: null }, { value: NaN }]) await assert.rejects(first.create(source, bad), { status: 400 });
  await assert.rejects(first.create({ ...source, permissions: ['read'] }, record), { status: 403 });
  assert.equal((await first.rows(view)).rows.length, 5);
  assert.equal((await second.rows(view)).rows.length, 4);
});

test('calendar and numeric fields reject impossible values without coercion', () => {
  assert.equal(matchesType('timestamp', '2025-02-29T12:00:00Z'), false);
  assert.equal(matchesType('date', '2024-02-29'), true);
  assert.equal(matchesType('timestamp', '2026-03-08T12:00:00'), false);
  assert.equal(matchesType('text', 'hello\0there'), false);
  assert.equal(matchesType('number', '0.5'), false);
});

test('composite identity treats equivalent timestamp offsets as one instant and retains microsecond precision', async () => {
  const timestampSource = { ...source, identity: ['when', 'label'] };
  const adapter = createDemoAdapter({ sources: [timestampSource] }, {});
  await adapter.create(timestampSource, { when: '2026-03-09T04:00:00.000001Z', label: 'X' });
  await adapter.create(timestampSource, { when: '2026-03-09T04:00:00.000002Z', label: 'X' });
  await assert.rejects(adapter.create(timestampSource, { when: '2026-03-09T00:00:00.000001-04:00', label: 'X' }), { status: 409 });
});

test('updates and deletes use all identity components plus the original version, preserving edits on conflicts', async () => {
  const editable = {
    id: 'contacts', fields: { team: 'text', id: 'uuid', name: 'text', revision: 'uuid' },
    identity: ['team', 'id'], permissions: ['read', 'update', 'delete'], writable: ['name'], versionField: 'revision',
  };
  const key = { team: 'A', id: '00000000-0000-4000-8000-000000000001' };
  const version = '00000000-0000-4000-8000-000000000002';
  const adapter = createDemoAdapter({ sources: [editable] }, {
    contacts: [{ ...key, name: 'original', revision: version }, { ...key, team: 'B', name: 'other', revision: version }],
  });
  await assert.rejects(adapter.update(editable, { id: key.id }, version, { name: 'bad' }), { status: 400 });
  await assert.rejects(adapter.update(editable, { ...key, more: true }, version, { name: 'bad' }), { status: 400 });
  await assert.rejects(adapter.update(editable, key, version, { revision: key.id }), { status: 400 });
  await assert.rejects(adapter.update(editable, key, version, { team: 'B' }), { status: 400 });
  await assert.rejects(adapter.update(editable, key, 'wrong', { name: 'bad' }), { status: 400 });
  await assert.rejects(adapter.remove({ ...editable, permissions: ['read'] }, key, version), { status: 403 });
  const edits = await Promise.allSettled(['refined', 'other edit'].map(name => adapter.update(editable, key, version, { name })));
  assert.equal(edits[0].status, 'fulfilled');
  assert.equal(edits[1].reason.status, 409);
  const updated = edits[0].value.row;
  assert.equal(updated.name, 'refined');
  assert.notEqual(updated.revision, version);
  await assert.rejects(adapter.remove(editable, key, version), { status: 409 });
  assert.deepEqual(await adapter.remove(editable, key, updated.revision), { deleted: true });
  await assert.rejects(adapter.remove(editable, key, updated.revision), { status: 409 });
  const rows = await adapter.rows({ source: 'contacts', select: ['name'], order: [] });
  assert.deepEqual(rows.rows, [{ name: 'other' }]);
});

test('creating an editable demo record generates both UUID identity and version', async () => {
  const editable = { id: 'events', fields: { id: 'uuid', title: 'text', version: 'uuid' }, identity: ['id'],
    versionField: 'version', writable: ['title'], permissions: ['read', 'create', 'update'] };
  const adapter = createDemoAdapter({ sources: [editable] }, {});
  const created = await adapter.create(editable, { title: 'old' });
  assert.notEqual(created.row.id, created.row.version);
  const updated = await adapter.update(editable, { id: created.row.id }, created.row.version, { title: 'new' });
  assert.equal(updated.row.title, 'new');
  assert.notEqual(updated.row.version, created.row.version);
});

test('range includes the lower bound and excludes the upper bound for dates and timestamp instants', async () => {
  const dated = { ...source, fields: { ...source.fields, day: 'date' } };
  const samples = [
    { 'record id': 1, day: '2024-02-28', when: '2026-03-08T01:59:59.999998-05:00' },
    { 'record id': 2, day: '2024-02-29', when: '2026-03-08T01:59:59.999999-05:00' },
    { 'record id': 3, day: '2024-03-01', when: '2026-03-08T03:00:00-04:00' },
    { 'record id': 4, day: '2024-03-02', when: '2026-03-08T03:00:00.000001-04:00' },
    { 'record id': 5, day: null, when: null },
  ];
  const adapter = createDemoAdapter({ sources: [dated], timezone: 'Europe/Paris' }, { samples });
  const dates = { field: 'day', op: 'range', from: '2024-02-29', until: '2024-03-02' };
  const instants = { field: 'when', op: 'range', from: '2026-03-08T06:59:59.999999Z', until: '2026-03-08T07:00:00.000001Z' };
  for (const filter of [dates, instants]) {
    const result = await adapter.rows({ ...view, filters: [filter] });
    assert.deepEqual(result.rows.map(r => r['record id']), [2, 3]);
  }
});
