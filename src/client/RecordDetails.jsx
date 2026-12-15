import { api } from './session.js';
import { compareValues, matchesType } from '../server/query.mjs';
import React, { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './Icons.jsx';
import { Button } from './primer/button.tsx';
import { displayValue, fieldLabel, isTechnicalField, recordTitle } from './format.js';

function FieldList({ fields, row, source, timeZone }) {
  return (
    <dl className="atlas-details-fields">
      {fields.map((name) => (
        <div key={name}>
          <dt>{fieldLabel(name)}</dt>
          <dd
            className={
              source.fields[name] === 'uuid' ? 'record-identifier' : undefined
            }
          >
            {displayValue(row[name], source.fields[name], timeZone)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function RecordDetails({
  manifest,
  related,
  sections = [],
  title,
  group,
  row,
  source,
  fields,
  timeZone,
  onClose,
  onEdit,
  onPrevious,
  onNext,
  position,
  total,
}) {
  const ref = useRef(null);
  const heading = useId();
  const closeButton = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    closeButton.current?.focus();
    return () => {
      if (typeof dialog.close === 'function') dialog.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  const assigned = new Set(sections.flatMap(section => section.fields));
  const remaining = fields.filter(name => !assigned.has(name));
  const technical = remaining.filter((name) => isTechnicalField(name, source));
  const regular = remaining.filter((name) => !technical.includes(name));
  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      className="primer-dialog record-dialog atlas-record-details"
      onCancel={(event) => {
        event.stopPropagation();
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          event.stopPropagation();
          const navigate = event.key === 'ArrowLeft' ? onPrevious : onNext;
          if (navigate) {
            if (event.target.closest('.atlas-details-body')) closeButton.current?.focus();
            navigate();
          }
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <header className="atlas-details-head">
        <p>{group}</p>
        <Button
          variant="ghost"
          ref={closeButton}
          aria-label="Close record details"
          title="Close record details"
          onClick={onClose}
        >
          <Icon name="close" />
        </Button>
      </header>
      <div className="atlas-details-body" key={position}>
        <h2 id={heading}>{title}</h2>
        {sections.map(section => (
          <section key={section.fields[0]} className="detail-section">
            <h3>{section.title}</h3>
            <FieldList fields={section.fields} row={row} source={source} timeZone={timeZone} />
          </section>
        ))}
        {regular.length > 0 && (
          <div className="detail-section">
            {sections.length > 0 && <h3>Other fields</h3>}
            <FieldList fields={regular} row={row} source={source} timeZone={timeZone} />
          </div>
        )}
        {related?.map(link => (
          <RelatedRecords key={link.title} link={link} value={row[link.field]}
            manifest={manifest} timeZone={timeZone} />
        ))}
        {technical.length > 0 && (
          <details className="atlas-details-identifiers">
            <summary>Record identifiers</summary>
            <FieldList
              fields={technical}
              row={row}
              source={source}
              timeZone={timeZone}
            />
          </details>
        )}
      </div>
      <footer className="atlas-details-footer">
        <div className="primer-toolbar">
          <Button
            variant="outline"
            aria-label="Previous record"
            title="Previous record"
            disabled={!onPrevious}
            onClick={onPrevious}
          >
            <Icon name="left" />
          </Button>
          <span aria-live="polite">
            {position} of {total}
          </span>
          <Button
            variant="outline"
            aria-label="Next record"
            title="Next record"
            disabled={!onNext}
            onClick={onNext}
          >
            <Icon name="arrow" />
          </Button>
        </div>
        {onEdit && (
          <Button onClick={onEdit}>
            <Icon name="edit" />
            Edit record
          </Button>
        )}
      </footer>
    </dialog>
  );
}

// Fetch only the configured projection. Keep the join value out of URLs and
// storage, and pause long scans so a drawer never reads an entire large view.
function RelatedRecords({ link, value, manifest, timeZone }) {
  const view = manifest.views.find(item => item.id === link.view);
  const source = manifest.sources.find(item => item.id === view.source);
  const type = source.fields[link.target];
  const [records, setRecords] = useState([]);
  const [offset, setOffset] = useState(0);
  const [more, setMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [index, setIndex] = useState(null);
  const pending = useRef(null);
  const trigger = useRef(null);
  const section = useRef(null);
  const focusIndex = useRef(null);
  useEffect(() => {
    if (loading || focusIndex.current === null) return;
    const target = section.current.querySelectorAll('[data-related]')[focusIndex.current];
    (target || trigger.current || section.current).focus();
    focusIndex.current = null;
  }, [loading]);
  useEffect(() => () => pending.current?.abort(), []);
  if (!matchesType(type, value)) return null;

  async function scan() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError(false);
    let cursor = offset;
    try {
      for (let batch = 0; batch < 5; batch++) {
        const { rows, hasMore } = await api('/api/views/' + encodeURIComponent(view.id) + '/rows', {
          signal: controller.signal, page: { offset: cursor, limit: 100 },
        });
        if (controller.signal.aborted) return;
        if (!Array.isArray(rows) || (!rows.length && hasMore)) throw new Error('Invalid result');
        const hits = rows.filter(row => matchesType(type, row[link.target]) &&
          compareValues(type, value, row[link.target]) === 0);
        cursor += rows.length;
        setRecords(previous => [...previous, ...hits]);
        setOffset(cursor);
        setMore(Boolean(hasMore));
        if (!hasMore || hits.length) break;
      }
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) {
        if (document.activeElement === trigger.current) focusIndex.current = records.length;
        setLoading(false);
      }
    }
  }

  const title = row => recordTitle(row, view.select, source.fields, timeZone);
  return (
    <section ref={section} tabIndex={-1} className="detail-section related-records" aria-label={link.title}>
      <h3>{link.title}</h3>
      {records.map((record, i) => (
        <Button key={i} data-related="" variant="ghost" onClick={() => setIndex(i)}>
          {title(record)} <Icon name="arrow" />
        </Button>
      ))}
      <span role="status">
        {loading ? 'Looking for matches…' : error ? 'Could not load related records.' :
          more && offset ? records.length + ' matches in ' + offset + ' rows checked' :
          !more && !records.length ? 'No related records in this view.' : ''}
      </span>
      {(more || loading) && (
        <Button ref={trigger} variant="outline" aria-disabled={loading} onClick={scan}>
          {error ? 'Retry' : offset ? 'Check more rows' : 'Show ' + link.title}
        </Button>
      )}
      {index !== null && (
        <RecordDetails title={title(records[index])} group={link.title} row={records[index]}
          source={source} fields={view.select} timeZone={timeZone}
          position={index + 1} total={records.length}
          onClose={() => setIndex(null)}
          onPrevious={index > 0 ? () => setIndex(index - 1) : undefined}
          onNext={index + 1 < records.length ? () => setIndex(index + 1) : undefined} />
      )}
    </section>
  );
}
