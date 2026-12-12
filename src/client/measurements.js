const DAY = 86400000;
const POUNDS_PER_KG = 1 / 0.45359237;

export function convertWeight(value, stored, display) {
  if (stored === 'kg' && display === 'lb') return value * POUNDS_PER_KG;
  if (stored === 'lb' && display === 'kg') return value / POUNDS_PER_KG;
  return value;
}

// Count recorded measurements, never invent readings on missing days.
// A timestamp belongs to the calendar day in the workspace's timezone.
export function measurementStats(points, type, timeZone) {
  if (!points.length) return { series: [], monthly: null };
  const clock = type === 'timestamp' ? new Intl.DateTimeFormat('sv-SE', { timeZone }) : null;
  const day = (x) => (clock ? Date.parse(clock.format(x)) : Math.floor(x / DAY) * DAY);
  let total = 0;
  let start = 0;
  const series = points.map((point, i) => {
    total += point.y;
    const end = day(point.x);
    while (start < i && day(points[start].x) <= end - 7 * DAY) total -= points[start++].y;
    return { ...point, average: total / (i - start + 1) };
  });
  const last = new Date(day(points.at(-1).x));
  const current = Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), 1);
  const previous = Date.UTC(last.getUTCFullYear(), last.getUTCMonth() - 1, 1);
  let a = 0,
    b = 0,
    n = 0,
    m = 0;
  for (const { x, y } of points) {
    const date = day(x);
    if (date >= current) {
      a += y;
      n++;
    } else if (date >= previous) {
      b += y;
      m++;
    }
  }
  return { series, monthly: m && n ? a / n - b / m : null };
}
