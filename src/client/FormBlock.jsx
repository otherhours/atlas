import React, { useId, useSyncExternalStore } from 'react';
import { api } from './session.js';
import { confirmsImport } from './importCsv.js';
import { displayDate, fieldLabel, today } from './format.js';
import { Heading } from './blocks.jsx';
import { Button } from './primer/button.tsx';
import { Input } from './primer/input.tsx';
import { Icon } from './Icons.jsx';

function initialFormValues(fields, source, timeZone) {
  return Object.fromEntries(
    fields.map((name) => [
      name,
      source.fields[name] === 'date'
        ? today(timeZone)
        : source.fields[name] === 'boolean'
          ? false
          : '',
    ]),
  );
}
// A single workspace owns the entries. Equivalent forms on Capture and the
// source page share pending writes, drafts and unconfirmed results.
function draftFor(drafts, key) {
  if (!drafts.has(key)) {
    let state = { status: {} };
    const listeners = new Set();
    drafts.set(key, {
      read: () => state,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      update(values, status = {}) {
        state = { values, status };
        for (const listener of listeners) listener();
      },
    });
  }
  return drafts.get(key);
}

export default function FormBlock({ block, source, onSave, timeZone, drafts }) {
  const entry = draftFor(drafts, JSON.stringify([source.id, block.fields]));
  const snapshot = useSyncExternalStore(entry.subscribe, entry.read);
  const values = snapshot.values ?? initialFormValues(block.fields, source, timeZone);
  const { status } = snapshot;
  const inputGroup = useId();
  const allowedFields = new Set(source.writable);
  const permitted = source.permissions.includes('create') &&
    block.fields.every((name) => allowedFields.has(name));
  const dailyWeight = source.fields.Date === 'date' && source.fields.Weight === 'number' &&
    source.identity.length === 1 && source.identity[0] === 'Date' &&
    block.fields.length === 2 && block.fields.includes('Date') && block.fields.includes('Weight');
  async function save(event) {
    event.preventDefault();
    // A submit can follow the last input before React renders the new snapshot.
    const current = entry.read();
    if (!permitted || current.status.busy || current.status.uncertain) return;
    const draft = current.values ?? values;
    const setStatus = next => entry.update(draft, next);
    if (dailyWeight && !(Number(draft.Weight) > 0)) {
      setStatus({ error: 'Enter a weight greater than zero.' });
      return;
    }
    let submitted = false;
    setStatus({ busy: true });
    try {
      const record = Object.fromEntries(
        block.fields.map((name) => {
          let value = draft[name];
          if (source.fields[name] === 'number') value = Number(value);
          if (source.fields[name] === 'timestamp')
            value = new Date(value).toISOString();
          return [name, value];
        }),
      );
      submitted = true;
      const result = await api('/api/sources/' + encodeURIComponent(source.id) + '/rows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ record }),
      });
      if (!confirmsImport(source, record, result?.row))
        throw new Error('The returned record did not match the draft.');
      entry.update(undefined, {
        success: dailyWeight
          ? 'Weight saved for ' + displayDate(record.Date, 'date', timeZone) + '.'
          : 'Record saved.',
      });
      onSave(source.id);
    } catch (error) {
      if (submitted && (!error.status || error.status >= 500 || error.status === 408)) {
        setStatus({
          uncertain: true,
          error: 'Save could not be confirmed. Check the records before trying again. Your draft is still here.',
        });
        onSave(source.id);
        return;
      }
      setStatus({
        error: dailyWeight && error.status === 409
          ? 'Weight already logged for this date. Choose another day.'
          : error.message,
      });
    }
  }
  return (
    <section className="panel form-panel">
      <Heading block={block} icon="edit" />
      {!permitted ? (
        <p className="notice muted">This source is read-only.</p>
      ) : (
        <form className="entry-form" onSubmit={save}>
          {block.fields.map((name) => {
            const type = source.fields[name];
            const id = inputGroup + '-' + name;
            const Control = type === 'boolean' ? 'input' : Input;
            const inputType =
              {
                number: 'number',
                date: 'date',
                timestamp: 'datetime-local',
                boolean: 'checkbox',
              }[type] || 'text';
            return (
              <div
                className={
                  'primer-field form-field' +
                  (type === 'boolean' ? ' checkbox-field' : '')
                }
                key={name}
              >
                <label htmlFor={id}>
                  {fieldLabel(name)}
                  {type === 'timestamp' && ' (your local time)'}
                </label>
                <Control
                  id={id}
                  name={name}
                  type={inputType}
                  required={type !== 'boolean'}
                  step={type === 'number' ? 'any' : undefined}
                  inputMode={type === 'number' ? 'decimal' : undefined}
                  disabled={status.busy || status.uncertain}
                  {...(type === 'boolean'
                    ? { checked: values[name] }
                    : { value: values[name] })}
                  onChange={(event) => {
                    const current = entry.read();
                    if (current.status.busy || current.status.uncertain) return;
                    entry.update({
                      ...(current.values ?? values),
                      [name]:
                        type === 'boolean'
                          ? event.target.checked
                          : event.target.value,
                    });
                  }}
                />
              </div>
            );
          })}
          <Button className="primary" disabled={status.busy || status.uncertain} type="submit">
            {!status.busy && <Icon name="plus" size={16} />}{' '}
            {status.busy ? 'Saving…' : dailyWeight ? 'Save weight' : 'Save record'}
          </Button>
          {(status.error || status.success) && (
            <p
              role={status.error ? 'alert' : 'status'}
              className={status.error ? 'error-text' : 'success-text'}
            >
              {status.error || status.success}
            </p>
          )}
          {status.uncertain && (
            <div className="primer-toolbar">
              <Button variant="outline" onClick={() => entry.update(undefined)}>Already saved · clear draft</Button>
              <Button variant="secondary" onClick={() => entry.update(values)}>I checked · resume editing</Button>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
