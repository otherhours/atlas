import test from 'node:test';
import assert from 'node:assert/strict';
import { editableFields, guardedRow, sameRecord, needsReview, confirmsUpdate } from '../src/client/mutations.js';

const version = '3f4307e1-a4fe-55cd-b72d-0b7250876dcf';
const source = {
  fields: { id: 'uuid', at: 'timestamp', version: 'uuid', note: 'text', hidden: 'text' },
  identity: ['id', 'at'], versionField: 'version', writable: ['id', 'at', 'version', 'note', 'hidden'],
};
const original = { id: version, version, at: '2026-01-01T00:00:00.000001Z' };

test('guarded edits require complete typed compound keys and a UUID revision', () => {
  assert.equal(guardedRow(source, original), true);
  assert.equal(guardedRow(source, { ...original, version: '1' }), false);
  assert.equal(guardedRow(source, { ...original, at: null }), false);
  assert.equal(guardedRow({ ...source, identity: [] }, original), false);
  assert.deepEqual(editableFields(source, { select: ['id', 'version', 'at', 'note'] }), ['note']);
});

test('refreshed records match alternate UUID casing and offsets without losing microseconds', () => {
  const row = { ...original, id: version.toUpperCase(), at: '2025-12-31T19:00:00.000001-05:00' };
  assert.equal(sameRecord(source, row, original), true);
  assert.equal(sameRecord(source, { ...row, at: '2026-01-01T00:00:00.000002Z' }, original), false);
});

test('conflicts, unconfirmed writes and timeouts require review', () => {
  for (const status of [undefined, 404, 408, 409, 412, 500, 502, 503, 504, 524])
    assert.equal(needsReview({ status }), true);
  assert.equal(needsReview({ status: 422 }), false);
});

test('update receipts confirm every typed changed value and a new revision', () => {
  const typed = { ...source, fields: { ...source.fields, changedId: 'uuid', changedAt: 'timestamp' } };
  const changes = { note: 'Saved', changedId: version, changedAt: '2026-01-01T00:00:00.000001Z' };
  const row = { ...original, ...changes, version: '25a04081-f6d9-4f70-9c95-22c33c1b49ac',
    changedId: version.toUpperCase(), changedAt: '2025-12-31T19:00:00.000001-05:00' };
  assert.equal(confirmsUpdate(typed, original, changes, row), true);
  assert.equal(confirmsUpdate(typed, original, changes, { ...row, note: 'Different' }), false);
  const { note, ...missing } = row;
  assert.equal(confirmsUpdate(typed, original, changes, missing), false);
  assert.equal(confirmsUpdate(typed, original, changes, { ...row, changedAt: '2026-01-01T00:00:00.000002Z' }), false);
  assert.equal(confirmsUpdate(typed, original, changes, { ...row, changedId: null }), false);
  assert.equal(confirmsUpdate(typed, original, changes, { ...row, version: version.toUpperCase() }), false);
  assert.equal(confirmsUpdate(typed, original, changes, { ...row, id: '25a04081-f6d9-4f70-9c95-22c33c1b49ac' }), false);
});
