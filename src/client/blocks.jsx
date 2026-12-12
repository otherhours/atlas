import React, { useEffect, useId, useMemo, useState } from 'react';
import { api } from './session.js';
import {
  compareValues,
  isTechnicalField,
  normalizeSearch,
  recordTitle,
  chartDate,
  displayDate,
  displayValue,
  fieldLabel,
  formatNumber,
  today,
} from './format.js';
import { Icon } from './Icons.jsx';
import RecordEditor from './RecordEditor.jsx';
import RecordDetails from './RecordDetails.jsx';
import './records.css';

const PAGE_SIZE = 25;
const CHART_LIMIT = 5000;
export function useRows(viewId, offset, all, revision) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ loading: true });
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const run = async () => {
      setResult({ loading: true });
      const rows = [];
      const limit = all ? 100 : PAGE_SIZE;
      let more = true;
      while (more) {
        const params = new URLSearchParams({
          offset: String(offset + rows.length),
          limit: String(
            all ? Math.min(limit, CHART_LIMIT - rows.length) : limit,
          ),
        });
        const data = await api(
          '/api/views/' + encodeURIComponent(viewId) + '/rows?' + params,
          { signal: controller.signal },
        );
        if (!active) return;
        if (!Array.isArray(data.rows))
          throw new Error('The view returned an invalid result.');
        rows.push(...data.rows);
        more = Boolean(data.hasMore);
        if (!all || !data.rows.length || rows.length >= CHART_LIMIT) break;
      }
      if (active) setResult({ rows, more });
    };
    run().catch((error) => {
      if (active) setResult({ error: error.message });
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [viewId, offset, all, revision, attempt]);
  return { ...result, retry: () => setAttempt((previous) => previous + 1) };
}
export function DataState({ result, empty = 'No records in this view.' }) {
  if (result.error)
    return (
      <div className="notice" role="alert">
        <p>{result.error}</p>
        <button onClick={result.retry}>Try again</button>
      </div>
    );
  if (result.loading)
    return (
      <p className="notice muted" role="status">
        Loading records…
      </p>
    );
  return <p className="notice muted">{empty}</p>;
}
function Heading({ block, icon, extra }) {
  return (
    <div className="panel-head">
      <h2>
        <Icon name={icon} />
        {block.title}
      </h2>
      {extra}
    </div>
  );
}
export function TableBlock({
  block,
  view,
  source,
  revision,
  timeZone,
  onSave,
}) {
  const [offsets, setOffsets] = useState([0]);
  const offset = offsets.at(-1);
  const [editor, setEditor] = useState(null);
  const [announcement, setAnnouncement] = useState('');
  const identity = source.identity || [];
  const guarded =
    identity.length > 0 &&
    source.versionField &&
    [...identity, source.versionField].every((name) =>
      view.select.includes(name),
    );
  const canEdit =
    guarded &&
    source.permissions.includes('update') &&
    source.writable.some(
      (name) =>
        view.select.includes(name) &&
        !identity.includes(name) &&
        name !== source.versionField,
    );
  const canDelete = guarded && source.permissions.includes('delete');
  const result = useRows(view.id, offset, false, revision);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState(null);
  const [selected, setSelected] = useState(null);
  const scopeId = useId();
  const visibleFields = view.select.filter(
    (name) => !isTechnicalField(name, source),
  );
  // For an identifiers-only view the leading key still distinguishes its rows.
  const columns = visibleFields.length
    ? visibleFields
    : view.select.filter((name) => name !== source.versionField);
  const search = normalizeSearch(query);
  const rows = (result.rows || []).map((row, index) => ({ row, index }));
  const matches = rows.filter(
    ({ row }) =>
      !search ||
      columns.some(
        (name) =>
          normalizeSearch(
            displayValue(row[name], source.fields[name], timeZone),
          ).includes(search) ||
          normalizeSearch(row[name] ?? '').includes(search),
      ),
  );
  if (sort)
    matches.sort((a, b) =>
      compareValues(
        a.row[sort.name],
        b.row[sort.name],
        source.fields[sort.name],
        sort.direction,
      ),
    );
  const selectedIndex = matches.findIndex((item) => item.row === selected);
  const guardedRow = (row) =>
    [...identity, source.versionField].every((name) => row[name] != null);
  function sortColumn(name) {
    setSort((current) =>
      current?.name !== name
        ? { name, direction: 'ascending' }
        : current.direction === 'ascending'
          ? { name, direction: 'descending' }
          : null,
    );
  }
  function openEditor(row, operation) {
    setSelected(null);
    setAnnouncement('');
    setEditor({ row, operation });
  }
  return (
    <section className="panel table-panel">
      <Heading block={block} icon="grid" />
      {!identity.length && (
        <p className="notice muted">
          Read-only view without a unique key. Changes to the source can shift
          records between pages.
        </p>
      )}
      {!result.rows?.length ? (
        <DataState result={result} />
      ) : (
        <>
          <div className="atlas-record-tools">
            <label className="atlas-record-search">
              <svg
                viewBox="0 0 20 20"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden="true"
              >
                <circle cx="8.5" cy="8.5" r="5.25" />
                <path d="m12.5 12.5 4 4" />
              </svg>
              <input
                type="search"
                value={query}
                placeholder="Search this page"
                aria-label={'Search ' + block.title + ' on this page'}
                aria-describedby={scopeId}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <span className="record-count" role="status">
              {search
                ? matches.length + ' of ' + rows.length + ' shown'
                : rows.length +
                  (rows.length === 1 ? ' record' : ' records') +
                  ' on this page'}
            </span>
          </div>
          <span className="atlas-a11y" id={scopeId}>
            Search and column sorting apply to the records on this page.
          </span>
          {matches.length === 0 ? (
            <div className="atlas-no-matches">
              <p>No matching records on this page.</p>
              <button type="button" onClick={() => setQuery('')}>
                Clear search
              </button>
            </div>
          ) : (
            <div
              className="table-scroll"
              tabIndex="0"
              role="region"
              aria-label={block.title}
            >
              <table aria-label={block.title}>
                <thead>
                  <tr>
                    {columns.map((name) => (
                      <th
                        key={name}
                        scope="col"
                        className={
                          source.fields[name] === 'number'
                            ? 'numeric'
                            : undefined
                        }
                        aria-sort={
                          sort?.name === name ? sort.direction : undefined
                        }
                      >
                        <button
                          type="button"
                          className="record-sort"
                          onClick={() => sortColumn(name)}
                          title={'Sort this page by ' + fieldLabel(name)}
                          aria-describedby={scopeId}
                        >
                          {fieldLabel(name)}
                          <span aria-hidden="true">
                            {sort?.name === name
                              ? sort.direction === 'ascending'
                                ? ' ↑'
                                : ' ↓'
                              : ' ↕'}
                          </span>
                        </button>
                      </th>
                    ))}
                    <th scope="col">
                      <span className="atlas-a11y">Record actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {matches.map(({ row, index }) => {
                    const title = recordTitle(
                      row,
                      columns,
                      source.fields,
                      timeZone,
                    );
                    return (
                      <tr key={offset + index}>
                        {columns.map((name) => (
                          <td
                            key={name}
                            className={
                              source.fields[name] === 'number'
                                ? 'numeric'
                                : source.fields[name] === 'uuid'
                                  ? 'record-identifier'
                                  : undefined
                            }
                          >
                            {displayValue(
                              row[name],
                              source.fields[name],
                              timeZone,
                            )}
                          </td>
                        ))}
                        <td className="row-actions">
                          <button
                            type="button"
                            className="record-open"
                            aria-label={'View details for ' + title}
                            onClick={() => setSelected(row)}
                          >
                            View
                          </button>
                          {guardedRow(row) && (
                            <>
                              {canEdit && (
                                <button
                                  type="button"
                                  aria-label="Edit record"
                                  onClick={() => openEditor(row, 'update')}
                                >
                                  Edit
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  aria-label="Delete record"
                                  onClick={() => openEditor(row, 'delete')}
                                >
                                  Delete
                                </button>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {selectedIndex >= 0 && (
        <RecordDetails
          title={recordTitle(selected, columns, source.fields, timeZone)}
          group={block.title}
          row={selected}
          source={source}
          fields={view.select}
          timeZone={timeZone}
          onClose={() => setSelected(null)}
          onEdit={
            canEdit && guardedRow(selected)
              ? () => openEditor(selected, 'update')
              : undefined
          }
          onPrevious={
            selectedIndex > 0
              ? () => setSelected(matches[selectedIndex - 1].row)
              : undefined
          }
          onNext={
            selectedIndex + 1 < matches.length
              ? () => setSelected(matches[selectedIndex + 1].row)
              : undefined
          }
          position={selectedIndex + 1}
          total={matches.length}
        />
      )}
      {(offset > 0 || result.more) && (
        <div className="table-foot">
          <span>
            {result.rows?.length
              ? 'Rows ' + (offset + 1) + '–' + (offset + result.rows.length)
              : 'Page ' + (Math.floor(offset / PAGE_SIZE) + 1)}
          </span>
          <div className="pager">
            <button
              type="button"
              aria-label={'Previous page of ' + block.title}
              disabled={offset === 0 || result.loading}
              onClick={() => setOffsets((previous) => previous.slice(0, -1))}
            >
              <Icon name="left" size={15} />
            </button>
            <button
              type="button"
              aria-label={'Next page of ' + block.title}
              disabled={!result.more || !result.rows?.length || result.loading}
              onClick={() =>
                setOffsets((previous) => [
                  ...previous,
                  offset + result.rows.length,
                ])
              }
            >
              <Icon name="arrow" size={15} />
            </button>
          </div>
        </div>
      )}
      {announcement && (
        <p role="status" className="mutation-status">
          {announcement}
        </p>
      )}
      {editor && (
        <RecordEditor
          operation={editor.operation}
          initial={editor.row}
          source={source}
          view={view}
          offset={offset}
          limit={PAGE_SIZE}
          timeZone={timeZone}
          onClose={() => {
            setEditor(null);
            result.retry();
          }}
          onSaved={(deleted) => {
            setEditor(null);
            setAnnouncement(deleted ? 'Record deleted.' : 'Changes saved.');
            if (deleted && result.rows?.length === 1 && offsets.length > 1)
              setOffsets((prev) => prev.slice(0, -1));
            onSave(source.id);
          }}
        />
      )}
    </section>
  );
}

function initialFormValues(fields, source, timeZone) {
  return Object.fromEntries(
    fields.map((name) => [
      name,
      source.fields[name] === 'date'
        ? today(timeZone)
        : source.fields[name] === 'boolean'
          ? false
          : '',
    ]),
  );
}
export function FormBlock({ block, source, onSave, timeZone }) {
  const [values, setValues] = useState(() =>
    initialFormValues(block.fields, source, timeZone),
  );
  const [status, setStatus] = useState({});
  const inputGroup = useId();
  const allowedFields = new Set(source.writable);
  const permitted = block.fields.every((name) => allowedFields.has(name));
  async function save(event) {
    event.preventDefault();
    if (!permitted || status.busy) return;
    setStatus({ busy: true });
    try {
      const record = Object.fromEntries(
        block.fields.map((name) => {
          let value = values[name];
          if (source.fields[name] === 'number') value = Number(value);
          if (source.fields[name] === 'timestamp')
            value = new Date(value).toISOString();
          return [name, value];
        }),
      );
      await api('/api/sources/' + encodeURIComponent(source.id) + '/rows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ record }),
      });
      setValues(initialFormValues(block.fields, source, timeZone));
      setStatus({ success: 'Record saved.' });
      onSave(source.id);
    } catch (error) {
      setStatus({ error: error.message });
    }
  }
  return (
    <section className="panel form-panel">
      <Heading block={block} icon="edit" />
      {!permitted ? (
        <p className="notice muted">This source is read-only.</p>
      ) : (
        <form className="entry-form" onSubmit={save}>
          {block.fields.map((name) => {
            const type = source.fields[name];
            const id = inputGroup + '-' + name;
            const inputType =
              {
                number: 'number',
                date: 'date',
                timestamp: 'datetime-local',
                boolean: 'checkbox',
              }[type] || 'text';
            return (
              <div
                className={
                  'form-field' + (type === 'boolean' ? ' checkbox-field' : '')
                }
                key={name}
              >
                <label htmlFor={id}>
                  {fieldLabel(name)}
                  {type === 'timestamp' && ' (your local time)'}
                </label>
                <input
                  id={id}
                  name={name}
                  type={inputType}
                  required={type !== 'boolean'}
                  step={type === 'number' ? 'any' : undefined}
                  disabled={status.busy}
                  {...(type === 'boolean'
                    ? { checked: values[name] }
                    : { value: values[name] })}
                  onChange={(event) => {
                    setValues({
                      ...values,
                      [name]:
                        type === 'boolean'
                          ? event.target.checked
                          : event.target.value,
                    });
                    setStatus({});
                  }}
                />
              </div>
            );
          })}
          <button className="primary" disabled={status.busy} type="submit">
            {!status.busy && <Icon name="plus" size={16} />}{' '}
            {status.busy ? 'Saving…' : 'Save record'}
          </button>
          {(status.error || status.success) && (
            <p
              role={status.error ? 'alert' : 'status'}
              className={status.error ? 'error-text' : 'success-text'}
            >
              {status.error || status.success}
            </p>
          )}
        </form>
      )}
    </section>
  );
}

function Plot({ points, type, unit, timeZone, title }) {
  const [hovered, setHovered] = useState(null);
  const gid = useId().replace(/:/g, '');
  const W = 720,
    H = 230,
    left = 53,
    right = 17,
    top = 14,
    bottom = 31;
  const x0 = points[0].x,
    x1 = points[points.length - 1].x;
  const ys = points.map((point) => point.y);
  const min = Math.min(...ys),
    max = Math.max(...ys);
  const padding = (max - min) * 0.12 || Math.max(Math.abs(min) * 0.015, 1);
  const low = min - padding,
    high = max + padding,
    floor = H - bottom;
  function coordX(x) {
    return x0 === x1
      ? (W + left - right) / 2
      : left + ((x - x0) * (W - left - right)) / (x1 - x0);
  }
  function coordY(y) {
    return top + ((high - y) * (floor - top)) / (high - low);
  }
  const line = points
    .map(
      (point, i) =>
        (i ? 'L' : 'M') +
        coordX(point.x).toFixed(2) +
        ',' +
        coordY(point.y).toFixed(2),
    )
    .join(' ');
  const area =
    line +
    ' L' +
    coordX(x1) +
    ',' +
    floor +
    ' L' +
    coordX(x0) +
    ',' +
    floor +
    'Z';
  const index =
    hovered === null ? points.length - 1 : Math.min(hovered, points.length - 1);
  const active = points[index];
  function pointAt(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * W;
    let lowIndex = 0,
      highIndex = points.length - 1;
    while (lowIndex < highIndex) {
      const mid = (lowIndex + highIndex) >>> 1;
      if (coordX(points[mid].x) < x) lowIndex = mid + 1;
      else highIndex = mid;
    }
    const previous = Math.max(0, lowIndex - 1);
    setHovered(
      Math.abs(coordX(points[previous].x) - x) <
        Math.abs(coordX(points[lowIndex].x) - x)
        ? previous
        : lowIndex,
    );
  }
  const ticks = Array.from(
    new Set([0, Math.round((points.length - 1) / 2), points.length - 1]),
  );
  return (
    <div
      className="plot"
      tabIndex="0"
      role="group"
      aria-label={title + '. Use arrow keys to inspect data points.'}
      onBlur={() => setHovered(null)}
      onKeyDown={(event) => {
        if (['ArrowLeft', 'ArrowRight'].includes(event.key)) {
          event.preventDefault();
          setHovered(
            Math.max(
              0,
              Math.min(
                points.length - 1,
                index + (event.key === 'ArrowRight' ? 1 : -1),
              ),
            ),
          );
        }
      }}
    >
      <svg
        role="img"
        viewBox={'0 0 ' + W + ' ' + H}
        aria-label={
          title +
          ' from ' +
          displayDate(x0, type, timeZone) +
          ' to ' +
          displayDate(x1, type, timeZone)
        }
        onPointerMove={pointAt}
        onPointerLeave={() => setHovered(null)}
      >
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="#90b779" stopOpacity=".32" />
            <stop offset="1" stopColor="#a6c98f" stopOpacity=".02" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((i) => {
          const y = top + ((floor - top) * i) / 4;
          return (
            <g key={i}>
              <path
                d={'M' + left + ' ' + y + 'H' + (W - right)}
                className="grid-line"
              />
              <text x={left - 10} y={y + 4} textAnchor="end">
                {formatNumber(high - ((high - low) * i) / 4)}
              </text>
            </g>
          );
        })}
        <path d={area} fill={'url(#' + gid + ')'} />
        <path d={line} className="series-line" />
        <circle
          cx={coordX(active.x)}
          cy={coordY(active.y)}
          r="4.2"
          className="series-dot"
        />
        {ticks.map((i) => (
          <text
            key={i}
            x={coordX(points[i].x)}
            y={H - 4}
            textAnchor={
              ticks.length === 1
                ? 'middle'
                : i === 0
                  ? 'start'
                  : i === points.length - 1
                    ? 'end'
                    : 'middle'
            }
          >
            {displayDate(points[i].x, type, timeZone, true)}
          </text>
        ))}
      </svg>
      <div className="plot-caption" aria-live="polite">
        <span className="legend-line" />
        {displayDate(active.x, type, timeZone)}
        <b>
          {formatNumber(active.y)} {unit || ''}
        </b>
      </div>
    </div>
  );
}
export function LineBlock({ block, view, source, revision, timeZone }) {
  const result = useRows(view.id, 0, true, revision);
  const [days, setDays] = useState(0);
  const type = source.fields[block.x];
  const points = useMemo(
    () =>
      (result.rows || [])
        .filter(
          (row) =>
            row[block.y] !== null &&
            row[block.y] !== '' &&
            row[block.y] !== undefined,
        )
        .map((row) => ({
          x: chartDate(row[block.x], type, block.dateFormat),
          y: Number(row[block.y]),
        }))
        .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
        .sort((a, b) => a.x - b.x),
    [result.rows, block.x, block.y, block.dateFormat, type],
  );
  const last = points.at(-1);
  const visible =
    days && last
      ? points.filter((p) => p.x > last.x - days * 86400000)
      : points;
  const change = last && visible.length > 1 ? last.y - visible[0].y : null;
  return (
    <section className="panel chart-panel">
      <Heading
        block={block}
        icon="chart"
        extra={
          <div className="range" aria-label="Chart range">
            {[30, 90, 0].map((d) => (
              <button
                key={d}
                aria-pressed={days === d}
                onClick={() => setDays(d)}
              >
                {d ? d + 'D' : 'All'}
              </button>
            ))}
          </div>
        }
      />
      {block.dateFormat && result.more ? (
        <p role="status" className="notice">
          More records exist beyond the {result.rows.length.toLocaleString()}{' '}
          loaded. A complete text-date series is needed to plot this view.
          Narrow the view or use a database date column.
        </p>
      ) : !visible.length ? (
        <DataState result={result} empty="No dated numeric records to chart." />
      ) : (
        <>
          <div className="chart-summary">
            <div>
              <span className="stat-label">
                {result.more ? 'Latest loaded' : 'Latest'}{' '}
                {fieldLabel(block.y).toLowerCase()}
              </span>
              <strong>
                {formatNumber(last.y)}
                <small>{block.unit}</small>
              </strong>
            </div>
            {change !== null && (
              <div className="change-stat">
                <span className="stat-label">
                  {result.more ? 'Change in loaded period' : 'Period change'}
                </span>
                <b>
                  {change > 0 ? '+' : ''}
                  {formatNumber(change)} {block.unit}
                </b>
              </div>
            )}
          </div>
          <Plot
            key={days}
            points={visible}
            title={block.title}
            type={block.dateFormat ? 'date' : type}
            unit={block.unit}
            timeZone={timeZone}
          />
          {result.more && (
            <p className="chart-note">
              Chart limited to the first {CHART_LIMIT.toLocaleString()} rows in
              this view.
            </p>
          )}
        </>
      )}
      {result.rows && block.dateFormat && !block.unit && (
        <p className="chart-note">Unit unspecified.</p>
      )}
      {result.rows && points.length < result.rows.length && (
        <p className="chart-note">
          {result.rows.length - points.length}{' '}
          {result.rows.length - points.length === 1
            ? 'record omitted'
            : 'records omitted'}{' '}
          due to an invalid or missing date or numeric value.
        </p>
      )}
    </section>
  );
}
