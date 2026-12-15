import React, { useState } from 'react';
import { Button } from './primer/button.tsx';
import { Icon } from './Icons.jsx';
import { datedRows, monthShift, monthWindow } from './dateViews.js';
import { displayDate, displayValue, fieldLabel, today } from './format.js';
import './dateViews.css';

const monthName = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });
const weekdays = Array.from({ length: 7 }, (_, i) => weekday.format(Date.UTC(2024, 0, i + 1)));

export function useDateWindow(matches, options, fields, timeZone, offset) {
  const [cursor, setCursor] = useState({});
  if (!options.dated) return null;
  const { start, end, layout } = options;
  const { dated, missing } = datedRows(matches, fields, start, end, timeZone);
  const now = today(timeZone);
  const initial = dated.some(item => item.from <= now && now <= item.until)
    ? now.slice(0, 7) : (dated[0]?.from || now).slice(0, 7);
  const key = JSON.stringify([layout, start, end, offset]);
  const active = cursor.key === key ? cursor : {};
  const month = active.month || initial;
  const window = monthWindow(dated, month);
  const months = [...new Set(dated.flatMap(item => [item.from.slice(0, 7), item.until.slice(0, 7)]))].sort();
  const day = active.day;
  const shown = day === 'missing' ? missing : day ?
    window.items.filter(item => item.left <= day && item.right >= day) : window.items;
  const limit = active.limit || 50;
  const change = (month, day, limit) => setCursor({ key, month, day, limit });
  return { ...window, month, months, day, change, now, missing, initial, count: shown.length,
    rows: shown.slice(0, limit), more: () => change(month, day, limit + 50) };
}

function MonthGrid({ model, heatmap }) {
  const { lead, counts, month, now, day, change } = model;
  const max = Math.max(1, ...counts);
  const [focus, setFocus] = useState(null);
  const current = focus || (typeof day === 'number' ? day : Math.max(1, counts.findIndex(n => n > 0) + 1));
  function navigate(event) {
    const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (!Object.hasOwn(steps, event.key)) return;
    event.preventDefault();
    const cells = [...event.currentTarget.querySelectorAll('button')];
    cells[cells.indexOf(event.target) + steps[event.key]]?.focus();
  }
  return (
    <>
      <div className={'month-grid' + (heatmap ? ' heat-grid' : '')} onKeyDown={navigate}>
        {weekdays.map(label => <span aria-hidden="true" key={label}>{label}</span>)}
        {counts.map((count, i) => {
          const date = month + '-' + String(i + 1).padStart(2, '0');
          return (
            <button type="button" key={date}
              tabIndex={current === i + 1 ? 0 : -1}
              onFocus={() => setFocus(i + 1)}
              style={{ gridColumnStart: i === 0 ? lead + 1 : undefined,
                '--heat': Math.ceil(count / max * 4) * 10 + '%' }}
              aria-current={date === now ? 'date' : undefined}
              aria-pressed={day === i + 1}
              onClick={() => change(month, day === i + 1 ? undefined : i + 1)}>
              <span aria-hidden="true">{i + 1}</span>
              <span className="atlas-a11y">{displayDate(date, 'date')} · </span>
              {count > 0 ? <strong>{count}</strong> : <span className="atlas-a11y">0</span>}
              <span className="atlas-a11y">{count === 1 ? ' record' : ' records'}</span>
            </button>
          );
        })}
      </div>
      {heatmap && <small>Daily records · stronger shading indicates more records · peak {Math.max(...counts)}</small>}
    </>
  );
}

export default function DateViews({ model, options, fields, timeZone, open, name, scope }) {
  const { start, end, title, layout } = options;
  const { day, month, change, rows, now, days, count, missing, initial } = model;
  const timeline = layout === 'timeline' && day !== 'missing';
  const label = monthName.format(Date.parse(month + '-01'));
  return (
    <section className="date-view" aria-label={name + ' ' + layout}>
      <div className="date-toolbar primer-toolbar">
        <h3 aria-live="polite">
          {label}
          {model.months.length > 1 && (
            <>
              <Icon name="down" size={14} />
              <select aria-label="Jump to a month with records" value={month}
                onChange={event => change(event.target.value)}>
                {!model.months.includes(month) && <option value={month}>{label}</option>}
                {model.months.map(value => (
                  <option key={value} value={value}>{monthName.format(Date.parse(value + '-01'))}</option>
                ))}
              </select>
            </>
          )}
        </h3>
        <Button variant="ghost" aria-label="Previous month" disabled={month === '0001-01'}
          onClick={() => change(monthShift(month, -1))}><Icon name="left" /></Button>
        <Button variant="outline" size="small" onClick={() => change(now.slice(0, 7))}>Today</Button>
        <Button variant="ghost" aria-label="Next month" disabled={month === '9999-12'}
          onClick={() => change(monthShift(month, 1))}><Icon name="arrow" /></Button>
      </div>
      <div className="date-scope">
        {fieldLabel(start)}{end && ' – ' + fieldLabel(end)} · {scope}
        {fields[start] === 'timestamp' || fields[end] === 'timestamp' ? ' · ' + timeZone : ''}
      </div>
      {layout !== 'timeline' && <MonthGrid key={month} model={model} heatmap={layout === 'heatmap'} />}
      <div className="primer-toolbar date-count">
        <span role="status">{count} {count === 1 ? 'record' : 'records'} {day === 'missing' ?
          'without valid dates' : day ? 'on ' + displayDate(month + '-' + String(day).padStart(2, '0'), 'date') : 'this month'}</span>
        {day && <Button variant="ghost" size="small" onClick={() => change(month)}>Show month</Button>}
        {missing.length > 0 && day !== 'missing' && (
          <Button variant="outline" size="small" onClick={() => change(month, 'missing')}>
            Missing or invalid dates ({missing.length})
          </Button>
        )}
        {!count && !day && month !== initial && (
          <Button variant="outline" size="small" onClick={() => change(initial)}>Jump to records</Button>
        )}
      </div>
      <div className={timeline ? 'date-list timeline-list' : 'date-list'} style={{ '--days': days }}>
        {timeline && count > 0 && (
          <div className="timeline-axis" aria-hidden="true">
            {[1, 8, 15, 22, days].map(key => <span key={key} style={{ gridColumn: key }}>{key}</span>)}
          </div>
        )}
        {rows.map(({ row, index, left, right }) => {
          const text = displayValue(row[title], fields[title], timeZone);
          return (
            <button type="button" className="record-open" key={index}
              aria-haspopup="dialog" onClick={() => open(row)}>
              <span className="atlas-a11y">View details for </span>
              <span className="date-record">
                <strong>{text}</strong>
                <span>{displayValue(row[start], fields[start], timeZone)}
                  {end && row[end] && ' – ' + displayValue(row[end], fields[end], timeZone)}</span>
              </span>
              {timeline ? (
                <span className="timeline-track" aria-hidden="true">
                  <span style={{ gridColumn: left + ' / ' + (right + 1) }} />
                </span>
              ) : <Icon name="arrow" size={15} />}
            </button>
          );
        })}
      </div>
      {rows.length < count && <Button variant="outline" onClick={model.more}>Show more records ({count - rows.length})</Button>}
    </section>
  );
}
