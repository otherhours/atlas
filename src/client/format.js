import { matchesType } from '../server/query.mjs';

const fieldUnits = new Map([
  ['usd', 'USD'],
  ['eur', 'EUR'],
  ['gbp', 'GBP'],
  ['cad', 'CAD'],
  ['kg', 'kg'],
  ['lb', 'lb'],
  ['lbs', 'lb'],
  ['km', 'km'],
  ['cm', 'cm'],
  ['mm', 'mm'],
]);
const acronyms = new Set(['id', 'uuid', 'url', 'api', 'utc', 'isbn', 'sku']);

export function fieldLabel(name) {
  const words = String(name ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[ _-]+/)
    .filter(Boolean);
  const unit =
    words.length > 1 ? fieldUnits.get(words.at(-1).toLowerCase()) : null;
  if (unit) words.pop();
  const label = words
    .map((word, i) => {
      if (acronyms.has(word.toLowerCase())) return word.toUpperCase();
      return i === 0 ? word.charAt(0).toUpperCase() + word.slice(1) : word;
    })
    .join(' ');
  return unit ? label + ' (' + unit + ')' : label;
}

export function isTechnicalField(name, source) {
  return (
    source.fields[name] === 'uuid' ||
    name === source.versionField ||
    (source.identity?.includes(name) && /(?:^|_)id$/i.test(name))
  );
}

export function recordTitle(row, fields, types, timeZone) {
  const textFields = fields.filter(
    (key) => types[key] === 'text' && String(row[key] ?? '').trim(),
  );
  const nameField =
    textFields.find((key) => /(?:^|[_ -])(title|name|label)$/i.test(key)) ??
    textFields[0];
  if (nameField) {
    const title = String(row[nameField]).trim();
    return title.length > 100 ? title.slice(0, 99).trimEnd() + '…' : title;
  }
  return (
    fields
      .filter((key) => types[key] !== 'uuid' && row[key] != null)
      .slice(0, 2)
      .map((key) => displayValue(row[key], types[key], timeZone))
      .join(' · ') || 'Record details'
  );
}

export function normalizeSearch(value) {
  return String(value)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase()
    .trim();
}

const textOrder = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});
export function compareValues(a, b, type, direction) {
  const missing = (value) => value == null || value === '';
  if (missing(a) || missing(b)) return Number(missing(a)) - Number(missing(b));
  let order;
  if (type === 'number' || type === 'boolean') order = Number(a) - Number(b);
  else if (type === 'date' || type === 'timestamp')
    order = dateValue(a, type) - dateValue(b, type);
  else order = textOrder.compare(String(a), String(b));
  return direction === 'descending' ? -order : order;
}

// Numeric locale-specific dates are intentionally excluded. Only string forms with
// explicit month/day order can be mixed safely in a single imported text field.
const months =
  'January February March April May June July August September October November December'
    .toLowerCase()
    .split(' ');
export function chartDate(value, type, dateFormat) {
  if (!dateFormat) return type === 'text' ? NaN : dateValue(value, type);
  if (
    type !== 'text' ||
    dateFormat !== 'iso-or-english-month' ||
    typeof value !== 'string'
  )
    return NaN;
  const text = value.trim();
  if (matchesType('date', text) || matchesType('timestamp', text))
    return Date.parse(text);
  const named = /^([a-z]{3,9}) ([0-9]{1,2}),? ([0-9]{4})$/i.exec(text);
  if (!named) return NaN;
  const word = named[1].toLowerCase();
  const index = months.findIndex(
    (month) => word === month || word === month.slice(0, 3),
  );
  if (index === -1) return NaN;
  const iso =
    named[3] +
    '-' +
    String(index + 1).padStart(2, '0') +
    '-' +
    named[2].padStart(2, '0');
  return matchesType('date', iso) ? Date.parse(iso) : NaN;
}

export function dateValue(value, type) {
  if (value == null || value === '') return NaN;
  if (type === 'date') {
    return matchesType('date', value) ? Date.parse(value) : NaN;
  }
  return new Date(value).getTime();
}

// Large searches compare both raw and displayed cell values. Reuse formatters
// across rows without caching any workspace data.
const dates = new Map();
const preciseNumber = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 17 });
const roundedNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });

export function displayDate(value, type, timeZone, short = false) {
  const ms = typeof value === 'number' ? value : dateValue(value, type);
  if (!Number.isFinite(ms)) return '—';
  const zone = type === 'date' ? 'UTC' : timeZone;
  const key = type + ':' + Boolean(short) + ':' + zone;
  const cached = dates.get(key);
  if (cached) return cached.format(ms);
  const options = {
    month: 'short',
    day: 'numeric',
    timeZone: zone,
  };
  if (!short) options.year = 'numeric';
  if (type === 'timestamp' && !short) {
    options.hour = 'numeric';
    options.minute = '2-digit';
  }
  const formatter = new Intl.DateTimeFormat(undefined, options);
  if (dates.size >= 16) dates.delete(dates.keys().next().value);
  dates.set(key, formatter);
  return formatter.format(ms);
}

export function displayValue(value, type, timeZone) {
  if (value == null || value === '') return '—';
  if (type === 'date' || type === 'timestamp')
    return displayDate(value, type, timeZone);
  if (type === 'boolean') return value ? 'Yes' : 'No';
  if (type === 'number' && Number.isFinite(Number(value)))
    return preciseNumber.format(Number(value));
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export function formatNumber(value) {
  return roundedNumber.format(value);
}

export function isOpenTask(row) {
  const state = String(row.status ?? row.Status ?? '').trim().toLowerCase();
  return !['done', 'complete', 'completed', 'closed'].includes(state);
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
