import React, { useState } from 'react';
import { calculated, pivot } from './summary.js';
import { displayValue, fieldLabel, recordTitle } from './format.js';
import RecordDetails from './RecordDetails.jsx';
import { Button } from './primer/button.tsx';

const number = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 15 });

function Pager({ axis, offset, size, length, move }) {
  if (length <= size) return null;
  return (
    <div className="primer-toolbar">
      <Button variant="outline" size="small" disabled={!offset} onClick={() => move(offset - size)}>
        Previous {axis}
      </Button>
      <small>{offset + 1}–{Math.min(length, offset + size)} of {length}</small>
      <Button variant="outline" size="small" disabled={offset + size >= length} onClick={() => move(offset + size)}>
        Next {axis}
      </Button>
    </div>
  );
}

export default function PivotTable({ matches, config, source, columns, timeZone, label }) {
  const [top, setTop] = useState(0);
  const [left, setLeft] = useState(0);
  const [detail, setDetail] = useState(null);
  const { calculation, group, across, measure } = config;
  const data = pivot(matches, group, across, measure);
  const offsetY = top < data.rows.size ? top : 0;
  const offsetX = left < data.columns.size ? left : 0;
  const headers = [...data.columns].slice(offsetX, offsetX + 8);
  const visible = [...data.rows].slice(offsetY, offsetY + 12);
  const name = (key, field) => key == null ? 'Empty' : displayValue(key, source.fields[field], timeZone);
  const format = bucket => {
    const value = calculated(bucket, calculation);
    return value == null ? '—' : number.format(value);
  };
  const title = label + ' by ' + fieldLabel(group) + ' and ' + fieldLabel(across);
  const current = detail?.records[detail.position];
  return (
    <>
      <div className="pivot-scroll" role="region" tabIndex={0} aria-label="Pivot results">
        <table aria-label={title}>
          <thead>
            <tr>
              <th scope="col">{fieldLabel(group)}</th>
              <th scope="col">Total</th>
              {headers.map(([key], i) => <th key={i} scope="col">{name(key, across)}</th>)}
            </tr>
          </thead>
          <tbody>
            {visible.map(([key, { cells, total }], index) => (
              <tr key={index}>
                <th scope="row">{name(key, group)}</th>
                <td>{format(total)}</td>
                {headers.map(([column], i) => {
                  const cell = cells.get(column);
                  const caption = name(key, group) + ' · ' + name(column, across);
                  return (
                    <td key={i}>
                      {cell ? (
                        <Button variant="ghost" size="small"
                          aria-label={caption + ' · ' + format(cell) + ' · Inspect records'}
                          onClick={() => setDetail({ records: cell.records, position: 0, caption })}>
                          {format(cell)}
                        </Button>
                      ) : '—'}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{format(data.grand)}</td>
              {headers.map(([, bucket], i) => <td key={i}>{format(bucket)}</td>)}
            </tr>
          </tfoot>
        </table>
      </div>
      <Pager axis="rows" offset={offsetY} size={12} length={data.rows.size} move={setTop} />
      <Pager axis="columns" offset={offsetX} size={8} length={data.columns.size} move={setLeft} />
      <small>Choose a value to inspect records. Totals include all groups in scope.</small>
      {current && (
        <RecordDetails title={recordTitle(current, columns, source.fields, timeZone)}
          group={detail.caption} row={current} fields={columns} source={source} timeZone={timeZone}
          position={detail.position + 1} total={detail.records.length} onClose={() => setDetail(null)}
          onPrevious={detail.position ? () => setDetail({ ...detail, position: detail.position - 1 }) : undefined}
          onNext={detail.position + 1 < detail.records.length
            ? () => setDetail({ ...detail, position: detail.position + 1 }) : undefined} />
      )}
    </>
  );
}
