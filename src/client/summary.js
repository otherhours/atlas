export const calculations = ['Count', 'Sum', 'Average', 'Minimum', 'Maximum'];

function groupKey(row, field) {
  return field && row[field] !== '' ? row[field] ?? null : null;
}

function totals() {
  return { rows: 0, count: 0, sum: 0, min: Infinity, max: -Infinity };
}

function add(bucket, value) {
  bucket.rows++;
  if (!Number.isFinite(value)) return;
  bucket.count++;
  bucket.sum += value;
  bucket.min = Math.min(bucket.min, value);
  bucket.max = Math.max(bucket.max, value);
}

export function calculated(bucket, calculation) {
  if (!bucket) return null;
  const { rows, count, sum, min, max } = bucket;
  if (calculation === 'Count') return rows;
  if (!count) return null;
  const value = { Sum: sum, Average: sum / count, Minimum: min, Maximum: max }[calculation];
  return Number.isFinite(value) ? value : null;
}

export function summarize(matches, group, measure, calculation) {
  const buckets = new Map();
  for (const { row } of matches) {
    const key = groupKey(row, group);
    if (!buckets.has(key)) buckets.set(key, totals());
    add(buckets.get(key), row[measure]);
  }
  return Array.from(buckets, ([key, bucket]) => ({
    key, rows: bucket.rows, value: calculated(bucket, calculation),
  }));
}

// Only allocate cells observed in the input. A 5,000-record table with unique
// labels on both axes must not produce 25 million empty intersections.
export function pivot(matches, group, across, measure) {
  const rows = new Map(), columns = new Map(), grand = totals();
  for (const { row } of matches) {
    const key = groupKey(row, group);
    const column = groupKey(row, across);
    if (!rows.has(key)) rows.set(key, { total: totals(), cells: new Map() });
    if (!columns.has(column)) columns.set(column, totals());
    const entry = rows.get(key);
    if (!entry.cells.has(column)) entry.cells.set(column, { ...totals(), records: [] });
    const cell = entry.cells.get(column);
    cell.records.push(row);
    for (const bucket of [cell, entry.total, columns.get(column), grand]) add(bucket, row[measure]);
  }
  return { rows, columns, grand };
}
