import { downloadView } from './csv.js';
import React, { useId, useRef, useState } from 'react';
import { fieldLabel, normalizeSearch, compareValues } from './format.js';
import { Icon } from './Icons.jsx';
import { Button } from './primer/button.tsx';
import { Input } from './primer/input.tsx';
import { Select } from './primer/select.tsx';
import './table.css';

export function conditionLabel(op, type) {
  if (op === 'empty') return 'Is empty';
  if (op === 'equals') return 'Equals';
  if (op === 'after') return type === 'number' ? 'Greater than' : 'After';
  if (op === 'before') return type === 'number' ? 'Less than' : 'Before';
  return 'Contains';
}

export function rowMatches(row, filter, source) {
  if (!filter || !filter.field) return true;
  const { field, op, value } = filter;
  const actual = row[field];
  const type = source.fields[field];
  if (op === 'empty') return actual == null || actual === '';
  if (!value) return true;
  if (actual == null) return false;
  if (op === 'contains') return normalizeSearch(actual).includes(normalizeSearch(value));
  if (op === 'equals')
    return type === 'number'
      ? Number(value) === actual
      : normalizeSearch(actual) === normalizeSearch(value);
  const order = compareValues(actual, type === 'number' ? Number(value) : value, type, 'ascending');
  return op === 'after' ? order > 0 : order < 0;
}

export function ColumnHandle({ name, resize }) {
  function drag(e) {
    e.preventDefault();
    const node = e.currentTarget;
    const x = e.clientX,
      width = node.parentElement.getBoundingClientRect().width;
    node.setPointerCapture(e.pointerId);
    node.onpointermove = (event) => resize(width + event.clientX - x);
    node.onlostpointercapture = () => {
      node.onpointermove = null;
    };
  }
  return (
    <button
      type="button"
      className="column-handle"
      aria-label={'Resize ' + fieldLabel(name)}
      title="Drag or use the arrow keys to resize. Double-click to reset."
      onPointerDown={drag}
      onDoubleClick={() => resize(null)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          resize(
            e.currentTarget.parentElement.getBoundingClientRect().width +
              (e.key === 'ArrowRight' ? 16 : -16),
          );
        } else if (e.key === 'Enter') resize(null);
      }}
    />
  );
}

export function NarrowTableTools({ title, columns, grid, toggle, sort, onSort }) {
  const active = columns.indexOf(sort?.name);
  const label = grid ? 'Show list' : 'Show table';
  return (
    <div className="narrow-table-tools">
      {!grid && (
        <label className="list-sort" title="Sort records">
          <Icon name={active < 0 ? 'sort' : sort.direction === 'ascending' ? 'up' : 'down'} />
          <Select
            aria-label={'Sort ' + title}
            value={active < 0 ? '' : active + ':' + sort.direction}
            onChange={(e) => {
              const [index, direction] = e.target.value.split(':');
              onSort(direction ? { name: columns[index], direction } : null);
            }}
          >
            <option value="">Default order</option>
            {columns.map((field, index) => (
              <optgroup key={field} label={fieldLabel(field)}>
                <option value={index + ':ascending'}>{fieldLabel(field)} ↑</option>
                <option value={index + ':descending'}>{fieldLabel(field)} ↓</option>
              </optgroup>
            ))}
          </Select>
        </label>
      )}
      <Button variant="ghost" size="small" onClick={toggle} title={label} aria-label={label}>
        <Icon name={grid ? 'logs' : 'grid'} size={16} />
        {grid ? 'List' : 'Table'}
      </Button>
    </div>
  );
}

export function TableTools({
  viewId,
  matches,
  partial,
  columns,
  visible,
  source,
  config,
  setConfig,
  filter,
  setFilter,
  full,
  setFull,
  views,
  saveViews,
  apply,
  current,
  reset,
}) {
  const [tool, open] = useState('');
  const [name, setName] = useState('');
  const trigger = useRef(null);
  const panelId = useId();
  function close() {
    open('');
    trigger.current?.focus();
  }
  const field = filter?.field || columns[0];
  const type = source.fields[field];
  const range = ['number', 'date', 'timestamp'].includes(type);
  function toggle(toolName, label, icon, enabled) {
    return (
      <Button
        variant={tool === toolName ? 'secondary' : 'ghost'}
        size="small"
        title={label}
        aria-label={label}
        aria-controls={tool === toolName ? panelId : undefined}
        aria-expanded={tool === toolName}
        className={enabled ? 'active-tool' : ''}
        onClick={(event) => {
          trigger.current = event.currentTarget;
          open(tool === toolName ? '' : toolName);
        }}
      >
        <Icon name={icon} size={15} />
        <span>{label}</span>
      </Button>
    );
  }
  function save(e) {
    e.preventDefault();
    const label = name.trim();
    if (!label || views.some((v) => v.name === label)) return;
    saveViews([...views, { ...current, name: label }]);
    setName('');
  }
  return (
    <>
      <div
        className="table-actions"
        onKeyDown={(e) => {
          if (tool && e.key === 'Escape') close();
        }}
      >
        {toggle('filter', 'Filter', 'sliders', !!filter || full)}
        {toggle('columns', 'Columns', 'columns', visible.length !== columns.length)}
        {toggle('views', 'Views', 'grid', !!views.length)}
      </div>
      {tool && (
        <div
          id={panelId}
          className="tool-panel primer-toolbar"
          onKeyDown={(e) => {
            if (e.key === 'Escape') close();
          }}
        >
          {tool === 'filter' && (
            <>
              <label className="primer-field">
                Scope
                <Select
                  value={full ? 'all' : 'page'}
                  onChange={(e) => setFull(e.target.value === 'all')}
                >
                  <option value="page">This page</option>
                  <option value="all">All rows · up to 5,000</option>
                </Select>
              </label>
              <label className="primer-field">
                Column
                <Select
                  value={field}
                  onChange={(e) => setFilter({ field: e.target.value, op: 'contains', value: '' })}
                >
                  {columns.map((key) => (
                    <option key={key} value={key}>
                      {fieldLabel(key)}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="primer-field">
                Condition
                <Select
                  value={filter?.op || 'contains'}
                  onChange={(e) => setFilter({ field, op: e.target.value, value: '' })}
                >
                  {['contains', 'equals', ...(range ? ['after', 'before'] : []), 'empty'].map(
                    (op) => (
                      <option value={op} key={op}>
                        {conditionLabel(op, type)}
                      </option>
                    ),
                  )}
                </Select>
              </label>
              {filter?.op !== 'empty' && (
                <label className="primer-field">
                  Value
                  <Input
                    aria-label="Filter value"
                    value={filter?.value || ''}
                    type={
                      filter && ['after', 'before'].includes(filter.op)
                        ? type === 'timestamp'
                          ? 'datetime-local'
                          : type
                        : 'text'
                    }
                    onChange={(e) =>
                      setFilter({ field, op: filter?.op || 'contains', value: e.target.value })
                    }
                  />
                </label>
              )}
              <Button variant="ghost" size="small" onClick={() => setFilter(null)}>
                Clear filter
              </Button>
            </>
          )}
          {tool === 'columns' && (
            <>
              {columns.map((key) => (
                <label className="toggle-column" key={key}>
                  <input
                    type="checkbox"
                    checked={visible.includes(key)}
                    disabled={visible.length === 1 && visible.includes(key)}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        hidden: columns.filter((k) =>
                          k === key ? !e.target.checked : !visible.includes(k),
                        ),
                      })
                    }
                  />
                  {fieldLabel(key)}
                </label>
              ))}
              <div className="table-display primer-toolbar">
                <label>
                  <input
                    type="checkbox"
                    checked={!!config.compact}
                    onChange={(e) => setConfig({ ...config, compact: e.target.checked })}
                  />
                  Compact rows
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={!!config.wrap}
                    onChange={(e) => setConfig({ ...config, wrap: e.target.checked })}
                  />
                  Show full text
                </label>
                <Button variant="ghost" size="small" onClick={() => setConfig({})}>
                  Reset columns
                </Button>
              </div>
            </>
          )}
          {tool === 'views' && (
            <>
              <form className="primer-toolbar" onSubmit={save}>
                <Input
                  aria-label="View name"
                  placeholder="Name this view"
                  value={name}
                  maxLength={50}
                  onChange={(e) => setName(e.target.value)}
                />
                <Button
                  type="submit"
                  size="small"
                  className="primary"
                  disabled={!name.trim() || views.some((v) => v.name === name.trim())}
                >
                  Save view
                </Button>
              </form>
              <Button variant="ghost" size="small" onClick={reset}>
                Default view
              </Button>
              <Button
                variant="outline"
                size="small"
                disabled={!matches.length}
                onClick={() => downloadView(viewId, visible, matches)}
              >
                Export CSV ({matches.length})
              </Button>
              <small>
                Visible columns · {partial ? 'Partial results, loaded matches only' :
                  full ? 'All loaded matches' : 'Matches on this page only'}
              </small>
              {views.map((item) => (
                <span className="saved-view" key={item.name}>
                  <Button
                    variant="outline"
                    size="small"
                    onClick={() => {
                      apply(item);
                      close();
                    }}
                  >
                    {item.name}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => saveViews(views.filter((v) => v !== item))}
                    aria-label={'Remove view ' + item.name}
                  >
                    <Icon name="close" size={14} />
                  </Button>
                </span>
              ))}
              <small>Saved views include search and filter values. In a private workspace they last until reload or sign-out.</small>
            </>
          )}
        </div>
      )}
    </>
  );
}
