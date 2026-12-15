import DateViews, { useDateWindow } from './DateViews.jsx';
import CardViews, { cardOptions, groupCards } from './CardViews.jsx';
import CsvImport from './CsvImport.jsx';
import BulkEditor from './BulkEditor.jsx';
import { rowKey } from '../server/query.mjs';
import { editableFields, guardedRow as hasRevision, sameRecord } from './mutations.js';
import { navigateTable } from './tableKeyboard.js';
import GroupSummary from './GroupSummary.jsx';
import { Button } from './primer/button.tsx';
import { Input } from './primer/input.tsx';
import { Select } from './primer/select.tsx';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { convertWeight, measurementStats } from './measurements.js';
import { usePreference } from './preferences.js';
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
import {
  TableTools,
  NarrowTableTools,
  ColumnHandle,
} from './TableTools.jsx';
import { compileFilter, restoreFilter } from './filters.js';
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
        const data = await api(
          '/api/views/' + encodeURIComponent(viewId) + '/rows',
          {
            signal: controller.signal,
            page: {
              offset: offset + rows.length,
              limit: all ? Math.min(limit, CHART_LIMIT - rows.length) : limit,
            },
          },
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
        <Button variant="outline" onClick={result.retry}>
          Try again
        </Button>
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
// Use styling only for known field types and labels. Imported values stay intact.
function columnKind(name, type) {
  if (type === 'number' || /^(amount|cost|current balance)$/i.test(name))
    return 'numeric';
  if (type === 'uuid') return 'record-identifier';
  if (
    type === 'date' ||
    type === 'timestamp' ||
    /^(date|do date|next pay|last check-in|publish date)$/i.test(name)
  )
    return 'calendar';
  if (/^(status|state)$/i.test(name)) return 'status';
  return 'text';
}

function CellValue({ kind, value, type, timeZone }) {
  const label = displayValue(value, type, timeZone);
  if (value == null || value === '')
    return <span className="empty-value">{label}</span>;
  if (kind === 'status' && label.length <= 30) {
    const state = label.trim().toLowerCase();
    const tone = [
      'complete',
      'completed',
      'done',
      'watched',
      'closed',
    ].includes(state)
      ? 'complete'
      : ['in progress', 'active', 'open', 'watching'].includes(state)
        ? 'active'
        : ['pending', 'waiting', 'on hold'].includes(state)
          ? 'pending'
          : 'neutral';
    return <span className={'record-status ' + tone}>{label}</span>;
  }
  if (kind === 'text' || kind === 'record-identifier') {
    return (
      <span className="cell-text" title={label}>
        {label}
      </span>
    );
  }
  return label;
}

export function TableBlock({
  manifest,
  block,
  view,
  source,
  revision,
  timeZone,
  onSave,
  scope,
}) {
  const [offsets, setOffsets] = useState([0]);
  const offset = offsets.at(-1);
  const [editor, setEditor] = useState(null);
  const [checked, setChecked] = useState(null);
  const [importing, setImporting] = useState(false);
  const importFields = source.permissions.includes('create')
    ? view.select.filter(key => source.writable.includes(key)) : [];
  const [targets, setTargets] = useState(null);
  const selectButton = useRef(null);
  const [announcement, setAnnouncement] = useState('');
  const identity = source.identity || [];
  const guarded =
    identity.length > 0 &&
    source.versionField &&
    [...identity, source.versionField].every((name) =>
      view.select.includes(name),
    );
  const writable = guarded && source.permissions.includes('update') ? editableFields(source, view) : [];
  const canEdit = writable.length > 0;
  const canDelete = guarded && source.permissions.includes('delete');
  const defaults = { ...block.display, ...block.summary };
  const pref = scope + ':table:' + view.id + ':' + view.select.join(',') +
    (block.display || block.summary ? ':' + JSON.stringify(defaults) : '');
  const [config, setConfig] = usePreference(pref + ':columns', defaults);
  const [storedViews, saveViews] = usePreference(pref + ':views', []);
  const views = storedViews.filter(
    (v) => v && typeof v.name === 'string' && v.config,
  );
  const [filter, setFilter] = useState(null);
  const [full, setAll] = useState(false);
  function setFull(value) {
    setAll(value);
    setOffsets([0]);
    setSelected(null);
  }
  const result = useRows(view.id, full ? 0 : offset, full, revision);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState(null);
  const [selected, setSelected] = useState(null);
  const scopeId = useId();
  const keyboardId = useId();
  const panel = useRef(null);
  const returnFocus = useRef(null);
  const visibleFields = view.select.filter(
    (name) => !isTechnicalField(name, source),
  );
  // For an identifiers-only view the leading key still distinguishes its rows.
  const available = visibleFields.length
    ? visibleFields
    : view.select.filter((name) => name !== source.versionField);
  const shown = available.filter(
    (field) => !Array.isArray(config.hidden) || !config.hidden.includes(field),
  );
  const columns = shown.length ? shown : available;
  const kinds = columns.map((name) => columnKind(name, source.fields[name]));
  const primary = Math.max(0, kinds.indexOf('text'));
  const summary = columns.findIndex(
    (name, i) =>
      i !== primary &&
      (kinds[i] === 'status' ||
        /^(amount|cost|balance|current balance)(_(usd|eur|gbp|cad))?$/i.test(
          name,
        )),
  );
  const adaptive = columns.length > 2 || canEdit || canDelete;
  const list = adaptive && !config.grid;
  const resized = columns.some((key) => config.widths?.[key]);
  const columnWidth = (key) =>
    Number.isFinite(config.widths?.[key]) ? config.widths[key] : 180;
  const actions = 1 + (canEdit ? 1 : 0) + (canDelete ? 1 : 0);
  const current = { config, query, sort, filter, full };
  function apply(saved) {
    setConfig(saved.config || defaults);
    setQuery(typeof saved.query === 'string' ? saved.query : '');
    setSort(available.includes(saved.sort?.name) ? saved.sort : null);
    setFilter(restoreFilter(saved.filter, available, source.fields));
    setFull(!!saved.full);
  }
  function resize(name, width) {
    const widths = { ...config.widths };
    if (width === null) delete widths[name];
    else widths[name] = Math.min(720, Math.max(96, Math.round(width)));
    setConfig({ ...config, widths });
  }
  const search = normalizeSearch(query);
  const rows = (result.rows || []).map((row, index) => ({ row, index }));
  const rule = compileFilter(filter, source.fields);
  const matches = rows.filter(
    ({ row }) =>
      (!rule || rule.test(row)) &&
      (!search ||
        columns.some(
          (name) =>
            normalizeSearch(
              displayValue(row[name], source.fields[name], timeZone),
            ).includes(search) ||
            normalizeSearch(row[name] ?? '').includes(search),
        )),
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
  useEffect(() => {
    if (full && result.rows && offset && offset >= matches.length)
      setOffsets([0]);
  }, [full, result.rows, offset, matches.length]);
  const slice = full ? matches.slice(offset, offset + PAGE_SIZE) : matches;
  const cards = cardOptions(columns, source.fields, config);
  const calendar = useDateWindow(matches, cards, source.fields, timeZone, full ? 0 : offset);
  const groups = cards.layout === 'board' ? groupCards(slice, cards.lane) : [[null, slice]];
  const pageRows = calendar ? calendar.rows :
    cards.layout === 'board' ? groups.flatMap(group => group[1]) : slice;
  useEffect(() => {
    if (cards.dated) setChecked(null);
  }, [cards.dated]);
  const more = full ? offset + PAGE_SIZE < matches.length : result.more;
  const selectedIndex = pageRows.findIndex((item) => item.row === selected);
  const guardedRow = row => guarded && hasRevision(source, row);
  const selectable = checked ? pageRows.map(item => item.row).filter(guardedRow) : [];
  const selectedRows = selectable.filter(row => checked.has(rowKey(source, row)));
  function toggleRow(row) {
    const key = rowKey(source, row);
    const next = new Set(selectedRows.map(item => rowKey(source, item)));
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setChecked(next);
  }
  function sortColumn(name) {
    setSort((current) =>
      current?.name !== name
        ? { name, direction: 'ascending' }
        : current.direction === 'ascending'
          ? { name, direction: 'descending' }
          : null,
    );
  }
  function openEditor(row, operation, cell) {
    setSelected(null);
    setAnnouncement('');
    const pageStart = full
      ? Math.floor(result.rows.indexOf(row) / PAGE_SIZE) * PAGE_SIZE
      : offset;
    setEditor({ row, operation, cell, offset: pageStart, fromDetails: !!selected });
  }
  // Refresh replaces the rows, including the element that opened the editor.
  function closeEditor() {
    returnFocus.current = {
      ...editor,
      rows: result.rows,
      index: pageRows.findIndex((item) => item.row === editor.row),
    };
    setEditor(null);
  }
  useEffect(() => {
    const target = returnFocus.current;
    if (!target || result.loading || target.rows === result.rows) return;
    returnFocus.current = null;
    if (document.activeElement !== document.body) return;
    const index = pageRows.findIndex(({ row }) =>
      sameRecord(source, row, target.row),
    );
    const triggers = panel.current.querySelectorAll('.record-open');
    const surviving = triggers[index];
    const cell = target.cell && surviving?.closest('tr')?.cells[columns.indexOf(target.cell.name)];
    const opener =
      !target.fromDetails &&
      surviving?.parentElement.querySelector(
        '[data-operation="' + target.operation + '"]',
      );
    const nearest = triggers[Math.min(target.index, triggers.length - 1)];
    (
      cell ||
      opener ||
      surviving ||
      nearest ||
      panel.current.querySelector('input')
    )?.focus();
  }, [result.rows, result.loading, pageRows, source, columns]);
  return (
    <section className="panel table-panel" ref={panel}>
      <div className="atlas-record-tools primer-toolbar">
        <div className="table-title">
          <h2>{block.title}</h2>
          <span className="record-count" role="status">
            {result.rows &&
              (full && result.more
                ? matches.length + ' of ' + rows.length + ' loaded · partial'
                : search || rule
                  ? matches.length +
                    ' of ' +
                    rows.length +
                    (full ? '' : ' on this page')
                  : !full && (offset || more)
                    ? rows.length + ' on this page'
                    : rows.length +
                      (rows.length === 1 ? ' record' : ' records'))}
          </span>
          {!calendar && (writable.some(name => columns.includes(name)) || canDelete || checked) && (
            <Button ref={selectButton} size="small" variant={checked ? 'secondary' : 'outline'}
              aria-pressed={!!checked} onClick={() => {
                setChecked(checked ? null : new Set());
                setAnnouncement('');
              }}>
              {checked ? 'Exit selection' : 'Select rows'}
            </Button>
          )}
          {cards.layout !== 'table' && (
            <Button variant="outline" size="small" onClick={() => setConfig({ ...config, layout: 'table' })}>
              Show table
            </Button>
          )}
          {adaptive && cards.layout === 'table' && (
            <NarrowTableTools
              title={block.title}
              columns={columns}
              grid={config.grid}
              toggle={() => setConfig({ ...config, grid: !config.grid })}
              sort={sort}
              onSort={(value) => {
                setSort(value);
                if (full) setOffsets([0]);
              }}
            />
          )}
        </div>
        <label className="atlas-record-search">
          <Icon name="search" size={16} />
          <Input
            type="search"
            value={query}
            placeholder={full ? 'Search loaded rows' : 'Search page'}
            aria-label={
              'Search ' +
              block.title +
              (full ? ' in loaded rows' : ' on this page')
            }
            aria-describedby={scopeId}
            onChange={(event) => {
              setQuery(event.target.value);
              if (full) setOffsets([0]);
            }}
          />
        </label>
        <TableTools
          onCardSort={value => {
            setSort(value);
            if (full) setOffsets([0]);
          }}
          onImport={importFields.length && !checked ? () => setImporting(true) : undefined}
          dateScope={!!calendar}
          hasConditions={!!rule}
          viewId={block.view}
          matches={matches}
          partial={full && result.more}
          {...{
            source,
            config,
            setConfig,
            filter,
            full,
            setFull,
            views,
            saveViews,
            apply,
            current,
          }}
          columns={available}
          visible={columns}
          reset={() => apply({})}
          setFilter={(value) => {
            setFilter(value);
            if (full) setOffsets([0]);
          }}
        />
      </div>
      {importing && (
        <CsvImport source={source} fields={importFields} onClose={changed => {
          setImporting(false);
          if (changed) onSave(source.id);
        }} />
      )}
      {checked && (
        <div className="primer-toolbar batch-toolbar">
          <label>
            <input type="checkbox" disabled={!selectable.length}
              checked={!!selectable.length && selectedRows.length === selectable.length}
              ref={node => { if (node) node.indeterminate = selectedRows.length > 0 && selectedRows.length < selectable.length; }}
              onChange={event => setChecked(new Set(event.target.checked
                ? selectable.map(row => rowKey(source, row)) : []))} />
            Select page
          </label>
          <span role="status">{selectedRows.length} selected on this page</span>
          <Button size="small" disabled={!selectedRows.length || !(canDelete || writable.some(name => columns.includes(name)))} onClick={() => setTargets(selectedRows)}>
            Bulk actions
          </Button>
        </div>
      )}
      {targets && (
        <BulkEditor targets={targets} columns={columns} fields={writable.filter(name => columns.includes(name))}
          source={source} timeZone={timeZone}
          onClose={(changed, deleted) => {
            setTargets(null);
            if (changed) {
              setChecked(null);
              if (deleted && offset && targets.length === pageRows.length) setOffsets([0]);
              onSave(source.id);
              selectButton.current?.focus();
            }
          }} />
      )}
      {!identity.length && (
        <p className="table-note">
          Read-only view without a unique key. Changes to the source can shift
          records between pages.
        </p>
      )}
      {rule && (
        <Button
          variant="secondary"
          size="small"
          className="filter-chip"
          onClick={() => {
            setFilter(null);
            if (full) setOffsets([0]);
          }}
        >
          <span className="atlas-a11y">Remove filter</span>
          {rule.count === 1 ? rule.label : rule.count + ' conditions'}
          <Icon name="close" size={13} />
        </Button>
      )}
      <GroupSummary matches={matches} config={config} columns={columns} source={source}
        timeZone={timeZone} full={full} partial={full && result.more} />
      <span className="atlas-a11y" id={scopeId}>
        {full
          ? 'Search and sorting apply to all loaded rows.'
          : 'Search and column sorting apply to the records on this page.'}
      </span>
      <span className="atlas-a11y" id={keyboardId}>
        Use arrow keys to move between values. Enter opens details. Escape returns to the table.
        {canEdit && ' Press F2 to edit a writable cell.'}
      </span>
      {!result.rows?.length ? (
        <DataState result={result} />
      ) : matches.length === 0 ? (
        <div className="atlas-no-matches">
          <p>
            {full
              ? 'No matching records in loaded rows.'
              : 'No matching records on this page.'}
          </p>
          <Button
            variant="outline"
            size="small"
            onClick={() => {
              setQuery('');
              setFilter(null);
              setOffsets([0]);
            }}
          >
            Clear search
          </Button>
        </div>
      ) : calendar ? (
        <DateViews model={calendar} options={cards} fields={source.fields}
          timeZone={timeZone} name={block.title} open={setSelected}
          scope={full ? result.more ? 'Partial results · loaded matches only' : 'All loaded matches' : 'This page only'} />
      ) : cards.layout !== 'table' ? (
        <CardViews {...cards} groups={groups} fields={source.fields} columns={columns}
          timeZone={timeZone} name={block.title} open={setSelected}
          selecting={!!checked} selected={selectedRows} toggle={toggleRow} eligible={guardedRow}
          editable={writable.includes(cards.lane)}
          edit={(row, anchor, suggestion, title) =>
            openEditor(row, 'update', { name: cards.lane, anchor, suggestion, title })} />
      ) : (
        <div
          className={
            'table-scroll' +
            (list ? ' narrow-list primer-table-frame' : '') +
            (config.compact ? ' compact-rows' : '') +
            (config.wrap ? ' full-text' : '')
          }
          tabIndex="0"
          onKeyDown={navigateTable}
          aria-describedby={keyboardId}
          role="region"
          aria-label={block.title}
        >
          <table
            role="table"
            aria-label={block.title}
            className={'primer-data-table' + (resized ? ' sized-table' : '')}
            style={{
              '--actions': actions,
              '--fields-width': resized
                ? columns.reduce((total, key) => total + columnWidth(key), 0) +
                  'px'
                : undefined,
            }}
          >
            <colgroup>
              {columns.map((name) => (
                <col
                  key={name}
                  style={resized ? { width: columnWidth(name) } : undefined}
                />
              ))}
              <col className="action-column" />
            </colgroup>
            <thead>
              <tr>
                {columns.map((name, i) => (
                  <th
                    key={name}
                    scope="col"
                    className={kinds[i]}
                    data-align={kinds[i] === 'numeric' ? 'end' : undefined}
                    aria-sort={sort?.name === name ? sort.direction : undefined}
                  >
                    <button
                      type="button"
                      className="record-sort"
                      onClick={() => {
                        sortColumn(name);
                        if (full) setOffsets([0]);
                      }}
                      title={
                        'Sort ' +
                        (full ? 'loaded records' : 'this page') +
                        ' by ' +
                        fieldLabel(name)
                      }
                      aria-describedby={scopeId}
                    >
                      {fieldLabel(name)}
                      <Icon
                        size={14}
                        name={
                          sort?.name === name
                            ? sort.direction === 'ascending'
                              ? 'up'
                              : 'down'
                            : 'sort'
                        }
                      />
                    </button>
                    <ColumnHandle
                      name={name}
                      resize={(width) => resize(name, width)}
                    />
                  </th>
                ))}
                <th scope="col">
                  <span className="atlas-a11y">Record actions</span>
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {pageRows.map(({ row, index }) => {
                const title = recordTitle(
                  row,
                  columns,
                  source.fields,
                  timeZone,
                );
                return (
                  <tr
                    role="row"
                    key={guardedRow(row) ? rowKey(source, row) : index}
                    className={selectedRows.includes(row) ? 'row-selected' : undefined}
                    onClick={(e) => {
                      if (
                        e.target.closest('button, input, label') ||
                        window.getSelection()?.toString()
                      )
                        return;
                      if (checked) {
                        if (guardedRow(row)) toggleRow(row);
                        return;
                      }
                      e.currentTarget.querySelector('.record-open')?.focus();
                      setSelected(row);
                    }}
                  >
                    {columns.map((name, i) => {
                      const editable = !checked && guardedRow(row) && writable.includes(name);
                      const edit = anchor => openEditor(row, 'update', { name, anchor, title });
                      return (
                        <td
                          key={name}
                          role="cell"
                          tabIndex={-1}
                          aria-keyshortcuts={editable ? 'F2' : undefined}
                          onKeyDown={editable ? event => {
                            if (event.key !== 'F2' || event.repeat) return;
                            event.preventDefault();
                            edit(event.currentTarget);
                          } : undefined}
                          data-field={fieldLabel(name)}
                          data-align={kinds[i] === 'numeric' ? 'end' : undefined}
                          data-unit={
                            i === summary
                              ? name
                                  .match(/_(usd|eur|gbp|cad)$/i)?.[1]
                                  .toUpperCase()
                              : undefined
                          }
                          className={
                            kinds[i] +
                            (i === primary
                              ? ' primary-field'
                              : i === summary
                                ? ' summary-field'
                                : ' detail-field')
                          }
                        >
                          <CellValue
                            kind={kinds[i]}
                            value={row[name]}
                            type={source.fields[name]}
                            timeZone={timeZone}
                          />
                          {editable && (
                            <button
                              type="button"
                              tabIndex={-1}
                              className="edit-cell"
                              aria-label={'Edit ' + fieldLabel(name) + ' for ' + title}
                              title={'Edit ' + fieldLabel(name) + ' (F2)'}
                              onClick={event => edit(event.currentTarget.closest('td'))}
                            >
                              <Icon name="edit" size={14} />
                            </button>
                          )}
                        </td>
                      );
                    })}
                    <td role="cell" className="row-actions">
                      {checked ? (
                        <label className="batch-check">
                          <input type="checkbox" aria-label={'Select ' + title}
                            disabled={!guardedRow(row)} checked={selectedRows.includes(row)}
                            onChange={() => toggleRow(row)} />
                        </label>
                      ) : guardedRow(row) && (
                        <>
                          {canEdit && (
                            <Button
                              variant="ghost"
                              data-operation="update"
                              title="Edit record"
                              aria-label="Edit record"
                              onClick={() => openEditor(row, 'update')}
                            >
                              <Icon name="edit" size={15} />
                            </Button>
                          )}
                          {canDelete && (
                            <Button
                              variant="ghost"
                              data-operation="delete"
                              title="Delete record"
                              aria-label="Delete record"
                              onClick={() => openEditor(row, 'delete')}
                            >
                              <Icon name="trash" size={16} />
                            </Button>
                          )}
                        </>
                      )}
                      <Button
                        variant="ghost"
                        className="record-open"
                        title="View details"
                        aria-label={'View details for ' + title}
                        onClick={() => setSelected(row)}
                      >
                        <Icon name="arrow" size={16} />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {selectedIndex >= 0 && (
        <RecordDetails
          manifest={manifest}
          sections={block.sections}
          related={block.related}
          title={recordTitle(selected, columns, source.fields, timeZone)}
          group={block.title}
          row={selected}
          source={source}
          fields={view.select}
          timeZone={timeZone}
          onClose={() => setSelected(null)}
          onEdit={
            !checked && canEdit && guardedRow(selected)
              ? () => openEditor(selected, 'update')
              : undefined
          }
          onPrevious={
            selectedIndex > 0
              ? () => setSelected(pageRows[selectedIndex - 1].row)
              : undefined
          }
          onNext={
            selectedIndex + 1 < pageRows.length
              ? () => setSelected(pageRows[selectedIndex + 1].row)
              : undefined
          }
          position={selectedIndex + 1}
          total={pageRows.length}
        />
      )}
      {!(calendar && full) && (offset > 0 || more) && (
        <div className="table-foot">
          <span>
            {result.rows?.length
              ? 'Rows ' +
                (offset + 1) +
                '–' +
                (offset + (full ? pageRows.length : result.rows.length))
              : 'Page ' + (Math.floor(offset / PAGE_SIZE) + 1)}
          </span>
          <div className="pager">
            <Button
              variant="ghost"
              aria-label={'Previous page of ' + block.title}
              disabled={offset === 0 || result.loading}
              onClick={() => setOffsets((previous) => previous.slice(0, -1))}
            >
              <Icon name="left" size={15} />
            </Button>
            <Button
              variant="ghost"
              aria-label={'Next page of ' + block.title}
              disabled={!more || !result.rows?.length || result.loading}
              onClick={() =>
                setOffsets((previous) => [
                  ...previous,
                  offset + (full ? PAGE_SIZE : result.rows.length),
                ])
              }
            >
              <Icon name="arrow" size={15} />
            </Button>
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
          cell={editor.cell}
          operation={editor.operation}
          initial={editor.row}
          source={source}
          view={view}
          offset={editor.offset}
          limit={PAGE_SIZE}
          timeZone={timeZone}
          onClose={() => {
            closeEditor();
            result.retry();
          }}
          onSaved={(deleted) => {
            closeEditor();
            setAnnouncement(deleted ? 'Record deleted.' : 'Changes saved.');
            if (deleted && pageRows.length === 1 && offsets.length > 1)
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
  const permitted = source.permissions.includes('create') &&
    block.fields.every((name) => allowedFields.has(name));
  const dailyWeight = source.fields.Date === 'date' && source.fields.Weight === 'number' &&
    source.identity.length === 1 && source.identity[0] === 'Date' &&
    block.fields.length === 2 && block.fields.includes('Date') && block.fields.includes('Weight');
  async function save(event) {
    event.preventDefault();
    if (!permitted || status.busy) return;
    if (dailyWeight && !(Number(values.Weight) > 0)) {
      setStatus({ error: 'Enter a weight greater than zero.' });
      return;
    }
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
      setStatus({
        success: dailyWeight
          ? 'Weight saved for ' + displayDate(record.Date, 'date', timeZone) + '.'
          : 'Record saved.',
      });
      onSave(source.id);
    } catch (error) {
      setStatus({
        error: dailyWeight && error.status === 409
          ? 'Weight already logged for this date. Choose another day.'
          : error.message,
      });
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
            const Control = type === 'boolean' ? 'input' : Input;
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
                  'primer-field form-field' +
                  (type === 'boolean' ? ' checkbox-field' : '')
                }
                key={name}
              >
                <label htmlFor={id}>
                  {fieldLabel(name)}
                  {type === 'timestamp' && ' (your local time)'}
                </label>
                <Control
                  id={id}
                  name={name}
                  type={inputType}
                  required={type !== 'boolean'}
                  step={type === 'number' ? 'any' : undefined}
                  inputMode={type === 'number' ? 'decimal' : undefined}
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
          <Button className="primary" disabled={status.busy} type="submit">
            {!status.busy && <Icon name="plus" size={16} />}{' '}
            {status.busy ? 'Saving…' : dailyWeight ? 'Save weight' : 'Save record'}
          </Button>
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

function Plot({ points, type, unit, timeZone, title, trend, compact, filled }) {
  const chart = useRef(null);
  const [width, setWidth] = useState(656);
  useEffect(() => {
    if (!window.ResizeObserver) return;
    const observer = new ResizeObserver((entries) => {
      const next = Math.round(entries[0].contentRect.width);
      if (next) setWidth(next);
    });
    observer.observe(chart.current);
    return () => observer.disconnect();
  }, []);
  const [hovered, setHovered] = useState(null);
  const gid = useId().replace(/:/g, '');
  const W = Math.max(width, 260),
    H = compact ? 180 : width < 450 ? 200 : 245,
    left = 53,
    right = 17,
    top = 14,
    bottom = 31;
  const x0 = points[0].x,
    x1 = points[points.length - 1].x;
  const ys = trend
    ? points.flatMap((point) => [point.y, point.average])
    : points.map((point) => point.y);
  if (filled) ys.push(0);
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
  const averageLine =
    trend &&
    points
      .map(
        (p, i) =>
          (i ? 'L' : 'M') +
          coordX(p.x).toFixed(2) +
          ',' +
          coordY(p.average).toFixed(2),
      )
      .join(' ');
  const baseline = filled ? coordY(0) : floor;
  const area =
    line +
    ' L' +
    coordX(x1) +
    ',' +
    baseline +
    ' L' +
    coordX(x0) +
    ',' +
    baseline +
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
      ref={chart}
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
        onPointerDown={pointAt}
        onPointerMove={pointAt}
        onPointerLeave={() => setHovered(null)}
      >
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop
              stopColor="var(--primer-color-accent-vivid)"
              stopOpacity=".24"
            />
            <stop
              offset="1"
              stopColor="var(--primer-color-accent-vivid)"
              stopOpacity="0"
            />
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
                {formatNumber(
                  Number((high - ((high - low) * i) / 4).toPrecision(4)),
                )}
              </text>
            </g>
          );
        })}
        {filled ? (
          <>
            <path d={area} fill="var(--primer-color-chart-series-1)" fillOpacity=".28" />
            <path className="area-zero" d={'M' + left + ' ' + baseline + 'H' + (W - right)}
              stroke="currentColor" strokeOpacity=".65" />
          </>
        ) : <path d={area} fill={'url(#' + gid + ')'} />}
        <path d={line} className="series-line" />
        {averageLine && <path d={averageLine} className="average-line" />}
        {hovered !== null && (
          <path
            className="cursor-line"
            d={'M' + coordX(active.x) + ' ' + top + 'V' + floor}
          />
        )}
        <circle
          fill="var(--primer-color-chart-series-1)"
          opacity=".15"
          cx={coordX(active.x)}
          cy={coordY(active.y)}
          r="9"
        />
        <circle
          cx={coordX(active.x)}
          cy={coordY(active.y)}
          r="4.2"
          className="series-dot"
        />
        {ticks
          .filter(
            (i) =>
              i === 0 ||
              i === points.length - 1 ||
              (coordX(points[i].x) - left > 75 &&
                W - right - coordX(points[i].x) > 75),
          )
          .map((i) => (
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
        {trend && (
          <span className="average-key">
            7-day avg{' '}
            <b>
              {formatNumber(Math.round(active.average * 100) / 100)}{' '}
              {unit || ''}
            </b>
          </span>
        )}
      </div>
    </div>
  );
}
export function LineBlock({
  block,
  view,
  source,
  revision,
  timeZone,
  scope,
  go,
}) {
  const result = useRows(view.id, 0, true, revision);
  const [days, setDays] = useState(0);
  const type = source.fields[block.x];
  const weight = /^weight(?:[ _-](?:kg|lbs?))?$/i.test(block.y);
  const [settings, setSettings] = usePreference(
    scope + ':weight:' + source.id + ':' + block.y,
    {},
  );
  const known = block.unit === 'lbs' ? 'lb' : block.unit;
  const stored =
    known || (['lb', 'kg'].includes(settings.stored) ? settings.stored : '');
  const convertible = weight && ['lb', 'kg'].includes(stored);
  const unit =
    convertible && ['lb', 'kg'].includes(settings.display)
      ? settings.display
      : stored;
  const trend = weight && settings.trend !== false;
  const axis = block.dateFormat ? 'date' : type;
  const compact = !!block.page;
  const raw = useMemo(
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
          y: convertWeight(Number(row[block.y]), stored, unit),
        }))
        .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
        .sort((a, b) => a.x - b.x),
    [result.rows, block.x, block.y, block.dateFormat, type, stored, unit],
  );
  const stats = useMemo(
    () => (weight ? measurementStats(raw, axis, timeZone) : { series: raw }),
    [raw, axis, timeZone, weight],
  );
  const points = stats.series;
  const number = (value) =>
    formatNumber(weight ? Math.round(value * 100) / 100 : value);
  const last = points.at(-1);
  const visible =
    days && last
      ? points.filter((p) => p.x > last.x - days * 86400000)
      : points;
  const change = last && visible.length > 1 ? last.y - visible[0].y : null;
  return (
    <section
      className={'panel chart-panel' + (compact ? ' compact-chart' : '')}
    >
      <Heading
        block={block}
        icon="chart"
        extra={
          <div className="chart-actions">
            <div className="range" role="group" aria-label="Chart range">
              {[30, 90, 0].map((d) => (
                <Button
                  variant={days === d ? 'secondary' : 'ghost'}
                  size="small"
                  key={d}
                  aria-pressed={days === d}
                  onClick={() => setDays(d)}
                >
                  {d ? d + 'D' : 'All'}
                </Button>
              ))}
            </div>
            {compact && (
              <a
                className="primer-button primer-button-ghost icon-action"
                href={'/pages/' + block.page}
                aria-label="Open weight history"
                onClick={go}
              >
                <Icon name="external" size={17} />
              </a>
            )}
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
                {weight ? 'weight' : fieldLabel(block.y).toLowerCase()}
              </span>
              <strong>
                {number(last.y)}
                <small>{unit}</small>
              </strong>
            </div>
            {weight && (
              <div className="average-stat">
                <span className="stat-label">7-day average</span>
                <b>
                  {number(last.average)} {unit}
                </b>
              </div>
            )}
            {weight && (
              <div
                className="month-stat"
                title="Average of readings in the latest calendar month minus the prior month's average"
              >
                <span className="stat-label">Monthly change</span>
                <b>
                  {stats.monthly === null
                    ? '—'
                    : (stats.monthly > 0 ? '+' : '') +
                      number(stats.monthly) +
                      ' ' +
                      unit}
                </b>
              </div>
            )}
            {!weight && change !== null && (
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
            filled={block.type === 'area'}
            points={visible}
            title={block.title}
            type={axis}
            unit={unit}
            trend={trend}
            compact={compact}
            timeZone={timeZone}
          />
          {weight && !compact && (
            <div className="weight-options">
              <label>
                <input
                  type="checkbox"
                  checked={trend}
                  onChange={() => setSettings({ ...settings, trend: !trend })}
                />
                7-day trend
              </label>
              {!known && (
                <label>
                  Stored unit
                  <Select
                    value={stored}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        stored: e.target.value,
                        display: e.target.value,
                      })
                    }
                  >
                    <option value="">Unspecified</option>
                    <option value="lb">lb</option>
                    <option value="kg">kg</option>
                  </Select>
                </label>
              )}
              {convertible && (
                <label>
                  Chart unit
                  <Select
                    value={unit}
                    onChange={(e) =>
                      setSettings({ ...settings, display: e.target.value })
                    }
                  >
                    <option value="kg">kg</option>
                    <option value="lb">lb</option>
                  </Select>
                </label>
              )}
              {unit && unit !== stored && (
                <span>Records stay in {stored}.</span>
              )}
            </div>
          )}
          {result.more && (
            <p className="chart-note">
              Chart limited to the first {CHART_LIMIT.toLocaleString()} rows in
              this view.
            </p>
          )}
        </>
      )}
      {result.rows && block.dateFormat && !stored && (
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
