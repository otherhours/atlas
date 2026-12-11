import {todayBounds} from './query.mjs';

export function alignFixtureDates(seed, config, anchor, now) {
  if (anchor === undefined) return seed;
  if (typeof anchor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(anchor) ||
      !Number.isFinite(Date.parse(anchor)) || new Date(anchor).toISOString().slice(0,10) !== anchor) {
    throw new Error('seed-anchor.json must contain a valid ISO calendar date.');
  }
  const dayShift = Date.parse(todayBounds(config.timezone,now).date) - Date.parse(anchor);
  for (const source of config.sources) {
    for (const row of seed[source.id] ?? []) {
      for (const [field,type] of Object.entries(source.fields)) {
        if (!['date','timestamp'].includes(type) || typeof row[field] !== 'string') continue;
        const shifted = new Date(Date.parse(row[field]) + dayShift).toISOString();
        row[field] = type === 'date' ? shifted.slice(0,10) : shifted;
      }
    }
  }
  return seed;
}
