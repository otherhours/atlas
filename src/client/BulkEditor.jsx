import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from './primer/button.tsx';
import { Input } from './primer/input.tsx';
import { Select } from './primer/select.tsx';
import { displayValue, fieldLabel, recordTitle } from './format.js';
import { writeRecord } from './mutations.js';
import { runBatch } from './batch.js';

export default function BulkEditor({ source, targets, fields, columns, timeZone, onClose }) {
  const dialog = useRef(null);
  const controller = useRef(null);
  const heading = useId();
  const [field, setField] = useState(fields[0] || '');
  const [value, setValue] = useState('');
  const [preview, setPreview] = useState(null);
  const [progress, setProgress] = useState(null);
  const [outcomes, setOutcomes] = useState(null);
  const [stopping, setStopping] = useState(false);
  const busy = progress !== null && !outcomes;
  const type = source.fields[field];
  const deleting = !field;
  const count = targets.length;
  const operation = deleting ? 'Delete' : 'Update';
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => {
      controller.current?.abort();
      node.close();
    };
  }, []);
  useEffect(() => {
    if (preview) dialog.current.querySelector('h2')?.focus();
    else dialog.current.querySelector('select')?.focus();
  }, [preview, outcomes]);
  function review(event) {
    event.preventDefault();
    const next = type === 'boolean' ? value === 'true'
      : type === 'number' ? Number(value)
      : type === 'timestamp' ? new Date(value).toISOString() : value;
    setPreview(deleting ? {} : { [field]: next });
  }
  async function apply() {
    if (controller.current) return;
    controller.current = new AbortController();
    setProgress(0);
    const results = await runBatch(targets, row =>
      writeRecord(source, row, deleting ? undefined : preview),
      controller.current.signal, setProgress);
    setOutcomes(results);
  }
  function close() {
    if (busy) return;
    dialog.current.close();
    onClose(!!outcomes, deleting && progress > 0);
  }
  return (
    <dialog ref={dialog} className="primer-dialog record-dialog bulk-editor"
      aria-labelledby={heading} onCancel={event => { event.preventDefault(); close(); }}>
      <h2 id={heading} tabIndex={-1}>{outcomes ? 'Results' : preview ? 'Review changes' : 'Selected records'} · {count}</h2>
      {!preview ? (
        <form className="entry-form" onSubmit={review}>
          <label className="primer-field">
            Action
            <Select value={field} onChange={event => { setField(event.target.value); setValue(''); }}>
              {fields.map(key => <option key={key} value={key}>Set {fieldLabel(key)}</option>)}
              {source.permissions.includes('delete') && <option value="">Delete records</option>}
            </Select>
          </label>
          {!deleting && (
            <label className="primer-field">
              New value{type === 'timestamp' && ' (your local time)'}
              {type === 'boolean' ? (
                <Select value={value} required onChange={event => setValue(event.target.value)}>
                  <option value="">Choose a value</option>
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </Select>
              ) : (
                <Input key={field} required value={value} maxLength={10000}
                  type={type === 'timestamp' ? 'datetime-local' : ['number','date'].includes(type) ? type : 'text'}
                  step={['timestamp','number'].includes(type) ? 'any' : undefined}
                  onChange={event => setValue(event.target.value)} />
              )}
            </label>
          )}
          <div className="dialog-actions">
            <Button variant="ghost" onClick={close}>Cancel</Button>
            <Button type="submit">Review changes</Button>
          </div>
        </form>
      ) : (
        <>
          {outcomes ? (
            <p role="status">{progress} of {count} {deleting ? 'deleted' : 'saved'}.
              {outcomes.some(item => item.status === 'Unconfirmed') &&
                ' Check unconfirmed records before retrying.'}</p>
          ) : busy ? (
            <p role="status">{progress} of {count} {deleting ? 'deleted' : 'saved'}. {stopping && 'Stopping after the current request.'}</p>
          ) : (
            <p>{deleting ? 'Deletion cannot be undone.' : 'Set ' + fieldLabel(field) + ' to “' +
              displayValue(preview[field], type, timeZone) + '”.'} Changes save individually. If one fails, earlier saves remain.</p>
          )}
          <ol className="batch-list" tabIndex={0} aria-label="Affected records">
            {targets.map((row, index) => (
              <li key={index}>
                <strong>{recordTitle(row, columns, source.fields, timeZone)}</strong>
                {!deleting && <span>{fieldLabel(field)} · {displayValue(row[field], type, timeZone)}</span>}
                <small>{source.identity.map(key => fieldLabel(key) + ' ' + row[key]).join(' · ')}</small>
                {outcomes && <span>{deleting && outcomes[index].status === 'Saved'
                  ? 'Deleted' : outcomes[index].status} {outcomes[index].message}</span>}
              </li>
            ))}
          </ol>
          <div className="dialog-actions">
            {outcomes ? <Button onClick={close}>Done</Button> : busy ? (
              <Button disabled={stopping} onClick={() => {
                controller.current.abort();
                setStopping(true);
              }}>Stop after current record</Button>
            ) : (
              <>
                <Button variant="ghost" onClick={close}>Cancel</Button>
                <Button variant="outline" onClick={() => setPreview(null)}>Back</Button>
                <Button variant={deleting ? 'destructive' : 'default'} onClick={apply}>
                  {operation} {count} {count === 1 ? 'record' : 'records'}
                </Button>
              </>
            )}
          </div>
        </>
      )}
    </dialog>
  );
}
