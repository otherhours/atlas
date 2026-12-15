const DAY = 86400000;
const MAX_TEXT = 10000;
const uuidPattern = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const datePattern = /^\d{4}-\d\d-\d\d$/;
const timestampPattern = /^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i;

export function requestError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function isDate(value) {
  if (typeof value !== 'string' || !datePattern.test(value)) return false;
  const epoch = Date.parse(value);
  return Number.isFinite(epoch) && new Date(epoch).toISOString().startsWith(value + 'T');
}

export function matchesType(type, value) {
  switch (type) {
    case 'uuid': return typeof value === 'string' && uuidPattern.test(value);
    case 'text': return typeof value === 'string' && value.length <= MAX_TEXT && !value.includes('\0');
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'boolean': return typeof value === 'boolean';
    case 'date': return isDate(value);
    case 'timestamp': {
      const match = typeof value === 'string' && timestampPattern.exec(value);
      return !!match && isDate(match[1]) && Number.isFinite(Date.parse(value));
    }
    default: return false;
  }
}

export function timestampParts(value) {
  const digits = value.match(/\.(\d+)/)?.[1] || '';
  const micros = Number(digits.padEnd(6, '0').slice(3, 6));
  return [Date.parse(value), micros];
}

export function rowKey(source, record) {
  return JSON.stringify(source.identity.map(key => {
    const value = record[key];
    if (source.fields[key] === 'uuid') return value.toLowerCase();
    if (source.fields[key] === 'timestamp') return timestampParts(value);
    return value;
  }));
}

export function compareValues(type, left, right) {
  if (type === 'timestamp') {
    const [leftTime, leftMicros] = timestampParts(left);
    const [rightTime, rightMicros] = timestampParts(right);
    return leftTime - rightTime || leftMicros - rightMicros;
  }
  if (type === 'uuid') return left.toLowerCase().localeCompare(right.toLowerCase(), 'en');
  return left < right ? -1 : left > right ? 1 : 0;
}

export function validateRecord(source, record) {
  if (!source.permissions.includes('create')) throw requestError('This source is read only.', 403);
  return validateChanges(source, record);
}

function validateChanges(source, record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) throw requestError('Expected a record object.');
  const entries = Object.entries(record);
  if (!entries.length) throw requestError('Provide at least one field.');
  for (const [key, value] of entries) {
    if (!source.writable.includes(key)) throw requestError('The record contains a field that cannot be written.');
    if (!matchesType(source.fields[key], value)) throw requestError(`Invalid value for ${key} (${source.fields[key]}).`);
  }
  return Object.fromEntries(entries);
}

export function validateMutation(source, action, identity, version, changes) {
  if (!['update', 'delete'].includes(action) || !source.permissions.includes(action)) {
    throw requestError('This operation is disabled for the source.', 403);
  }
  if (!identity || typeof identity !== 'object' || Array.isArray(identity) ||
      Object.keys(identity).length !== source.identity.length ||
      !source.identity.every(key => Object.hasOwn(identity, key) && matchesType(source.fields[key], identity[key]))) {
    throw requestError('Supply every configured identity field with its expected type.');
  }
  if (!source.versionField || !matchesType('uuid', version)) throw requestError('A valid record version is required.');
  if (action === 'delete' && changes !== undefined) throw requestError('Delete does not accept field changes.');
  if (action === 'update') {
    changes = validateChanges(source, changes);
    if (Object.hasOwn(changes, source.versionField) || source.identity.some(key => Object.hasOwn(changes, key))) {
      throw requestError('Identity and version fields cannot be updated.');
    }
  }
  return { identity: { ...identity }, version, changes };
}

export function viewPage(params) {
  const page = {};
  for (const [key, value] of params) {
    if (key === 'upcoming' && value === '1' && !Object.hasOwn(page, key)) {
      page.upcoming = true;
      continue;
    }
    if (!['offset', 'limit'].includes(key) || Object.hasOwn(page, key) || !/^\d+$/.test(value)) {
      throw requestError('Invalid pagination parameters.');
    }
    page[key] = Number(value);
  }
  return page;
}

// Never widen a limited view or infer a date from a legacy text column.
export function supportsUpcoming(view, source) {
  return view.id === 'all-work' && view.limit == null && view.select.includes('due_at') &&
    ['date', 'timestamp'].includes(source.fields.due_at);
}

export function upcomingView(view, source) {
  if (!supportsUpcoming(view, source)) throw requestError('Upcoming tasks unavailable for this view.');
  return {
    ...view,
    filters: [...(view.filters ?? []), { field: 'due_at', op: 'fromToday' }],
    order: [{ field: 'due_at', direction: 'asc' }, ...view.order.filter(o => o.field !== 'due_at')],
  };
}

export function normalizePage(view, { offset = 0, limit = Math.min(50, view.limit ?? 100) } = {}) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) throw requestError('Invalid page offset.');
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw requestError('Invalid page limit.');
  return { offset, limit };
}

export function orderedFields(view, source) {
  const order = [...view.order];
  // Tied rows without keys can only be distinguished by visible values.
  const tieBreakers = source.identity.length ? source.identity : view.select;
  for (const field of tieBreakers) {
    if (!order.some(item => item.field === field)) order.push({ field, direction: 'asc' });
  }
  return order;
}

// Locate calendar boundaries by the date at each instant. This also covers
// zones whose clocks skip midnight, and half-hour changes such as Lord Howe.
export function todayBounds(timezone, now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const parts = formatter.formatToParts(now);
  const part = type => parts.find(item => item.type === type).value;
  const date = `${part('year')}-${part('month')}-${part('day')}`;
  const target = formatter.format(now);
  function findBoundary(lo, hi, first) {
    while (lo < hi) {
      const mid = lo + Math.floor((hi - lo) / 2);
      const inside = formatter.format(mid) === target;
      if (inside === first) hi = mid;
      else lo = mid + 1;
    }
    return new Date(lo).toISOString();
  }
  const epoch = now.valueOf();
  return { date, start: findBoundary(epoch - 2 * DAY, epoch, true), end: findBoundary(epoch, epoch + 2 * DAY, false) };
}
