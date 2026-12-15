import { compareValues, matchesType, rowKey, validateMutation } from '../server/query.mjs';
import { api } from './session.js';

export function editableFields(source, view) {
  return source.writable.filter(name =>
    view.select.includes(name) && !source.identity.includes(name) && name !== source.versionField);
}

export function guardedRow(source, row) {
  return source.identity.length > 0 && matchesType('uuid', row[source.versionField]) &&
    source.identity.every(name => matchesType(source.fields[name], row[name]));
}

export function sameRecord(source, row, original) {
  return guardedRow(source, row) && rowKey(source, row) === rowKey(source, original);
}

// Compare the submitted fields only. Timestamps can change offset and UUIDs can change case.
export function confirmsFields(source, changes, row) {
  return Object.entries(changes).every(([key, value]) =>
    Object.hasOwn(row, key) && matchesType(source.fields[key], row[key]) &&
    compareValues(source.fields[key], value, row[key]) === 0);
}

export function confirmsUpdate(source, original, changes, row) {
  return !!row && sameRecord(source, row, original) &&
    row[source.versionField].toLowerCase() !== original[source.versionField].toLowerCase() &&
    confirmsFields(source, changes, row);
}

export function needsReview(error) {
  return !error.status || error.status >= 500 || [404, 408, 409, 412].includes(error.status);
}

export async function writeRecord(source, original, changes) {
  const deleting = changes === undefined;
  const identity = Object.fromEntries(source.identity.map(key => [key, original[key]]));
  const version = original[source.versionField];
  const body = validateMutation(source, deleting ? 'delete' : 'update', identity, version, changes);
  const result = await api('/api/sources/' + encodeURIComponent(source.id) + '/rows', {
    method: deleting ? 'DELETE' : 'PATCH',
    body: JSON.stringify(body),
  });
  const confirmed = deleting ? result?.deleted === true :
    confirmsUpdate(source, original, body.changes, result?.row);
  if (!confirmed) throw new Error('Save could not be confirmed. Refresh the record before continuing.');
  return result;
}
