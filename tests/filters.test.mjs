import test from 'node:test';
import assert from 'node:assert/strict';
import { compileFilter, restoreFilter } from '../src/client/filters.js';

const fields = { amount: 'number', title: 'text' };
const columns = Object.keys(fields);
const title = { field: 'title', op: 'contains', value: 'cafe' };
const amount = { field: 'amount', op: 'before', value: '0' };
const blank = { ...title, value: ' ' };
const any = (...rules) => ({ mode: 'any', rules });
const all = (...rules) => ({ mode: 'all', rules });

test('nested filters ignore incomplete branches and preserve zero and empty values', () => {
  const node = all(title, any(amount, { ...amount, op: 'empty', value: '' }, blank));
  const rule = compileFilter(restoreFilter(node, columns, fields), fields);
  assert.equal(rule.count, 3);
  for (const [value, expected] of [[null,true], [-1,true], [0,false], [1,false]]) {
    assert.equal(rule.test({ title: 'Café', amount: value }), expected);
  }
  assert.equal(rule.test({ title: 'bar', amount: -1 }), false);
  assert.equal(compileFilter(any(blank, all(blank)), fields), null);
});

test('old saved leaves restore and malformed or stale groups are discarded', () => {
  assert.equal(restoreFilter(title, columns, fields), title);
  for (const bad of [null, {}, { ...title, field: 'hidden' }, { ...title, op: 'before' },
    { ...title, value: [] }, any(), all(any(all(title)))]) {
    assert.equal(restoreFilter(any(title, bad), columns, fields), null);
  }
});
