import { normalizeSearch, compareValues, fieldLabel } from './format.js';

export function conditionLabel(op, type) {
  if (op === 'empty') return 'Is empty';
  if (op === 'equals') return 'Equals';
  if (op === 'after') return type === 'number' ? 'Greater than' : 'After';
  if (op === 'before') return type === 'number' ? 'Less than' : 'Before';
  return 'Contains';
}

export const maxDepth = 3;

export function operators(type) {
  const range = ['number', 'date', 'timestamp'].includes(type);
  return ['contains', 'equals', ...(range ? ['after', 'before'] : []), 'empty'];
}

// Older views stored a single leaf. Reject stale trees as a whole so a missing
// condition cannot silently change the meaning of an AND or OR group.
export function restoreFilter(node, columns, fields, depth = 0) {
  if (!node || typeof node !== 'object') return null;
  if ('rules' in node) {
    if (depth >= maxDepth || !['all', 'any'].includes(node.mode) ||
        !Array.isArray(node.rules) || !node.rules.length) return null;
    return node.rules.every(child => restoreFilter(child, columns, fields, depth + 1))
      ? node : null;
  }
  return columns.includes(node.field) && operators(fields[node.field]).includes(node.op)
    && typeof node.value === 'string' ? node : null;
}

// Incomplete inputs do not participate, even in an "any" group.
export function compileFilter(node, fields) {
  if (!node) return null;
  if (node.rules) {
    const active = node.rules.map(child => compileFilter(child, fields)).filter(Boolean);
    if (active.length < 2) return active[0] || null;
    return {
      count: active.reduce((sum, child) => sum + child.count, 0),
      test: node.mode === 'all'
        ? row => active.every(child => child.test(row))
        : row => active.some(child => child.test(row)),
    };
  }
  const { field, op, value } = node;
  const type = fields[field];
  const needle = normalizeSearch(value);
  if (op !== 'empty' && !needle) return null;
  const expected = type === 'number' ? Number(value) : value;
  return {
    count: 1,
    label: [fieldLabel(field), conditionLabel(op, type).toLowerCase(), value].join(' ').trim(),
    test(row) {
      const actual = row[field];
      if (op === 'empty') return actual == null || actual === '';
      if (actual == null || actual === '') return false;
      if (op === 'contains') return normalizeSearch(actual).includes(needle);
      if (op === 'equals') return type === 'number'
        ? expected === actual : normalizeSearch(actual) === needle;
      const order = compareValues(actual, expected, type, 'ascending');
      return op === 'after' ? order > 0 : order < 0;
    },
  };
}
