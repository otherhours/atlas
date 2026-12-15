export const calculations = ['Count', 'Sum', 'Average', 'Minimum', 'Maximum'];

export function summarize(matches, group, measure, calculation) {
  const buckets = new Map();
  for (const { row } of matches) {
    const key = group && row[group] !== '' ? row[group] ?? null : null;
    if (!buckets.has(key)) buckets.set(key, {
      key, rows: 0, count: 0, sum: 0, min: Infinity, max: -Infinity,
    });
    const bucket = buckets.get(key);
    bucket.rows++;
    const value = row[measure];
    if (!Number.isFinite(value)) continue;
    bucket.count++;
    bucket.sum += value;
    bucket.min = Math.min(bucket.min, value);
    bucket.max = Math.max(bucket.max, value);
  }
  return Array.from(buckets.values(), ({ key, rows, count, sum, min, max }) => {
    const values = { Sum: sum, Average: sum / count, Minimum: min, Maximum: max };
    const value = calculation === 'Count' ? rows : count ? values[calculation] : null;
    return { key, rows, value: Number.isFinite(value) ? value : null };
  });
}
