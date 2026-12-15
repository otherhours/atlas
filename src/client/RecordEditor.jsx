import { editableFields, needsReview, sameRecord, writeRecord } from './mutations.js';
import { useCellAnchor } from './useCellAnchor.js';
import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from './primer/button.tsx';
import { Input } from './primer/input.tsx';
import { api } from './session.js';
import { displayValue, fieldLabel } from './format.js';

function controlValue(value, type) {
  if (type === 'boolean') return Boolean(value);
  if (value == null) return '';
  if (type === 'timestamp') {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 23);
  }
  return String(value);
}
function requestValue(value, type) {
  if (type === 'number') return Number(value);
  if (type === 'timestamp') return new Date(value).toISOString();
  return value;
}
export default function RecordEditor({
  operation,
  cell,
  initial,
  source,
  view,
  offset,
  limit,
  onClose,
  onSaved,
  timeZone,
}) {
  const deleting = operation === 'delete';
  const fields = editableFields(source, view).filter(name => !cell || cell.name === name);
  const [original, setOriginal] = useState(initial);
  const [dirty, setDirty] = useState(() =>
    cell?.suggestion !== undefined ? { [cell.name]: cell.suggestion } : {});
  const [state, setState] = useState({});
  const [review, setReview] = useState(false);
  const node = useRef(null);
  const titleId = useId();
  const dialogTitle = cell ? 'Edit ' + fieldLabel(cell.name) : deleting ? 'Delete record' : 'Edit record';
  useCellAnchor(node, cell?.anchor);
  useEffect(() => {
    const dialog = node.current;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    if (cell) {
      const input = dialog.querySelector('input, textarea');
      input.focus({ preventScroll: true });
      if (input.type === 'text') input.select();
    }
    return () => {
      if (typeof dialog.close === 'function') dialog.close();
    };
  }, [cell]);
  function change(name, value) {
    setDirty((previous) => {
      const next = { ...previous };
      if (value === controlValue(original[name], source.fields[name]))
        delete next[name];
      else next[name] = value;
      return next;
    });
  }
  async function write(event) {
    event.preventDefault();
    if (state.busy || state.stale || (!deleting && !Object.keys(dirty).length))
      return;
    setState({ busy: true });
    try {
      const changes = deleting ? undefined : Object.fromEntries(
        Object.entries(dirty).map(([name, value]) => [
          name, requestValue(value, source.fields[name]),
        ]),
      );
      await writeRecord(source, original, changes);
      onSaved(deleting);
    } catch (error) {
      // A transport failure may follow a committed write. Read before offering another attempt.
      const stale = needsReview(error);
      setState({ error: error.message, stale });
    }
  }
  async function refresh() {
    setState({ busy: true, stale: true });
    try {
      const result = await api(
        '/api/views/' + encodeURIComponent(view.id) + '/rows',
        { page: { offset, limit } },
      );
      const latest = result.rows.find((row) =>
        sameRecord(source, row, initial),
      );
      if (!latest) {
        setState({
          stale: true,
          error:
            'This record is no longer on this page. Cancel to return to the table.',
        });
        return;
      }
      setOriginal(latest);
      setReview(true);
      setState({});
      setDirty((previous) =>
        Object.fromEntries(
          Object.entries(previous).filter(
            ([name, value]) =>
              value !== controlValue(latest[name], source.fields[name]),
          ),
        ),
      );
    } catch (error) {
      setState({ stale: true, error: error.message });
    }
  }
  return (
    <dialog
      ref={node}
      className={'primer-dialog record-dialog' + (cell ? ' cell-editor' : '')}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!state.busy) onClose();
      }}
    >
      <h2 className={cell ? 'atlas-a11y' : undefined} id={titleId}>{dialogTitle}</h2>
      <form onSubmit={write} className="entry-form">
        {deleting ? (
          <>
            <p>Delete the following record from {source.label || source.id}?</p>
            <dl className="record-preview">
              {(fields.length ? fields : source.identity).map((name) => (
                <React.Fragment key={name}>
                  <dt>{fieldLabel(name)}</dt>
                  <dd>
                    {displayValue(
                      original[name],
                      source.fields[name],
                      timeZone,
                    )}
                  </dd>
                </React.Fragment>
              ))}
            </dl>
          </>
        ) : (
          fields.map((name) => {
            const type = source.fields[name];
            const inputType =
              {
                number: 'number',
                date: 'date',
                timestamp: 'datetime-local',
                boolean: 'checkbox',
              }[type] || 'text';
            const value = Object.hasOwn(dirty, name)
              ? dirty[name]
              : controlValue(original[name], type);
            const multiline = type === 'text' && /[\r\n]/.test(original[name] ?? '');
            const Control = multiline ? 'textarea' : type === 'boolean' ? 'input' : Input;
            const inputId = titleId + '-' + name;
            return (
              <div
                className={
                  'primer-field form-field' +
                  (type === 'boolean' ? ' checkbox-field' : '')
                }
                key={name}
              >
                <label htmlFor={inputId}>
                  {fieldLabel(name)}
                  {type === 'timestamp' && ' (your local time)'}
                  {cell && <span aria-hidden="true" className="cell-context">{cell.title}</span>}
                </label>
                <Control
                  id={inputId}
                  className={multiline ? 'primer-input' : undefined}
                  type={multiline ? undefined : inputType}
                  name={name}
                  disabled={state.busy}
                  step={
                    ['number', 'timestamp'].includes(type) ? 'any' : undefined
                  }
                  required={type !== 'boolean' && Object.hasOwn(dirty, name)}
                  {...(type === 'boolean' ? { checked: value } : { value })}
                  onChange={(event) =>
                    change(
                      name,
                      type === 'boolean'
                        ? event.target.checked
                        : event.target.value,
                    )
                  }
                />
                {review && Object.hasOwn(dirty, name) && (
                  <small>
                    Current saved value:{' '}
                    {displayValue(original[name], type, timeZone)}
                  </small>
                )}
              </div>
            );
          })
        )}
        {review && (
          <p role="status">
            Current record loaded. Review it before continuing.
          </p>
        )}
        {state.error && (
          <p role="alert" className="error-text">
            {state.error}
          </p>
        )}
        <div className="dialog-actions">
          <Button variant="ghost" disabled={state.busy} onClick={onClose}>
            Cancel
          </Button>
          {state.stale ? (
            <Button loading={state.busy} onClick={refresh}>
              Refresh record
            </Button>
          ) : (
            <Button
              type="submit"
              variant={deleting ? 'destructive' : 'default'}
              disabled={!deleting && !Object.keys(dirty).length}
              loading={state.busy}
            >
              {deleting
                ? state.busy
                  ? 'Deleting…'
                  : 'Delete record'
                : state.busy
                  ? 'Saving…'
                  : cell ? 'Save' : 'Save changes'}
            </Button>
          )}
        </div>
      </form>
    </dialog>
  );
}
