import test from 'node:test';
import assert from 'node:assert/strict';
import { viewCsv } from '../src/client/csv.js';

test('CSV projects visible fields in order and preserves quotes, Unicode and newlines', () => {
  const row = { id: 'private', amount: -3, note: 'Café, "tea"\nline', active: false };
  assert.equal(viewCsv(['note', 'amount', 'active', 'missing'], [{ row }]),
    '"note","amount","active","missing"\r\n"Café, ""tea""\nline","-3","false",""\r\n');
});

test('spreadsheet formula prefixes are escaped in text and headers', () => {
  for (const value of ['=1', ' +2', '-3', '\t@name', '\r＝1']) {
    assert.equal(viewCsv([value], [{ row: { [value]: value } }]),
      ['"' + "'" + value + '"', '"' + "'" + value + '"', ''].join('\r\n'));
  }
});
