import { matchesType, normalizePage, orderedFields, requestError, todayBounds, validateRecord, validateMutation } from './query.mjs';

function timestampParts(value) {
  const digits = value.match(/\.(\d+)/)?.[1] || '';
  const micros = Number(digits.padEnd(6, '0').slice(3, 6));
  return [Date.parse(value), micros];
}

function compare(type, left, right) {
  if (type === 'timestamp') {
    const [leftTime, leftMicros] = timestampParts(left);
    const [rightTime, rightMicros] = timestampParts(right);
    return leftTime - rightTime || leftMicros - rightMicros;
  }
  if (type === 'uuid') return left.toLowerCase().localeCompare(right.toLowerCase(), 'en');
  return left < right ? -1 : left > right ? 1 : 0;
}

function hasIdentity(source, record) {
  return source.identity.every(field => record[field] != null);
}

export function demoRowKey(source, record) {
  return JSON.stringify(source.identity.map(key => {
    const value = record[key];
    if (source.fields[key] === 'uuid') return value.toLowerCase();
    if (source.fields[key] === 'timestamp') return timestampParts(value);
    return value;
  }));
}

export function createDemoAdapter(config, seed, { now = () => new Date(), persistChange } = {}) {
  if (!seed || typeof seed !== 'object' || Array.isArray(seed)) throw new Error('Demo seed must be an object keyed by source ID.');
  const sources = new Map(config.sources.map(s => [s.id, s]));
  const data = new Map();
  for (const key of Object.keys(seed)) {
    if (!sources.has(key)) throw new Error('Unknown source in demo seed.');
  }
  for (const source of sources.values()) {
    const rows = Object.hasOwn(seed, source.id) ? seed[source.id] : [];
    if (!Array.isArray(rows)) throw new Error(`Invalid demo seed for ${source.id}.`);
    const identities = new Set();
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row) || !hasIdentity(source, row)) throw new Error(`Missing record or identity in seed for ${source.id}.`);
      for (const [field, value] of Object.entries(row)) {
        if (!Object.hasOwn(source.fields, field) || (value !== null && !matchesType(source.fields[field], value))) throw new Error(`Bad field in demo seed for ${source.id}.`);
      }
      if (source.versionField && !matchesType('uuid', row[source.versionField])) throw new Error(`Missing UUID version in demo seed for ${source.id}.`);
      const key = demoRowKey(source, row);
      if (identities.has(key)) throw new Error(`Duplicate identity in demo seed for ${source.id}.`);
      identities.add(key);
    }
    data.set(source.id, structuredClone(rows));
  }

  function findCurrentRecord(source, key, version) {
    const records = data.get(source.id);
    const target = demoRowKey(source, key);
    const index = records.findIndex(row => demoRowKey(source, row) === target);
    if (index < 0 || records[index][source.versionField].toLowerCase() !== version.toLowerCase()) {
      throw requestError('Record changed or is no longer available. Refresh and retry.', 409);
    }
    return { records, index };
  }

  return {
    async rows(view, options) {
      const { offset, limit } = normalizePage(view, options);
      const count = Math.min(limit, Math.max(0, (view.limit ?? Infinity) - offset));
      if (!count) return { rows: [], hasMore: false };
      const source = sources.get(view.source);
      const order = orderedFields(view, source);
      const filters = view.filters || [];
      const bounds = filters.some(f => f.op === 'today') ? todayBounds(config.timezone, now()) : null;
      const result = data.get(source.id).filter(row => filters.every(f => {
        const val = row[f.field];
        if (val == null) return false;
        if (f.op === 'eq') return compare(source.fields[f.field], val, f.value) === 0;
        if (source.fields[f.field] === 'date') return val === bounds.date;
        const instant = Date.parse(val);
        return instant >= Date.parse(bounds.start) && instant < Date.parse(bounds.end);
      }));
      result.sort((left, right) => {
        for (const { field, direction } of order) {
          const a = left[field], b = right[field];
          if (a == null && b == null) continue;
          if (a == null) return 1;
          if (b == null) return -1;
          const value = compare(source.fields[field], a, b);
          if (value) return direction === 'asc' ? value : -value;
        }
        return 0;
      });
      const rows = result.slice(offset, offset + count).map(row => Object.fromEntries(view.select.map(key => [key, row[key] ?? null])));
      return { rows, hasMore: offset + count < Math.min(view.limit ?? Infinity, result.length) };
    },
    async create(source, record) {
      const row = validateRecord(source, record);
      for (const field of source.identity) {
        if (row[field] == null && source.fields[field] === 'uuid') row[field] = globalThis.crypto.randomUUID();
      }
      if (source.versionField) row[source.versionField] = globalThis.crypto.randomUUID();
      if (!hasIdentity(source, row)) throw requestError('Provide all non-generated identity fields.', 422);
      const records = data.get(source.id);
      const key = demoRowKey(source, row);
      if (records.some(item => demoRowKey(source, item) === key)) throw requestError('A record with this identity already exists.', 409);
      persistChange?.(source, key, row);
      records.push(row);
      return { row: { ...row } };
    },
    async update(source, key, version, changes) {
      const valid = validateMutation(source, 'update', key, version, changes);
      const { records, index } = findCurrentRecord(source, valid.identity, valid.version);
      const row = { ...records[index], ...valid.changes, [source.versionField]: globalThis.crypto.randomUUID() };
      persistChange?.(source, demoRowKey(source, row), row);
      records[index] = row;
      return { row: { ...row } };
    },
    async remove(source, key, version) {
      const valid = validateMutation(source, 'delete', key, version);
      const { records, index } = findCurrentRecord(source, valid.identity, valid.version);
      persistChange?.(source, demoRowKey(source, records[index]), null);
      records.splice(index, 1);
      return { deleted: true };
    },
  };
}
