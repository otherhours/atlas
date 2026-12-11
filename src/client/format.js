export function fieldLabel(name) {
  const text = String(name ?? '')
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function dateValue(value, type) {
  if (value == null || value === '') return NaN;
  if (type === 'date') {
    const text = String(value);
    return /^\d{4}-\d{2}-\d{2}$/.test(text)
      ? Date.parse(text + 'T00:00:00Z')
      : NaN;
  }
  return new Date(value).getTime();
}

export function displayDate(value, type, timeZone, short = false) {
  const ms = typeof value === 'number' ? value : dateValue(value, type);
  if (!Number.isFinite(ms)) return '—';
  const options = {
    month: 'short',
    day: 'numeric',
    timeZone: type === 'date' ? 'UTC' : timeZone,
  };
  if (!short) options.year = 'numeric';
  if (type === 'timestamp' && !short) {
    options.hour = 'numeric';
    options.minute = '2-digit';
  }
  return new Intl.DateTimeFormat(undefined, options).format(ms);
}

export function displayValue(value, type, timeZone) {
  if (value == null || value === '') return '—';
  if (type === 'date' || type === 'timestamp')
    return displayDate(value, type, timeZone);
  if (type === 'boolean') return value ? 'Yes' : 'No';
  if (type === 'number' && Number.isFinite(Number(value)))
    return formatNumber(Number(value));
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export function formatNumber(value) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(
    value,
  );
}

export function today(timeZone) {
  const parts = new Intl.DateTimeFormat('en', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).formatToParts(new Date());
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return [values.year, values.month, values.day].join('-');
}
