import { compareValues, matchesType, rowKey, validateRecord } from '../server/query.mjs';

export const maxImportBytes = 2 * 1024 * 1024;
export const maxImportRows = 500;

// Parse comma-separated UTF-8 with quoted fields, doubled quotes and embedded
// line breaks. Report logical record numbers so multiline values stay intact.
export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], value = '', quoted = false, closed = false;
  function endField() {
    if (row.length >= 100) throw new Error('Use at most 100 columns.');
    row.push(value);
    value = '';
    closed = false;
  }
  function endRow() {
    endField();
    if (rows.length && row.length !== rows[0].length)
      throw new Error('Row ' + (rows.length + 1) + ' has a different number of columns than the header.');
    if (rows.length > maxImportRows) throw new Error('Import at most ' + maxImportRows + ' records at a time.');
    rows.push(row);
    row = [];
  }
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') value += char;
      else if (text[i + 1] === '"') { value += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (char === ',') endField();
    else if (char === '\r' || char === '\n') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else if (closed || (char === '"' && value)) {
      throw new Error('Unexpected character near a quote in row ' + (rows.length + 1) + '.');
    } else if (char === '"') quoted = true;
    else value += char;
  }
  if (quoted) throw new Error('Unclosed quote in row ' + (rows.length + 1) + '.');
  if (row.length || value || closed) endRow();
  if (rows.length < 2) throw new Error('Include a header and at least one record.');
  const headers = rows.shift().map(name => name.trim());
  if (headers.some(name => !name || name.length > 160 || /[\r\n\0]/.test(name)) ||
      new Set(headers).size !== headers.length)
    throw new Error('Use unique, nonempty column names of up to 160 characters.');
  return { headers, rows };
}

function typedValue(raw, type, field) {
  let value = type === 'text' ? raw : raw.trim();
  if (type === 'boolean' && /^(true|false)$/i.test(value)) value = value.toLowerCase() === 'true';
  if (type === 'number' && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) {
    const number = Number(value);
    if (Number.isInteger(number) && !Number.isSafeInteger(number))
      throw new Error(field + ' exceeds safe integer precision.');
    if (number === 0 && /[1-9]/.test(value.split(/e/i)[0]))
      throw new Error(field + ' is too small to represent.');
    value = number;
  }
  if (!matchesType(type, value)) throw new Error('Invalid ' + type + ' for ' + field + '.');
  return value;
}

// A successful HTTP status alone cannot confirm that this particular record
// was created. Allow equivalent timestamp offsets and UUID case changes.
export function confirmsImport(source, record, saved) {
  return !!saved && source.identity.every(key => matchesType(source.fields[key], saved[key])) &&
    Object.entries(record).every(([key, value]) =>
      matchesType(source.fields[key], saved[key]) &&
      compareValues(source.fields[key], value, saved[key]) === 0);
}

export function previewImport(source, fields, rows, mapping) {
  const assigned = mapping.filter(Boolean);
  if (mapping.includes(null)) throw new Error('Map or skip each CSV column.');
  if (!assigned.length || assigned.some(key => !fields.includes(key) || !source.writable.includes(key)))
    throw new Error('Choose writable fields from this table.');
  if (new Set(assigned).size !== assigned.length) throw new Error('Map each destination field only once.');
  for (const key of source.identity) {
    if (source.writable.includes(key) && !assigned.includes(key))
      throw new Error('Include the identity column ' + key + '.');
  }
  const encoder = new TextEncoder();
  const identities = new Map();
  const records = [], errors = [];
  for (const [i, values] of rows.entries()) {
    try {
      const entries = [];
      mapping.forEach((key, index) => {
        if (key) entries.push([key, typedValue(values[index], source.fields[key], key)]);
      });
      const record = validateRecord(source, Object.fromEntries(entries));
      if (source.identity.length === 1 && source.identity[0] === 'Date' &&
          source.fields.Date === 'date' && source.fields.Weight === 'number' && !(record.Weight > 0))
        throw new Error('Enter a weight greater than zero.');
      if (encoder.encode(JSON.stringify({ record })).length > 65536)
        throw new Error('Record exceeds the 64 KiB request limit.');
      if (source.identity.length && source.identity.every(key => Object.hasOwn(record, key))) {
        const key = rowKey(source, record);
        if (identities.has(key)) throw new Error('Duplicate identity from row ' + identities.get(key) + '.');
        identities.set(key, i + 2);
      }
      records.push(record);
    } catch (error) {
      errors.push('Row ' + (i + 2) + ' · ' + error.message);
    }
  }
  return { records: errors.length ? [] : records, errors };
}
