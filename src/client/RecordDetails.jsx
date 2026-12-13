import React, { useEffect, useId, useRef } from 'react';
import { Icon } from './Icons.jsx';
import { Button } from './primer/button.tsx';
import { displayValue, fieldLabel, isTechnicalField } from './format.js';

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
  const technical = fields.filter((name) => isTechnicalField(name, source));
  const regular = fields.filter((name) => !technical.includes(name));
  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      className="primer-dialog record-dialog atlas-record-details"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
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
        <FieldList
          fields={regular}
          row={row}
          source={source}
          timeZone={timeZone}
        />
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
