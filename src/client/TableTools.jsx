import React, { useState } from 'react';
import { fieldLabel, normalizeSearch, compareValues } from './format.js';
import { Icon } from './Icons.jsx';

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
          <select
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
          </select>
        </label>
      )}
      <button type="button" onClick={toggle} title={label} aria-label={label}>
        <Icon name={grid ? 'logs' : 'grid'} size={16} />
        {grid ? 'List' : 'Table'}
      </button>
    </div>
  );
}

export function TableTools({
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
  const field = filter?.field || columns[0];
  const type = source.fields[field];
  const range = ['number', 'date', 'timestamp'].includes(type);
  function toggle(toolName, label, icon, enabled) {
    return (
      <button
        type="button"
        title={label}
        aria-label={label}
        aria-expanded={tool === toolName}
        className={enabled ? 'active-tool' : ''}
        onClick={() => open(tool === toolName ? '' : toolName)}
      >
        <Icon name={icon} size={15} />
        <span>{label}</span>
      </button>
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
      <div className="table-actions">
        {toggle('filter', 'Filter', 'sliders', !!filter || full)}
        {toggle('columns', 'Columns', 'columns', visible.length !== columns.length)}
        {toggle('views', 'Views', 'grid', !!views.length)}
      </div>
      {tool && (
        <div
          className="tool-panel"
          onKeyDown={(e) => {
            if (e.key === 'Escape') open('');
          }}
        >
          {tool === 'filter' && (
            <>
              <label>
                Scope
                <select
                  value={full ? 'all' : 'page'}
                  onChange={(e) => setFull(e.target.value === 'all')}
                >
                  <option value="page">This page</option>
                  <option value="all">All rows · up to 5,000</option>
                </select>
              </label>
              <label>
                Column
                <select
                  value={field}
                  onChange={(e) => setFilter({ field: e.target.value, op: 'contains', value: '' })}
                >
                  {columns.map((key) => (
                    <option key={key} value={key}>
                      {fieldLabel(key)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Condition
                <select
                  value={filter?.op || 'contains'}
                  onChange={(e) => setFilter({ field, op: e.target.value, value: '' })}
                >
                  <option value="contains">Contains</option>
                  <option value="equals">Equals</option>
                  {range && (
                    <>
                      <option value="after">{type === 'number' ? 'Greater than' : 'After'}</option>
                      <option value="before">{type === 'number' ? 'Less than' : 'Before'}</option>
                    </>
                  )}
                  <option value="empty">Is empty</option>
                </select>
              </label>
              {filter?.op !== 'empty' && (
                <label>
                  Value
                  <input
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
              <button onClick={() => setFilter(null)}>Clear filter</button>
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
              <div className="table-display">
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
                <button onClick={() => setConfig({})}>Reset columns</button>
              </div>
            </>
          )}
          {tool === 'views' && (
            <>
              <form onSubmit={save}>
                <input
                  aria-label="View name"
                  placeholder="Name this view"
                  value={name}
                  maxLength={50}
                  onChange={(e) => setName(e.target.value)}
                />
                <button
                  className="primary"
                  disabled={!name.trim() || views.some((v) => v.name === name.trim())}
                >
                  Save view
                </button>
              </form>
              <button onClick={reset}>Default view</button>
              {views.map((item) => (
                <span className="saved-view" key={item.name}>
                  <button
                    onClick={() => {
                      apply(item);
                      open('');
                    }}
                  >
                    {item.name}
                  </button>
                  <button
                    onClick={() => saveViews(views.filter((v) => v !== item))}
                    aria-label={'Remove view ' + item.name}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </span>
              ))}
              <small>Saves filters, search, sorting and columns in this browser.</small>
            </>
          )}
        </div>
      )}
    </>
  );
}
