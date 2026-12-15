import { CardControls } from './CardViews.jsx';
import { SummaryControls } from './GroupSummary.jsx';
import { downloadView } from './csv.js';
import React, { useId, useRef, useState } from 'react';
import FilterGroup from './FilterGroup.jsx';
import { fieldLabel } from './format.js';
import { Icon } from './Icons.jsx';
import { Button } from './primer/button.tsx';
import { Input } from './primer/input.tsx';
import { Select } from './primer/select.tsx';
import './table.css';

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
  onImport,
  onCardSort,
  hasConditions,
  dateScope,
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
  dashboard,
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
        {toggle('filter', 'Filter', 'sliders', hasConditions || full)}
        {toggle('columns', 'Columns', 'columns', visible.length !== columns.length)}
        {toggle('views', 'Views', 'grid', !!views.length || (!!config.layout && config.layout !== 'table'))}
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
                  disabled={dashboard}
                  value={full ? 'all' : 'page'}
                  onChange={(e) => setFull(e.target.value === 'all')}
                >
                  <option value="page">This page</option>
                  <option value="all">All rows · up to 5,000</option>
                </Select>
              </label>
              <FilterGroup
                columns={columns}
                fields={source.fields}
                value={filter}
                onChange={setFilter}
              />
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
                        ...(!e.target.checked && key === config.across ? { across: '' } : {}),
                        ...(!e.target.checked && (key === config.group || key === config.measure)
                          ? { calculation: '', group: '', measure: '', across: '' } : {}),
                        hidden: columns.filter((k) =>
                          k === key ? !e.target.checked : !visible.includes(k),
                        ),
                      })
                    }
                  />
                  {fieldLabel(key)}
                </label>
              ))}
              <SummaryControls columns={visible} fields={source.fields} config={config} setConfig={setConfig} />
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
                <Button variant="ghost" size="small" onClick={() => setConfig({
                  layout: config.layout, lane: config.lane, cardTitle: config.cardTitle,
                  start: config.start, end: config.end,
                })}>
                  Reset columns
                </Button>
              </div>
            </>
          )}
          {tool === 'views' && (
            <>
              <CardControls columns={visible} fields={source.fields} config={config}
                setConfig={setConfig} sort={current.sort} onSort={onCardSort} />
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
              {onImport && (
                <Button variant="outline" size="small" onClick={onImport}>Import CSV</Button>
              )}
              <small>
                Visible columns · {partial ? 'Partial results, loaded matches only' :
                  full ? 'All loaded matches' : 'Matches on this page only'}
                {dateScope && ' · Includes matches outside the displayed dates'}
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
