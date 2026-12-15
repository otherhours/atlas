import React, { useRef, useState } from 'react';
import { displayValue, fieldLabel } from './format.js';
import { Select } from './primer/select.tsx';
import { Button } from './primer/button.tsx';
import { Icon } from './Icons.jsx';
import './cards.css';

export function cardOptions(columns, fields, config) {
  const layout = ['board', 'gallery'].includes(config.layout) ? config.layout : 'table';
  const lane = columns.includes(config.lane) ? config.lane :
    columns.find(key => /^(state|status|stage|category|priority|discipline)$/i.test(key)) ||
    columns.find(key => fields[key] === 'boolean') || columns.at(-1);
  const candidates = layout === 'board' ? columns.filter(key => key !== lane) : columns;
  const title = candidates.includes(config.cardTitle) ? config.cardTitle :
    candidates.find(key => fields[key] === 'text') || candidates[0] || lane;
  return { layout, lane, title };
}

export function CardControls({ columns, fields, config, setConfig, sort, onSort }) {
  const { layout, lane, title } = cardOptions(columns, fields, config);
  const options = columns.map(key => <option key={key} value={key}>{fieldLabel(key)}</option>);
  return (
    <div className="primer-toolbar card-controls">
      <label className="primer-field">
        Layout
        <Select value={layout} onChange={event => setConfig({ ...config, layout: event.target.value })}>
          <option value="table">Table</option>
          <option value="board">Board</option>
          <option value="gallery">Gallery</option>
        </Select>
      </label>
      {layout === 'board' && (
        <label className="primer-field">
          Group cards by
          <Select value={lane} onChange={event => setConfig({ ...config, lane: event.target.value })}>
            {options}
          </Select>
        </label>
      )}
      {layout !== 'table' && (
        <>
          <label className="primer-field">
            Card title
            <Select value={title} onChange={event => setConfig({ ...config, cardTitle: event.target.value })}>
              {options.filter(option => layout !== 'board' || columns.length === 1 || option.key !== lane)}
            </Select>
          </label>
          <label className="primer-field">
            Sort cards
            <Select value={sort ? columns.indexOf(sort.name) + ':' + sort.direction : ''}
              onChange={event => {
                const [index, direction] = event.target.value.split(':');
                onSort(direction ? { name: columns[index], direction } : null);
              }}>
              <option value="">Default order</option>
              {columns.map((key, i) => (
                <optgroup key={key} label={fieldLabel(key)}>
                  <option value={i + ':ascending'}>{fieldLabel(key)} ↑</option>
                  <option value={i + ':descending'}>{fieldLabel(key)} ↓</option>
                </optgroup>
              ))}
            </Select>
          </label>
        </>
      )}
    </div>
  );
}

export function groupCards(items, field) {
  const groups = new Map();
  for (const item of items) {
    const key = item.row[field] === '' ? null : item.row[field] ?? null;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups.entries()];
}

export default function CardViews({ groups, layout, lane, title, fields, columns, timeZone,
  open, editable, edit, name, selecting, selected, toggle, eligible }) {
  const drag = useRef(null);
  const [over, setOver] = useState(null);
  const board = layout === 'board';
  const properties = columns.filter(key => key !== title && (!board || key !== lane));
  const value = (row, key) => displayValue(row[key], fields[key], timeZone);
  const canMove = board && editable && !selecting && fields[lane] === 'text';
  function card({ row, index }) {
    const label = value(row, title);
    const movable = canMove && eligible(row);
    return (
      <article key={index} className={'record-card' + (selected.includes(row) ? ' row-selected' : '')}
        draggable={movable}
        onDragStart={event => {
          if (!movable) return event.preventDefault();
          drag.current = { row, anchor: event.currentTarget };
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', 'Atlas record');
        }}
        onDragEnd={() => { drag.current = null; setOver(null); }}>
        <button type="button" className="record-open" onClick={() => open(row)}
          aria-label={'View details for ' + label}>
          <strong>{label}</strong><Icon name="arrow" size={15} />
        </button>
        <dl>
          {properties.map(key => (
            <div key={key}>
              <dt>{fieldLabel(key)}</dt>
              <dd>{value(row, key)}</dd>
            </div>
          ))}
        </dl>
        {selecting && (
          <label className="batch-check">
            <input type="checkbox" aria-label={'Select ' + label} disabled={!eligible(row)}
              checked={selected.includes(row)} onChange={() => toggle(row)} /> Select
          </label>
        )}
        {movable && (
          <Button size="small" variant="outline" onClick={event =>
            edit(row, event.currentTarget.closest('article'), undefined, label)}>
            Change {fieldLabel(lane)}
          </Button>
        )}
      </article>
    );
  }
  if (!board) return <section className="record-gallery" aria-label={name + ' gallery'}>{groups[0][1].map(card)}</section>;
  return (
    <section className="record-board" aria-label={name + ' board'} tabIndex={0}>
      {groups.map(([key, items], i) => {
        const label = key == null ? 'Unassigned' : displayValue(key, fields[lane], timeZone);
        return (
          <section key={i} className={'board-lane' + (over === i ? ' drop-target' : '')}
            aria-label={label}
            onDragOver={event => {
              if (!drag.current || key == null || key === drag.current.row[lane]) return;
              event.preventDefault();
              setOver(i);
            }}
            onDragLeave={event => {
              if (!event.currentTarget.contains(event.relatedTarget)) setOver(null);
            }}
            onDrop={event => {
              const item = drag.current;
              drag.current = null;
              setOver(null);
              if (!item || key == null || key === item.row[lane]) return;
              event.preventDefault();
              edit(item.row, item.anchor, key, value(item.row, title));
            }}>
            <h3>{label}<span>{items.length}</span></h3>
            {items.map(card)}
          </section>
        );
      })}
    </section>
  );
}
