import React, { useMemo, useState } from 'react';
import { DataState, useRows } from './blocks.jsx';
import { fieldLabel, recordTitle } from './format.js';
import RecordDetails from './RecordDetails.jsx';
import { Button } from './primer/button.tsx';
import { scatterData } from './scatter.js';
import './scatter.css';

const number = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 6 });
const precise = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 17 });

export default function ScatterBlock({ block, view, source, revision, timeZone }) {
  const result = useRows(view.id, 0, true, revision);
  const data = useMemo(() => scatterData(result.rows || [], block.x, block.y),
    [result.rows, block.x, block.y]);
  const [cursor, setCursor] = useState(0);
  const [selected, setSelected] = useState(null);
  React.useEffect(() => {
    setCursor(0);
    setSelected(null);
  }, [result.rows]);
  const index = Math.min(cursor, data.points.length - 1);
  const active = data.points[index];
  const xLabel = fieldLabel(block.x);
  const suffix = block.unit ? ' (' + block.unit + ')' : '';
  const field = fieldLabel(block.y);
  const yLabel = field.endsWith(suffix) ? field : field + suffix;
  const title = point => recordTitle(point.row, view.select, source.fields, timeZone);
  const description = point => title(point) + ' · ' + xLabel + ': ' + precise.format(point.row[block.x]) +
    ' · ' + yLabel + ': ' + precise.format(point.row[block.y]);

  function nearest(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width * 100;
    const y = (event.clientY - rect.top) / rect.height * 100;
    let closest = 0, distance = Infinity;
    data.points.forEach((point, i) => {
      // Use screen-space distance so selection stays accurate at any aspect ratio.
      const dx = (5 + point.x * 90 - x) * rect.width;
      const dy = (95 - point.y * 90 - y) * rect.height;
      const next = dx * dx + dy * dy;
      if (next < distance) { closest = i; distance = next; }
    });
    return closest;
  }

  return <section className="panel scatter-panel" aria-label={block.title}>
    <h2>{block.title}</h2>
    {!active ? <DataState result={result} empty="No records with numeric values for both axes." /> : <>
      <div className="scatter-axis-title">{yLabel}</div>
      <div className="scatter-chart">
        <div className="scatter-y-ticks" aria-hidden="true"><span>{number.format(data.y.max)}</span><span>{number.format(data.y.min)}</span></div>
        <div className="scatter-plot" tabIndex={0} role="group"
          aria-label={block.title + '. Use arrow keys to inspect records, and Enter or Space to open details.'}
          onKeyDown={event => {
            if (['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'].includes(event.key)) {
              event.preventDefault();
              const step = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 1;
              setCursor(Math.max(0, Math.min(data.points.length - 1, index + step)));
            } else if (event.key === 'Home' || event.key === 'End') {
              event.preventDefault();
              setCursor(event.key === 'Home' ? 0 : data.points.length - 1);
            } else if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              setSelected(index);
            }
          }}>
          <svg aria-hidden="true"
            onPointerMove={event => { if (event.pointerType !== 'touch') setCursor(nearest(event)); }}
            onClick={event => { const next = nearest(event); setCursor(next); setSelected(next); }}>
            {[5, 50, 95].map(n => <line key={'h' + n} x1="5%" x2="95%" y1={n + '%'} y2={n + '%'} className="scatter-grid" />)}
            {[5, 50, 95].map(n => <line key={'v' + n} y1="5%" y2="95%" x1={n + '%'} x2={n + '%'} className="scatter-grid" />)}
            {data.points.map((point, i) => <circle key={i} cx={5 + point.x * 90 + '%'} cy={95 - point.y * 90 + '%'} r="5" className="scatter-point" vectorEffect="non-scaling-stroke" />)}
            <circle cx={5 + active.x * 90 + '%'} cy={95 - active.y * 90 + '%'} r="7" className="scatter-active" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
        <div className="scatter-x-ticks" aria-hidden="true"><span>{number.format(data.x.min)}</span><span>{number.format(data.x.max)}</span></div>
      </div>
      <div className="scatter-x-title">{xLabel}</div>
      <div className="scatter-inspection">
        <p aria-live="polite">{description(active)} <span>· {index + 1} of {data.points.length}</span></p>
        <Button variant="ghost" size="small" onClick={() => setSelected(index)}>Inspect record</Button>
      </div>
      <p className="scatter-hint">Use arrow keys to explore points. Select a point to inspect its record.</p>
    </>}
    {result.more && <p className="chart-note">Partial chart from {(result.loaded ?? result.rows.length).toLocaleString()} loaded records.</p>}
    {data.omitted > 0 && <p className="chart-note">Excluded {data.omitted.toLocaleString()} {data.omitted === 1 ? 'record' : 'records'} with missing or invalid values.</p>}
    {selected !== null && data.points[selected] && <RecordDetails
      title={title(data.points[selected])} group={block.title} row={data.points[selected].row}
      fields={view.select} source={source} timeZone={timeZone} position={selected + 1} total={data.points.length}
      onClose={() => setSelected(null)}
      onPrevious={selected > 0 ? () => { setSelected(selected - 1); setCursor(selected - 1); } : undefined}
      onNext={selected + 1 < data.points.length ? () => { setSelected(selected + 1); setCursor(selected + 1); } : undefined} />}
  </section>;
}
