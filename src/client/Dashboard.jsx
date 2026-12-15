import React, { useCallback, useMemo, useState } from 'react';
import { Button } from './primer/button.tsx';
import { Input } from './primer/input.tsx';
import { Select } from './primer/select.tsx';
import { Icon } from './Icons.jsx';
import { useRemoteRows } from './rows.js';
import { DataState } from './blocks.jsx';
import { chartDate, displayValue, isOpenTask, today } from './format.js';
import { supportsUpcoming } from '../server/query.mjs';

export function LayoutTools({ block, index, length, change, width }) {
  return (
    <div className="layout-tools primer-toolbar">
      <span>{block.title}</span>
      <Select
        aria-label={'Width of ' + block.title}
        value={width}
        onChange={(e) => change({ width: Number(e.target.value) })}
      >
        {[
          [4, 'Third'],
          [5, 'Narrow'],
          [6, 'Half'],
          [7, 'Wide'],
          [8, 'Two thirds'],
          [12, 'Full'],
        ].map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Select>
      <Button
        variant="ghost"
        disabled={!index}
        aria-label={'Move ' + block.title + ' earlier'}
        onClick={() => change({ move: -1 })}
      >
        <Icon name="up" />
      </Button>
      <Button
        variant="ghost"
        disabled={index === length - 1}
        aria-label={'Move ' + block.title + ' later'}
        onClick={() => change({ move: 1 })}
      >
        <Icon name="down" />
      </Button>
    </div>
  );
}

export function SectionPicker({ page, active, choose, database }) {
  const [query, setQuery] = useState('');
  const matching = page.blocks.filter((block) =>
    block.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <div className="section-picker primer-toolbar">
      {database && (
        <label className="table-finder">
          <Icon name="search" size={16} />
          <Input
            type="search"
            placeholder="Find a table"
            aria-label="Find a table"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuery('');
              if (e.key === 'Enter' && matching.length) {
                choose(matching[0].id);
                setQuery('');
              }
            }}
          />
        </label>
      )}
      <label className="section-label">
        {database ? 'Table' : 'Section'}
        <Select
          aria-label={database ? 'Table section' : 'Section'}
          value={active.id}
          onChange={(e) => {
            choose(e.target.value);
            setQuery('');
          }}
        >
          {page.blocks.map((block) => (
            <option value={block.id} key={block.id}>
              {block.title}
            </option>
          ))}
        </Select>
      </label>
      {database && <span className="scope-note">{page.blocks.length} tables</span>}
      {query && (
        <div className="finder-results primer-menu">
          {matching.length ? (
            matching.map((block) => (
              <Button
                variant="ghost"
                key={block.id}
                onClick={() => {
                  choose(block.id);
                  setQuery('');
                }}
              >
                <Icon name="grid" size={16} />
                {block.title}
              </Button>
            ))
          ) : (
            <p role="status">No matching tables</p>
          )}
        </div>
      )}
    </div>
  );
}

function dateValue(row, field, type) {
  if (!field) return NaN;
  return chartDate(row[field], type, type === 'text' ? 'iso-or-english-month' : undefined);
}

export function Preview({ block, source, view, revision, timeZone, go }) {
  const account = block.id === 'accounts';
  const task = block.id === 'tasks';
  const upcoming = task && supportsUpcoming(view, source);
  const field = (...names) => names.find((name) => view.select.includes(name));
  const main =
    field('account', 'Accounts', 'task', 'Work Item', 'decision', 'Decision') || view.select[0];
  const value = field('balance_usd', 'Current Balance');
  const date = field('due_at', 'Do Date', 'decided_on', 'Date', 'as_of');
  const type = source.fields[date];
  const format = (row, key) => displayValue(row[key], source.fields[key], timeZone);
  const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  const asDate = (row) => dateValue(row, date, type);
  const start = today(timeZone);
  const calendarDay = useMemo(() => {
    const formatter = type === 'timestamp' ? new Intl.DateTimeFormat('sv-SE', { timeZone }) : null;
    return instant => formatter ? formatter.format(instant) : new Date(instant).toISOString().slice(0, 10);
  }, [type, timeZone]);
  const eligibleTask = useCallback(row => {
    const instant = dateValue(row, date, type);
    return isOpenTask(row) && Number.isFinite(instant) && calendarDay(instant) >= start;
  }, [date, type, calendarDay, start]);
  const result = useRemoteRows(view.id, 0, true, revision, upcoming ? eligibleTask : null);
  const rows = result.rows || [];
  const sum =
    value === 'balance_usd' && !result.more && rows.every((row) => Number.isFinite(row[value]))
      ? rows.reduce((total, row) => total + row[value], 0)
      : null;
  // Only represent shares when the entire, non-negative balance fits the legend.
  const allocation = sum > 0 && rows.length <= 4 && rows.every((row) => row[value] >= 0);
  const scheduled =
    task && date && (type !== 'text' || rows.some((row) => Number.isFinite(asDate(row))));
  let items = rows;
  if (scheduled) {
    items = rows.filter(eligibleTask).sort((a, b) => asDate(a) - asDate(b));
  } else if (!account && !task && date) {
    items = [...rows].sort(
      (a, b) =>
        (Number.isFinite(asDate(b)) ? asDate(b) : -Infinity) -
        (Number.isFinite(asDate(a)) ? asDate(a) : -Infinity),
    );
  }
  const incomplete = task && result.more ? 'Task list incomplete. Open the full view to check later tasks.' : null;
  const title = task && !scheduled ? 'Work items' : block.title;
  const href = '/pages/' + block.page + '?section=' + encodeURIComponent(block.section);
  return (
    <section className={'panel preview preview-' + block.id}>
      <div className="panel-head">
        <h2>
          <Icon name={account ? 'finance' : task ? 'planning' : 'logs'} />
          {title}
        </h2>
        <a
          className="primer-button primer-button-ghost icon-action"
          aria-label={'Open ' + title}
          href={href}
          onClick={go}
        >
          <Icon name="external" size={17} />
        </a>
      </div>
      {!items.length ? (
        <DataState
          result={result}
          empty={incomplete ?? (scheduled ? 'No upcoming tasks.' : 'No records in this view.')}
        />
      ) : (
        <>
          {account && sum !== null && (
            <div className="balance">
              <span>Combined balance</span>
              <strong>{usd.format(sum)}</strong>
              {allocation && (
                <div className="allocation" aria-hidden="true">
                  {items.map((row, index) => (
                    <span key={index} style={{ flex: row[value] / sum }} />
                  ))}
                </div>
              )}
            </div>
          )}
          <ul className="primer-list">
            {items.slice(0, account ? 4 : 5).map((row, index) => {
              const due = Number.isFinite(asDate(row));
              return (
                <li className="primer-row" key={index}>
                  <span className="preview-mark" aria-hidden="true">
                    {account ? (
                      allocation ? (
                        <i />
                      ) : (
                        <Icon name="finance" size={16} />
                      )
                    ) : (
                      <Icon name={task ? 'planning' : 'check'} size={15} />
                    )}
                  </span>
                  <span className="preview-name primer-row-title">{format(row, main)}</span>
                  {account && value ? (
                    <b className="primer-row-meta">
                      {value === 'balance_usd' && Number.isFinite(row[value])
                        ? usd.format(row[value])
                        : format(row, value)}
                    </b>
                  ) : (
                    date && (
                      <time className="primer-row-meta">
                        {due && calendarDay(asDate(row)) === start
                          ? 'Today'
                          : due
                            ? new Intl.DateTimeFormat('en-US', {
                                month: 'short',
                                day: 'numeric',
                                timeZone: type === 'timestamp' ? timeZone : 'UTC',
                              }).format(asDate(row))
                            : format(row, date)}
                      </time>
                    )
                  )}
                </li>
              );
            })}
          </ul>
          {result.more && <p className="chart-note">{incomplete ?? 'Showing a sample of loaded records.'}</p>}
          <a className="preview-more primer-button primer-button-ghost" href={href} onClick={go}>
            {account ? 'View finances' : task ? 'View tasks' : 'Review decisions'}{' '}
            <Icon name="arrow" size={14} />
          </a>
        </>
      )}
    </section>
  );
}
