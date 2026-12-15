import { compareValues, matchesType } from '../server/query.mjs';

export const dateLayouts = ['calendar', 'timeline', 'heatmap'];

export function monthShift(month, delta) {
  const date = new Date(month + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 7);
}

export function monthDays(month) {
  const date = new Date(month + '-01T00:00:00Z');
  const lead = (date.getUTCDay() + 6) % 7;
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return { lead, days: date.getUTCDate() };
}

// Use calendar dates as labels. Only timestamp values cross timezone boundaries.
export function datedRows(items, fields, start, end, timeZone) {
  const clock = new Intl.DateTimeFormat('en', {
    calendar: 'iso8601', timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  });
  function day(value, type) {
    if (!matchesType(type, value)) return null;
    if (type === 'date') return value;
    const parts = Object.fromEntries(clock.formatToParts(new Date(value)).map(p => [p.type, p.value]));
    return [parts.year.padStart(4, '0'), parts.month, parts.day].join('-');
  }
  const dated = [], missing = [];
  for (const item of items) {
    const { row } = item;
    const from = day(row[start], fields[start]);
    const until = end && row[end] != null && row[end] !== '' ? day(row[end], fields[end]) : from;
    if (!from || !until || until < from ||
        (end && fields[start] === 'timestamp' && fields[end] === 'timestamp' && row[end] &&
          compareValues('timestamp', row[start], row[end]) > 0)) {
      missing.push(item);
    } else dated.push({ ...item, from, until });
  }
  dated.sort((a, b) => compareValues(fields[start], a.row[start], b.row[start]));
  return { dated, missing };
}

export function monthWindow(dated, month) {
  const { lead, days } = monthDays(month);
  const first = month + '-01';
  const last = month + '-' + days;
  const counts = Array(days).fill(0);
  const items = [];
  for (const item of dated) {
    if (item.until < first || item.from > last) continue;
    const left = item.from < first ? 1 : Number(item.from.slice(-2));
    const right = item.until > last ? days : Number(item.until.slice(-2));
    for (let i = left; i <= right; i++) counts[i - 1]++;
    items.push({ ...item, left, right });
  }
  return { lead, days, counts, items };
}
