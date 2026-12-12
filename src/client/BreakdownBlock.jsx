import React from 'react';
import { DataState, useRows } from './blocks.jsx';
import { Icon } from './Icons.jsx';
import { formatNumber } from './format.js';

export function BreakdownBlock({ block, view, revision }) {
  const result = useRows(view.id, 0, true, revision);
  const totals = new Map();
  let omitted = 0;
  for (const row of result.rows || []) {
    const amount = row[block.value];
    if (!Number.isFinite(amount)) {
      omitted += 1;
      continue;
    }
    const category = row[block.group];
    totals.set(category, (totals.get(category) || 0) + amount);
  }
  const groups = [...totals.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const maximum = groups.reduce((max, [, value]) => Math.max(max, Math.abs(value)), 0);
  const signed = groups.some(([, value]) => value < 0);
  return <section className="panel breakdown">
    <div className="panel-head"><h2><Icon name="chart"/>{block.title}</h2></div>
    {groups.length ? <dl aria-label={block.title}>{groups.map(([category, value]) => {
      const width = maximum ? Math.abs(value) / maximum * (signed ? 50 : 100) : 0;
      const start = signed ? (value < 0 ? 50 - width : 50) : 0;
      return <div className="breakdown-row" key={JSON.stringify(category ?? null)}>
        <dt>{category ?? 'Uncategorized'}</dt>
        <dd><span className={'bar-track' + (signed ? ' diverging' : '')} aria-hidden="true">
          <i style={{left:start+'%',width:width+'%'}}/>
        </span><span>{formatNumber(value)} {block.unit}</span></dd>
      </div>;
    })}</dl> : <DataState result={result} empty="No numeric records in this view."/>}
    {result.more && <p className="chart-note">Partial sums for the {result.rows.length.toLocaleString()} loaded records.</p>}
    {omitted > 0 && <p className="chart-note">{omitted} records without a numeric amount were excluded.</p>}
  </section>;
}
