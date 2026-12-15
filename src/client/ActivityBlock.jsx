import React, { useMemo, useState } from 'react';
import { DataState } from './blocks.jsx';
import { useRows } from './rows.js';
import { compareValues, matchesType } from '../server/query.mjs';
import { displayDate } from './format.js';
import RichText from './RichText.jsx';
import { Button } from './primer/button.tsx';
import RecordDetails from './RecordDetails.jsx';

export default function ActivityBlock({ block, source, revision, view, timeZone, go }) {
  const result = useRows(view.id, 0, true, revision);
  const [selected, setSelected] = useState(null);
  const [count, setCount] = useState(5);
  const type = source.fields[block.date];
  const items = useMemo(() => (result.rows || [])
    .filter(row => matchesType(type, row[block.date]))
    .sort((a, b) => compareValues(type, b[block.date], a[block.date])),
  [result.rows, type, block.date]);
  const position = items.indexOf(selected);
  const omitted = (result.rows?.length || 0) - items.length;
  const title = row => row[block.headline]?.trim() || 'Untitled event';
  return <section className="panel activity" aria-label={block.title}>
    <h2>{block.title}</h2>
    {!items.length ? <DataState result={result} empty="No dated activity." /> :
      <ol>{items.slice(0, count).map((row, i) => (
        <li key={i}>
          <time dateTime={row[block.date]}>{displayDate(row[block.date], type, timeZone)}</time>
          <button type="button" aria-haspopup="dialog" onClick={() => setSelected(row)}>{title(row)}</button>
          {block.body && row[block.body] && <RichText text={row[block.body]} go={go} />}
        </li>
      ))}</ol>}
    {count < items.length && <Button size="small" variant="secondary" onClick={() => setCount(count + 5)}>
      Show more activity ({items.length - count} remaining)
    </Button>}
    {omitted > 0 && <p className="chart-note">Excluded {omitted} with missing or invalid dates.</p>}
    {result.more && <p className="chart-note">Partial activity from {(result.loaded ?? result.rows.length).toLocaleString()} loaded records.</p>}
    {position >= 0 && <RecordDetails title={title(selected)} group={block.title}
      source={source} fields={view.select} row={selected} timeZone={timeZone}
      position={position + 1} total={items.length} onClose={() => setSelected(null)}
      onPrevious={position > 0 ? () => setSelected(items[position - 1]) : undefined}
      onNext={position + 1 < items.length ? () => setSelected(items[position + 1]) : undefined} />}
  </section>;
}
