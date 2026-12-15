import { useDashboard } from './rows.js';
import { categoryOf } from './DashboardFilter.jsx';
import { Button } from './primer/button.tsx';
import React, { useMemo, useState } from 'react';
import { DataState, useRows } from './blocks.jsx';
import { Icon } from './Icons.jsx';
import { formatNumber, recordTitle } from './format.js';
import RecordDetails from './RecordDetails.jsx';

const colors = [
  'var(--primer-color-chart-series-1)', 'var(--primer-color-chart-series-2)',
  '#258f8b', '#9173bf', '#bd8041', '#527dc3',
];
const share = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });

function categories(rows, block) {
  const totals = new Map();
  let omitted = 0;
  for (const row of rows) {
    const amount = row[block.value];
    if (!Number.isFinite(amount)) {
      omitted++;
      continue;
    }
    const category = categoryOf(row[block.group]);
    if (!totals.has(category)) totals.set(category, { category, value: 0, records: [] });
    const group = totals.get(category);
    group.value += amount;
    group.records.push(row);
  }
  const groups = [...totals.values()].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const maximum = Math.abs(groups[0]?.value || 0);
  const signed = groups.some(group => group.value < 0);
  const total = groups.reduce((sum, group) => sum + group.value, 0);
  return { groups, maximum, signed, total, omitted };
}

function Ring({ groups, total, unit }) {
  let offset = 0;
  const segments = groups.map(({ value }, i) => {
    const start = offset;
    offset += value / total * 100;
    return colors[i] + ' ' + start + '% ' + offset + '%';
  });
  return <div className="share-ring" aria-hidden="true"
    style={{ background: 'conic-gradient(' + segments.join(',') + ')' }}>
    <span>{formatNumber(total)}<small>{unit}</small></span>
  </div>;
}

export function BreakdownBlock({ block, view, source, revision, timeZone }) {
  const dashboard = useDashboard(view.id);
  const result = useRows(view.id, 0, true, revision);
  const [selected, setSelected] = useState(null);
  const { groups, maximum, signed, total, omitted } = useMemo(
    () => categories(result.rows || [], block), [result.rows, block],
  );
  const group = selected && groups.find(item => item.records.includes(selected));
  const position = group?.records.indexOf(selected);
  const donut = block.type === 'donut';
  const ring = donut && !signed && total > 0 && Number.isFinite(total) && groups.length <= colors.length;
  return <section className="panel breakdown" aria-label={block.title}>
    <div className="panel-head"><h2><Icon name="chart"/>{block.title}</h2></div>
    {!groups.length ? <DataState result={result} empty="No numeric records in this view."/> :
      !Number.isFinite(maximum) ? <p className="notice">Category totals exceed the numeric range.</p> :
      <>
        {donut && !ring && <p className="chart-note">
          Showing bars. Shares require up to six nonnegative categories and a finite positive total.
        </p>}
        <div className={ring ? 'share-layout' : undefined}>
          {ring && <Ring groups={groups} total={total} unit={block.unit} />}
          <dl aria-label={block.title}>{groups.map(({ category, value, records }, i) => {
            const width = maximum ? Math.abs(value) / maximum * (signed ? 50 : 100) : 0;
            const start = signed ? (value < 0 ? 50 - width : 50) : 0;
            return <div className="breakdown-row" key={JSON.stringify(category)}>
              <dt>
                {ring && <i aria-hidden="true" style={{ background: colors[i] }} />}
                <button type="button" aria-haspopup="dialog" onClick={() => setSelected(records[0])}>
                  {category ?? 'Uncategorized'}
                </button>
                {dashboard?.field === block.group && (
                  <Button variant="ghost" size="small" aria-label={'Filter dashboard by ' + (category ?? 'Uncategorized')}
                    aria-pressed={dashboard.category === category}
                    onClick={() => dashboard.choose(dashboard.category === category ? undefined : category)}>
                    <Icon name="sliders" size={16} />
                  </Button>
                )}
              </dt>
              <dd>{ring ? <span>{share.format(value / total)}</span> :
                <span className={'bar-track' + (signed ? ' diverging' : '')} aria-hidden="true">
                  <i style={{ left: start + '%', width: width + '%' }}/>
                </span>}
                <span>{formatNumber(value)} {block.unit}</span>
              </dd>
            </div>;
          })}</dl>
        </div>
      </>}
    {result.more && <p className="chart-note">Partial sums for the {(result.loaded ?? result.rows.length).toLocaleString()} loaded records.</p>}
    {omitted > 0 && <p className="chart-note">{omitted} records without a numeric amount were excluded.</p>}
    {group && <RecordDetails title={recordTitle(selected, view.select, source.fields, timeZone)}
      group={group.category ?? 'Uncategorized'} row={selected} fields={view.select} source={source}
      timeZone={timeZone} position={position + 1} total={group.records.length} onClose={() => setSelected(null)}
      onPrevious={position > 0 ? () => setSelected(group.records[position - 1]) : undefined}
      onNext={position + 1 < group.records.length ? () => setSelected(group.records[position + 1]) : undefined} />}
  </section>;
}
