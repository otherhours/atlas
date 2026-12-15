import React, { useEffect, useId, useRef, useState } from 'react';
import { runBatch } from './batch.js';
import { confirmsImport, parseCsv, previewImport, maxImportBytes, maxImportRows } from './importCsv.js';
import { api } from './session.js';
import { downloadView } from './csv.js';
import { Button } from './primer/button.tsx';
import { Select } from './primer/select.tsx';

async function createRow(source, record) {
  const result = await api('/api/sources/' + encodeURIComponent(source.id) + '/rows', {
    method: 'POST', body: JSON.stringify({ record }),
  });
  if (!confirmsImport(source, record, result?.row))
    throw new Error('Creation could not be confirmed. Check the table before importing again.');
}

export default function CsvImport({ source, fields, onClose }) {
  const dialog = useRef(null);
  const heading = useId();
  const run = useRef(null);
  const [data, setData] = useState(null);
  const [reading, setReading] = useState(false);
  const [mapping, setMapping] = useState([]);
  const [errors, setErrors] = useState([]);
  const [records, setRecords] = useState(null);
  const [progress, setProgress] = useState(null);
  const [outcomes, setOutcomes] = useState(null);
  const [stopping, setStopping] = useState(false);
  const busy = progress !== null && !outcomes;

  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => {
      run.current?.abort();
      node.close();
    };
  }, []);
  useEffect(() => {
    if (records || outcomes) dialog.current.querySelector('h2').focus();
    else if (data) dialog.current.querySelector('select')?.focus();
  }, [records, outcomes, data]);

  function close() {
    if (busy) return;
    dialog.current.close();
    onClose(!!outcomes);
  }
  async function read(file) {
    setErrors([]);
    setData(null);
    if (!file) return;
    setReading(true);
    try {
      if (file.size > maxImportBytes) throw new Error('Choose a CSV file up to 2 MiB.');
      const bytes = await file.arrayBuffer();
      const parsed = parseCsv(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      setMapping(parsed.headers.map(name => fields.includes(name) ? name : null));
      setData(parsed);
    } catch (error) {
      setErrors([error instanceof TypeError ? 'Use a UTF-8 encoded CSV file.' : error.message]);
    } finally {
      setReading(false);
    }
  }
  function review() {
    try {
      const preview = previewImport(source, fields, data.rows, mapping);
      setErrors(preview.errors);
      if (!preview.errors.length) setRecords(preview.records);
    } catch (error) {
      setErrors([error.message]);
    }
  }
  async function submit() {
    if (run.current) return;
    run.current = new AbortController();
    setProgress(0);
    const results = await runBatch(records, record => createRow(source, record), run.current.signal, setProgress);
    setOutcomes(results);
  }
  useEffect(() => {
    if (outcomes) dialog.current.querySelector('[data-problem]')?.scrollIntoView({ block: 'center' });
  }, [outcomes]);
  const keys = mapping.filter(Boolean);
  return (
    <dialog ref={dialog} className="primer-dialog record-dialog csv-import" aria-labelledby={heading}
      onCancel={event => { event.preventDefault(); close(); }}>
      <h2 id={heading} tabIndex={-1}>
        {outcomes ? 'Import results' : records ? 'Preview import' : 'Import CSV'} · {source.label || source.id}
      </h2>
      <div hidden={!!records} className="csv-file">
          <p>Choose a UTF-8 file with column headers. Up to {maxImportRows} records and 2 MiB.
            Import creates new records only.</p>
          <div className="primer-toolbar">
            <input aria-label="CSV file" type="file" accept=".csv,text/csv" disabled={reading}
              onChange={event => read(event.target.files[0])} />
            <Button variant="outline" size="small" onClick={() => downloadView(source.id + '-template', fields, [])}>
              Download template
            </Button>
          </div>
      </div>
      {!records ? (
        <>
          {reading && <p role="status">Reading CSV…</p>}
          {data && (
            <>
              <p>{data.rows.length} {data.rows.length === 1 ? 'record' : 'records'}.
                Match each column to a field or skip it.</p>
              <div className="csv-mapping">
                {data.headers.map((name, index) => (
                  <label key={name}>
                    <span>{name}</span>
                    <Select value={mapping[index] ?? '?'} onChange={event => {
                      setErrors([]);
                      setMapping(mapping.map((key, i) => i === index ? event.target.value : key));
                    }}>
                      <option disabled value="?">Choose field</option>
                      <option value="">Skip column</option>
                      {fields.map(key => <option key={key} value={key}>{key} · {source.fields[key]}</option>)}
                    </Select>
                  </label>
                ))}
              </div>
            </>
          )}
          {errors.length > 0 && (
            <div role="alert" className="error-text">
              {errors.slice(0, 5).map(message => <p key={message}>{message}</p>)}
              {errors.length > 5 && <p>{errors.length - 5} more errors</p>}
            </div>
          )}
          <div className="dialog-actions">
            <Button variant="ghost" onClick={close}>Cancel</Button>
            <Button disabled={!data || reading} onClick={review}>Preview import</Button>
          </div>
        </>
      ) : (
        <>
          {progress === null ? (
            <p>Review {records.length} new {records.length === 1 ? 'record' : 'records'}. Each saves separately. The first error stops the import.
              Existing filters may hide new records.</p>
          ) : (
            <p role="status">{progress} of {records.length} created.
              {busy && stopping && ' Stopping after the current request.'}
              {outcomes?.some(item => item.status === 'Unconfirmed') &&
                ' Check unconfirmed records before importing again.'}</p>
          )}
          <div className="csv-preview" role="region" aria-label="Import preview" tabIndex={0}>
            <table role="table">
              <thead><tr><th scope="col">Row</th>
                {outcomes && <th scope="col">Result</th>}
                {keys.map(key => <th scope="col" key={key}>{key}</th>)}
              </tr></thead>
              <tbody role="rowgroup">
                {records.map((record, i) => (
                  <tr role="row" key={i} data-problem={outcomes?.[i].message ? true : undefined}>
                    <th role="rowheader" scope="row"><span className="csv-row-label">Row </span>{i + 2}</th>
                    {outcomes && <td role="cell" data-column="Result"><span>{outcomes[i].status} {outcomes[i].message}</span></td>}
                    {keys.map(key => <td role="cell" data-column={key} key={key}><span>{record[key] === '' ? <em>Empty text</em> : String(record[key])}</span></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="dialog-actions">
            {outcomes ? <Button onClick={close}>Done</Button> : busy ? (
              <Button disabled={stopping} onClick={() => {
                run.current.abort();
                setStopping(true);
              }}>Stop after current record</Button>
            ) : (
              <>
                <Button variant="ghost" onClick={close}>Cancel</Button>
                <Button variant="outline" onClick={() => setRecords(null)}>Back</Button>
                <Button onClick={submit}>Create {records.length} {records.length === 1 ? 'record' : 'records'}</Button>
              </>
            )}
          </div>
        </>
      )}
    </dialog>
  );
}
