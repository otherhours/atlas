import { matchesType, rowKey, validateMutation } from '../server/query.mjs';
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
    result?.row && sameRecord(source, result.row, original) &&
      result.row[source.versionField].toLowerCase() !== version.toLowerCase();
  if (!confirmed) throw new Error('Save could not be confirmed. Refresh the record before continuing.');
  return result;
}
