import React from 'react';
import { Button } from './primer/button.tsx';
import { Input } from './primer/input.tsx';
import { Select } from './primer/select.tsx';
import { fieldLabel } from './format.js';
import { conditionLabel, operators, maxDepth } from './filters.js';

function Condition({ columns, fields, value, onChange }) {
  const { field, op } = value;
  const type = fields[field];
  const range = op === 'after' || op === 'before';
  const numeric = type === 'number' && (range || op === 'equals');
  return (
    <>
      <label className="primer-field">
        Column
        <Select value={field} onChange={e =>
          onChange({ field: e.target.value, op: 'contains', value: '' })}>
          {columns.map(key => <option key={key} value={key}>{fieldLabel(key)}</option>)}
        </Select>
      </label>
      <label className="primer-field">
        Condition
        <Select value={op} onChange={e => onChange({ field, op: e.target.value, value: '' })}>
          {operators(type).map(key => (
            <option value={key} key={key}>{conditionLabel(key, type)}</option>
          ))}
        </Select>
      </label>
      {op !== 'empty' && (
        <label className="primer-field">
          Value
          <Input aria-label="Filter value" value={value.value}
            type={numeric ? 'number' : !range ? 'text' : type === 'timestamp' ? 'datetime-local' : type}
            step={numeric ? 'any' : undefined}
            onChange={e => onChange({ field, op, value: e.target.value })} />
        </label>
      )}
    </>
  );
}

export default function FilterGroup({ columns, fields, value, onChange, depth = 0 }) {
  const blank = () => ({ field: columns[0], op: 'contains', value: '' });
  const { mode, rules } = value?.rules ? value : { mode: 'all', rules: [value || blank()] };
  function replace(index, child) {
    const next = rules.slice();
    if (child) next[index] = child;
    else next.splice(index, 1);
    onChange(next.length ? { mode, rules: next } : null);
  }
  return (
    <div className="filter-group" role="group" aria-label={depth ? 'Condition group' : 'Filter conditions'}>
      {rules.length > 1 && (
        <label className="primer-field">
          Match
          <Select value={mode} onChange={e => onChange({ mode: e.target.value, rules })}>
            <option value="all">All conditions (AND)</option>
            <option value="any">Any condition (OR)</option>
          </Select>
        </label>
      )}
      {rules.map((child, index) => (
        <div key={index} className="primer-toolbar filter-row">
          {child.rules ? (
            <FilterGroup columns={columns} fields={fields} value={child}
              depth={depth + 1} onChange={next => replace(index, next)} />
          ) : (
            <Condition columns={columns} fields={fields} value={child}
              onChange={next => replace(index, next)} />
          )}
          {(rules.length > 1 || child.rules) && (
            <Button variant="ghost" size="small" onClick={() => replace(index, null)}>
              {child.rules ? 'Remove group' : 'Remove condition'}
            </Button>
          )}
        </div>
      ))}
      <div className="primer-toolbar">
        <Button variant="outline" size="small" onClick={() => replace(rules.length, blank())}>
          Add condition
        </Button>
        {depth + 1 < maxDepth && (
          <Button variant="ghost" size="small" onClick={() =>
            replace(rules.length, { mode: 'any', rules: [blank(), blank()] })}>
            Add group
          </Button>
        )}
      </div>
    </div>
  );
}
