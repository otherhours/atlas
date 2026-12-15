import test from 'node:test';
import assert from 'node:assert/strict';
import { confirmsImport, parseCsv, previewImport } from '../src/client/importCsv.js';
import { viewCsv } from '../src/client/csv.js';

const fields = { note: 'text', amount: 'number', active: 'boolean', date: 'date', at: 'timestamp', id: 'uuid' };
const source = { fields, writable: Object.keys(fields), permissions: ['read', 'create'], identity: ['id'] };
const preview = (rows, mapping, src = source) => previewImport(src, src.writable, rows, mapping);

test('quoted multiline fields, BOM, CRLF and trailing empty text survive CSV parsing', () => {
  const csv = viewCsv(['note', 'amount'], [{ row: { note: 'Café, "June"\r\nnext', amount: -3.75 } }]);
  assert.deepEqual(parseCsv('\uFEFF' + csv + 'end,'), {
    headers: ['note', 'amount'], rows: [['Café, "June"\r\nnext', '-3.75'], ['end', '']],
  });
});

test('reject malformed quoting, column counts, duplicate headers and excessive input', () => {
  for (const text of ['a', 'a,b\n1', 'a,a\n1,2', ',b\n1,2', 'a\n"open', 'a\nx"x', 'a\n"x"x',
    'a\n' + '1\n'.repeat(501), ','.repeat(100) + '\n1'])
    assert.throws(() => parseCsv(text));
});

test('mapping is explicit, limited to view fields and allowed operations', () => {
  for (const keys of [[null], [''], ['amount', 'amount'], ['ignored']])
    assert.throws(() => preview([['1','2']], keys));
  assert.throws(() => previewImport(source, ['note'], [['1']], ['amount']));
  const readOnly = { ...source, permissions: ['read'], identity: [] };
  assert.match(preview([['Test']], ['note'], readOnly).errors[0], /read only/);
});

test('strict conversion validates all rows before enabling a create', () => {
  const src = { ...source, identity: [] };
  const keys = ['note', 'amount', 'active', 'date', 'at', ''];
  const good = ['  Keep spaces  ', '-3.75', 'FALSE', '2024-02-29', '2024-02-29T12:00:00Z', 'skip'];
  assert.deepEqual(preview([good], keys, src).records, [{
    note: good[0], amount: -3.75, active: false, date: good[3], at: good[4],
  }]);
  for (const [index, value] of [[1,''], [1,'0x10'], [1,'1e400'], [1,'1e-400'], [1,'9007199254740993'],
    [2,'yes'], [3,'2023-02-29'], [4,'2024-01-01T00:00:00'], [0,'a'.repeat(10001)]]) {
    const result = preview([good, good.with(index, value)], keys, src);
    assert.deepEqual(result.records, []);
    assert.match(result.errors[0], /Row 3/);
  }
});

test('writable compound identities must be supplied and unique within the file', () => {
  const id = '86dd1f45-0c9a-5b51-8168-d8a6a83505ed';
  const src = { ...source, identity: ['id', 'at'] };
  assert.throws(() => preview([[id]], ['id'], src), /identity/);
  const result = preview([[id, '2024-01-02T00:00:00Z'], [id.toUpperCase(), '2024-01-01T19:00:00-05:00']],
    ['id', 'at'], src);
  assert.match(result.errors[0], /Duplicate identity from row 2/);
});

test('creation confirmation checks supplied identities, mapped values and generated keys', () => {
  const dateSource = { ...source, identity: ['date'] };
  const record = { date: '2026-12-14', amount: 4 };
  assert.equal(confirmsImport(dateSource, record, { ...record, date: '2026-12-13' }), false);
  assert.equal(confirmsImport(dateSource, record, { ...record, amount: 5 }), false);
  assert.equal(confirmsImport(source, record, record), false);
  const id = '86dd1f45-0c9a-5b51-8168-d8a6a83505ed';
  assert.equal(confirmsImport(source, { id, at: '2024-01-02T00:00:00Z' },
    { id: id.toUpperCase(), at: '2024-01-01T19:00:00-05:00' }), true);
});
