import React, { useMemo, useState } from 'react';
import { DashboardRows, useRemoteRows } from './rows.js';
import { datedRows } from './dateViews.js';
import { fieldLabel } from './format.js';
import { Button } from './primer/button.tsx';
import { Select } from './primer/select.tsx';
import { Input } from './primer/input.tsx';

export const categoryOf = value => value === '' ? null : value ?? null;

export default function DashboardFilter({ filter, children, ...props }) {
  return filter ? <FilteredView filter={filter} {...props}>{children}</FilteredView> : children;
}

function FilteredView({ filter, manifest, revision, versions, children }) {
  const view = manifest.views.find(item => item.id === filter.view);
  const source = manifest.sources.find(item => item.id === view.source);
  const result = useRemoteRows(view.id, 0, true, revision + ':' + (versions[source.id] || 0));
  const [category, choose] = useState(undefined);
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const timeZone = manifest.timeZone || manifest.timezone;
  const active = category !== undefined || !!from || !!until;
  const reversed = from && until && from > until;
  const days = useMemo(() => {
    if (!filter.date || !result.rows) return null;
    const items = result.rows.map(row => ({ row }));
    const { dated } = datedRows(items, source.fields, filter.date, null, timeZone);
    return new Map(dated.map(item => [item.row, item.from]));
  }, [result.rows, filter.date, source.fields, timeZone]);
  const options = useMemo(() => {
    if (!filter.category) return [];
    const unique = new Set((result.rows || []).map(row => categoryOf(row[filter.category])));
    if (category !== undefined) unique.add(category);
    return [...unique].sort((a, b) => String(a).localeCompare(String(b)));
  }, [result.rows, filter.category, category]);
  const filtered = useMemo(() => {
    if (!active || !result.rows) return result.rows;
    return result.rows.filter(row => {
      if (category !== undefined && categoryOf(row[filter.category]) !== category) return false;
      if (!from && !until) return true;
      const day = days.get(row);
      return day && (!from || day >= from) && (!until || day <= until);
    });
  }, [active, result.rows, filter.category, category, from, until, days]);
  const matches = useMemo(() => new Set(filtered), [filtered]);
  function clear() {
    choose(undefined);
    setFrom('');
    setUntil('');
  }
  const shared = {
    view: view.id, result, filtered: { ...result, rows: filtered, loaded: result.rows?.length },
    includes: row => matches.has(row), key: JSON.stringify([category !== undefined, category, from, until]),
    active, category, choose, clear, field: filter.category,
  };
  return <DashboardRows.Provider value={shared}>
    <div role="group" aria-label="Dashboard filters" className="dashboard-filter primer-toolbar">
      <div><strong>{source.label}</strong>
        <p role="status">{reversed ? 'End date must follow or equal start date.' :
          result.rows && filtered.length + ' of ' + result.rows.length.toLocaleString() +
          (result.more ? ' loaded · partial' : ' records')}</p>
      </div>
      {filter.category && <label className="primer-field">
        {fieldLabel(filter.category)}
        <Select value={category === undefined ? '' : JSON.stringify(category)}
          onChange={event => choose(event.target.value ? JSON.parse(event.target.value) : undefined)}>
          <option value="">All</option>
          {options.map(value => <option key={JSON.stringify(value)} value={JSON.stringify(value)}>
            {value ?? 'Uncategorized'}
          </option>)}
        </Select>
      </label>}
      {filter.date && <>
        <label className="primer-field">From
          <Input type="date" aria-label={fieldLabel(filter.date) + ' from'} value={from} onChange={event => setFrom(event.target.value)} />
        </label>
        <label className="primer-field">Through
          <Input type="date" value={until} aria-invalid={!!reversed} onChange={event => setUntil(event.target.value)} />
        </label>
      </>}
      <Button variant="ghost" size="small" disabled={!active} onClick={clear}>Clear dashboard filters</Button>
    </div>
    {children}
  </DashboardRows.Provider>;
}
