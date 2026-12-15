import { datedRows } from './dateViews.js';
import { summarize } from './summary.js';

function aggregate(items, block) {
  if (block.calculation === 'Count') return items.length;
  if (block.calculation === 'Latest') return items.at(-1)?.row[block.measure] ?? null;
  return summarize(items, null, block.measure, block.calculation)[0]?.value ?? null;
}

export function metricData(rows, block, fields, timeZone) {
  let items = rows.filter(row => block.calculation === 'Count' || Number.isFinite(row[block.measure]))
    .map(row => ({ row }));
  const points = [];
  if (block.date) {
    items = datedRows(items, fields, block.date, null, timeZone).dated;
    const days = new Map();
    for (const item of items) {
      if (!days.has(item.from)) days.set(item.from, []);
      days.get(item.from).push(item);
    }
    for (const [day, samples] of days) {
      const value = aggregate(samples, block);
      if (value !== null) points.push({ day, value });
    }
  }
  const value = aggregate(items, block);
  return {
    value, points, omitted: rows.length - items.length,
    records: items.map(item => item.row).reverse(),
  };
}

export function sparkCoordinates(points) {
  if (!points.length) return [];
  const first = Date.parse(points[0].day);
  const span = Date.parse(points.at(-1).day) - first;
  const values = points.map(point => point.value);
  const scale = Math.max(...values.map(Math.abs)) || 1;
  const low = Math.min(...values) / scale;
  const high = Math.max(...values) / scale;
  return points.map(({ day, value }) => ({
    x: span ? 4 + 192 * ((Date.parse(day) - first) / span) : 100,
    y: high === low ? 22 : 4 + 36 * ((high - value / scale) / (high - low)),
  }));
}
