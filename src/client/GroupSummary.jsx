import React, { useState } from 'react';
import { fieldLabel, displayValue } from './format.js';
import { calculations, summarize } from './summary.js';
import { Select } from './primer/select.tsx';
import { Button } from './primer/button.tsx';

const number = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 15 });

export function SummaryControls({ columns, fields, config, setConfig }) {
  const numeric = columns.filter(key => fields[key] === 'number');
  const { calculation, group, measure } = config;
  return (
    <div className="primer-toolbar summary-controls">
      <label className="primer-field">
        Calculate
        <Select value={calculation || ''} onChange={e => setConfig({
          ...config, calculation: e.target.value,
          measure: e.target.value === 'Count' ? undefined :
            numeric.includes(measure) ? measure : numeric[0],
        })}>
          <option value="">None</option>
          {calculations.filter(op => numeric.length || op === 'Count').map(op =>
            <option key={op}>{op}</option>)}
        </Select>
      </label>
      {calculation && calculation !== 'Count' && (
        <label className="primer-field">
          Numeric column
          <Select value={measure || ''} onChange={e => setConfig({ ...config, measure: e.target.value })}>
            {numeric.map(key => <option key={key} value={key}>{fieldLabel(key)}</option>)}
          </Select>
        </label>
      )}
      {calculation && (
        <label className="primer-field">
          Group by
          <Select value={group || ''} onChange={e => setConfig({ ...config, group: e.target.value })}>
            <option value="">No grouping</option>
            {columns.map(key => <option key={key} value={key}>{fieldLabel(key)}</option>)}
          </Select>
        </label>
      )}
    </div>
  );
}

export default function GroupSummary({ matches, config, columns, fields, full, partial, timeZone }) {
  const [limit, setLimit] = useState(8);
  const { calculation, group, measure } = config;
  if (!matches.length || !calculations.includes(calculation) ||
      (group && !columns.includes(group)) ||
      (calculation !== 'Count' && (!columns.includes(measure) || fields[measure] !== 'number')))
    return null;
  const groups = summarize(matches, group, measure, calculation);
  const label = calculation === 'Count' ? 'Record count' : calculation + ' · ' + fieldLabel(measure);
  return (
    <section className="group-summary" aria-label="Calculation results">
      <header>
        <strong>{label}{group && ' by ' + fieldLabel(group)}</strong>
        <small>{partial ? 'Partial results · loaded matches only' : full ? 'All loaded matches' : 'This page only'}</small>
      </header>
      <dl>
        {groups.slice(0, limit).map(({ key, rows, value }, i) => (
          <div key={i}>
            <dt>
              {group ? displayValue(key, fields[group], timeZone) : 'All matches'}
              {calculation !== 'Count' && <small> · {rows} {rows === 1 ? 'record' : 'records'}</small>}
            </dt>
            <dd>{value == null ? '—' : number.format(value)}</dd>
          </div>
        ))}
      </dl>
      {groups.length > limit && (
        <Button variant="ghost" size="small" onClick={() => setLimit(limit + 20)}>
          More groups ({groups.length - limit} remaining)
        </Button>
      )}
    </section>
  );
}
