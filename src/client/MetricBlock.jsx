import React, { useMemo, useState } from 'react';
import { DataState, useRows } from './blocks.jsx';
import { displayDate, recordTitle } from './format.js';
import { metricData, sparkCoordinates } from './metrics.js';
import RecordDetails from './RecordDetails.jsx';
import { Button } from './primer/button.tsx';
import './metrics.css';

const rounded = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const tiny = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 3 });
const formatMetric = value => (Math.abs(value) < .01 ? tiny : rounded).format(value);
const percentage = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });

function Sparkline({ points, calculation }) {
  const coords = useMemo(() => sparkCoordinates(points), [points]);
  const [cursor, setCursor] = useState(null);
  const index = Math.min(cursor ?? points.length - 1, points.length - 1);
  const active = coords[index];
  function inspect(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width * 200;
    let left = 0, right = coords.length - 1;
    while (left < right) {
      const middle = (left + right) >>> 1;
      if (x < (coords[middle].x + coords[middle + 1].x) / 2) right = middle;
      else left = middle + 1;
    }
    setCursor(left);
  }
  const label = point => displayDate(point.day, 'date') + ' · ' + formatMetric(point.value);
  return (
    <div className="metric-history" tabIndex={0} role="group"
      aria-label="Daily values. Use arrow keys to inspect."
      onFocus={() => setCursor(index)} onBlur={() => setCursor(null)}
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        setCursor(Math.max(0, Math.min(points.length - 1, index + (event.key === 'ArrowLeft' ? -1 : 1))));
      }}>
      <svg onPointerDown={inspect} onPointerMove={inspect}
        onPointerLeave={() => setCursor(null)} role="img" aria-label={'Daily ' + calculation.toLowerCase() + ' from ' +
        label(points[0]) + ' to ' + label(points.at(-1))} viewBox="0 0 200 44" preserveAspectRatio="none">
        <polyline fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke"
          strokeLinejoin="round" points={coords.map(({ x, y }) => x + ',' + y).join(' ')} />
        <circle cx={active.x} cy={active.y} r="3" fill="currentColor" />
      </svg>
      <small aria-live="polite">{cursor !== null || points.length === 1 ? label(points[index]) :
        'Daily ' + calculation.toLowerCase() + ' · ' + displayDate(points[0].day, 'date') +
        ' – ' + displayDate(points.at(-1).day, 'date')}</small>
    </div>
  );
}

export default function MetricBlock({ block, view, source, revision, timeZone }) {
  const result = useRows(view.id, 0, true, revision);
  const [selected, setSelected] = useState(null);
  const { value, points, records, omitted } = useMemo(
    () => metricData(result.rows || [], block, source.fields, timeZone),
    [block, result.rows, source.fields, timeZone],
  );
  const position = records.indexOf(selected);
  const ratio = value / block.target;
  return (
    <section className="panel metric-panel" aria-label={block.title}>
      <h2>{block.title}</h2>
      {!result.rows || value === null ? (
        <DataState result={result} empty={records.length ? 'Result is outside the numeric range.' : 'No matching values.'} />
      ) : (
        <>
          <div className="metric-value">
            <strong title={String(value)}>{formatMetric(value)}</strong>
            {block.unit && <span>{block.unit}</span>}
          </div>
          {block.target && (
            <div className="metric-goal">
              <progress aria-label={block.title + ' progress'} max={block.target}
                value={Math.min(block.target, Math.max(0, value))} />
              <small>{Number.isFinite(ratio) && percentage.format(ratio) + ' of '}
                target {formatMetric(block.target)} {block.unit}</small>
            </div>
          )}
          {points.length > 0 && <Sparkline points={points} calculation={block.calculation} />}
          <div className="metric-footer">
            <small>{block.calculation}{result.more && ' · partial'}</small>
            {records.length > 0 && (
              <Button variant="ghost" size="small" onClick={() => setSelected(records[0])}>
                Inspect {records.length.toLocaleString()} {records.length === 1 ? 'record' : 'records'}
              </Button>
            )}
          </div>
        </>
      )}
      {result.more && <p className="chart-note">Partial result from {(result.loaded ?? result.rows.length).toLocaleString()} loaded records.</p>}
      {omitted > 0 && <p className="chart-note">Excluded {omitted} {omitted === 1 ? 'record' : 'records'} with missing or invalid values.</p>}
      {position >= 0 && (
        <RecordDetails title={recordTitle(selected, view.select, source.fields, timeZone)}
          group={block.title} row={selected} fields={view.select} source={source} timeZone={timeZone}
          position={position + 1} total={records.length} onClose={() => setSelected(null)}
          onPrevious={position > 0 ? () => setSelected(records[position - 1]) : undefined}
          onNext={position + 1 < records.length ? () => setSelected(records[position + 1]) : undefined} />
      )}
    </section>
  );
}
