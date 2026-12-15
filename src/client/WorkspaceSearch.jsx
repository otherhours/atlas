import React, { useEffect, useRef, useState } from 'react';
import { api } from './session.js';
import { Icon } from './Icons.jsx';
import { Button } from './primer/button.tsx';
import { Input } from './primer/input.tsx';
import {
  displayValue,
  fieldLabel,
  isTechnicalField,
  normalizeSearch,
  recordTitle,
} from './format.js';
import RecordDetails from './RecordDetails.jsx';

// Walk only authorized projections, including pages beyond the first 25 rows.
// Keep memory bounded and allow a user to stop or resume a large search.
export async function* searchRows(manifest, query, signal) {
  const needle = normalizeSearch(query.trim());
  const tables = manifest.pages.find((page) => page.id === 'tables');
  const ids = new Set(tables?.blocks.map((block) => block.view));
  // Prefer the table order. Skip a projection only when another view
  // covers all its fields and rows. Earlier views win identical ties.
  const ordered = [...manifest.views].sort((a, b) => Number(ids.has(b.id)) - Number(ids.has(a.id)));
  const views = ordered.filter(
    (view, index) =>
      !ordered.some(
        (other, i) =>
          other.source === view.source &&
          !other.limit &&
          !other.filtered &&
          (view.limit || view.filtered || other.select.length > view.select.length || i < index) &&
          view.select.every((field) => other.select.includes(field)),
      ),
  );
  let scanned = 0,
    failed = 0;
  for (const view of views) {
    const source = manifest.sources.find((item) => item.id === view.source);
    const visible = view.select.filter((field) => !isTechnicalField(field, source));
    const fields = visible.length ? visible : view.select;
    let offset = 0;
    while (!signal.aborted) {
      let data;
      try {
        data = await api(
          '/api/views/' + encodeURIComponent(view.id) + '/rows',
          { signal, page: { offset, limit: 100 } },
        );
      } catch (error) {
        if (signal.aborted) return;
        failed++;
        if (error.status === 401) {
          yield { results: [], scanned, failed, done: true };
          return;
        }
        break;
      }
      const results = [];
      for (const row of data.rows) {
        const field = fields.find(
          (key) =>
            normalizeSearch(row[key] ?? '').includes(needle) ||
            normalizeSearch(displayValue(row[key], source.fields[key], manifest.timezone)).includes(
              needle,
            ),
        );
        if (field)
          results.push({
            row,
            source,
            view,
            field,
            title: recordTitle(row, fields, source.fields, manifest.timezone),
          });
      }
      scanned += data.rows.length;
      yield { results, scanned, failed };
      if (!data.hasMore || !data.rows.length) break;
      offset += data.rows.length;
    }
  }
  yield { results: [], scanned, failed, done: true };
}

export default function WorkspaceSearch({ manifest, close, initialQuery = '' }) {
  const ref = useRef(null);
  const current = useRef(null);
  const [text, setText] = useState(initialQuery);
  const [progress, setProgress] = useState(null);
  const [matches, setMatches] = useState([]);
  const [index, setIndex] = useState(-1);
  const selected = matches[index];
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');
    dialog.querySelector('input').focus();
    return () => {
      current.current?.controller.abort();
      dialog.close?.();
      opener?.focus();
    };
  }, []);
  function reset() {
    current.current?.controller.abort();
    current.current = null;
    setIndex(-1);
    setMatches([]);
    setProgress(null);
  }
  async function run(resume) {
    if (!resume) {
      reset();
      const controller = new AbortController();
      current.current = { controller, iterator: searchRows(manifest, text, controller.signal) };
    }
    const search = current.current;
    setProgress((prev) => ({ ...prev, running: true }));
    let count = 0;
    for (let i = 0; i < 20; i++) {
      const { value, done } = await search.iterator.next();
      if (search.controller.signal.aborted) return;
      if (done) {
        setProgress((prev) => ({ ...prev, running: false, done: true }));
        break;
      }
      count += value.results.length;
      if (value.results.length) setMatches((prev) => [...prev, ...value.results]);
      const pause = count >= 50 || i === 19;
      setProgress({
        scanned: value.scanned,
        failed: value.failed,
        running: !pause && !value.done,
        done: value.done,
      });
      if (pause || value.done) break;
    }
  }
  return (
    <dialog
      className="primer-dialog workspace-search"
      ref={ref}
      aria-label="Search all tables"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header className="search-head">
        <h2>Search all tables</h2>
        <Button variant="ghost" onClick={close} aria-label="Close search">
          <Icon name="close" />
        </Button>
      </header>
      <form
        className="primer-toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim() && !progress?.running) run(false);
        }}
      >
        <Input
          type="search"
          aria-label="Search records"
          value={text}
          placeholder="Search records…"
          onChange={(e) => {
            reset();
            setText(e.target.value);
          }}
        />
        <Button
          type="submit"
          className="primary"
          disabled={!text.trim()}
          loading={progress?.running}
        >
          <Icon name="search" />
          Search
        </Button>
      </form>
      <p role="status">
        {!progress
          ? 'Search the fields available in your configured tables.'
          : (progress.running ? 'Searching… ' : progress.done ? 'Complete · ' : 'Paused · ') +
            matches.length +
            (matches.length === 1 ? ' match in ' : ' matches in ') +
            (progress.scanned || 0).toLocaleString() +
            ' rows'}
        {progress?.failed > 0 && ' · ' + progress.failed + ' unavailable'}
      </p>
      {progress?.done && !matches.length && (
        <Button
          variant="outline"
          onClick={() => {
            reset();
            setText('');
            ref.current.querySelector('input').focus();
          }}
        >
          Clear search
        </Button>
      )}
      {matches.length > 0 && (
        <ul className="primer-list search-results">
          {matches.map(({ row, source, title, field }, i) => {
            const value = displayValue(row[field], source.fields[field], manifest.timezone);
            return (
              <li key={i}>
                <button className="primer-row" type="button" onClick={() => setIndex(i)}>
                  <span className="primer-row-title">
                    <strong>{title}</strong>
                    {value !== title && (
                      <small>
                        {fieldLabel(field)} · {value}
                      </small>
                    )}
                  </span>
                  <span className="primer-row-meta">{source.label || source.id}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {progress && !progress.done && (
        <Button variant="outline" onClick={() => (progress.running ? reset() : run(true))}>
          {progress.running ? 'Cancel search' : 'Search more rows'}
        </Button>
      )}
      {selected && (
        <RecordDetails
          {...selected}
          group={selected.source.label || selected.source.id}
          fields={selected.view.select}
          position={index + 1}
          total={matches.length}
          timeZone={manifest.timezone}
          onClose={() => setIndex(-1)}
          onNext={index + 1 < matches.length ? () => setIndex(index + 1) : undefined}
          onPrevious={index > 0 ? () => setIndex(index - 1) : undefined}
        />
      )}
    </dialog>
  );
}
