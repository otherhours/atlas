import test from 'node:test';
import assert from 'node:assert/strict';
import { chartDate } from '../src/client/format.js';

test('mixed imported text dates represent deterministic UTC days and zoned instants', () => {
  assert.ok(Number.isNaN(chartDate('2026-10-01', 'text')));
  const parse = (text) => chartDate(text, 'text', 'iso-or-english-month');
  for (const literal of [
    '2024-02-29',
    'February 29, 2024',
    'feb 29 2024',
    '  FEBRUARY 29, 2024 ',
  ]) {
    assert.equal(
      new Date(parse(literal)).toISOString(),
      '2024-02-29T00:00:00.000Z',
    );
  }
  assert.equal(
    new Date(parse('2026-10-01T23:50:00-04:00')).toISOString(),
    '2026-10-02T03:50:00.000Z',
  );
  assert.equal(
    new Date(parse('October 1, 2026')).toISOString(),
    '2026-10-01T00:00:00.000Z',
  );
  for (const invalid of [
    null,
    '',
    42,
    'not a date',
    '01/02/2020',
    '2/13/2025',
    '2026-02-29',
    'February 29, 2025',
    '1 October 2026',
    '2026-10-01T12:00:00',
    '2026-02-30T00:00:00Z',
    '2026-10-01T26:00:00Z',
  ]) {
    assert.ok(Number.isNaN(parse(invalid)), String(invalid));
  }
});
