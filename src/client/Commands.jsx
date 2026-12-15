import React, { useEffect, useId, useRef, useState } from 'react';
import { normalizeSearch } from './format.js';
import { Button } from './primer/button.tsx';
import { Icon } from './Icons.jsx';
import { Input } from './primer/input.tsx';
import './commands.css';

export function destinations(pages, modules, pins, recent) {
  const all = new Map();
  for (const [section, items] of [['pages', pages], ['modules', modules]]) {
    for (const item of items) {
      const path = '/' + section + '/' + item.id;
      all.set(path, { path, title: item.title, kind: section === 'pages' ? 'Page' : 'Module' });
    }
  }
  const ordered = [...new Set([...pins, ...recent, ...all.keys()])];
  return ordered.filter(path => all.has(path)).map(path => ({
    ...all.get(path),
    kind: pins.includes(path) ? 'Pinned' : recent.includes(path) ? 'Recent' : all.get(path).kind,
  }));
}

export default function Commands({ links, actions, navigate, search, close }) {
  const ref = useRef(null);
  const list = useId();
  const [query, setQuery] = useState('');
  const [index, select] = useState(0);
  const words = normalizeSearch(query).split(/\s+/);
  const options = [...links, ...actions].filter(item => {
    const text = normalizeSearch(item.title + ' ' + item.kind);
    return words.every(word => text.includes(word));
  });
  const term = query.trim();
  options.push({
    title: term ? 'Search records for “' + term + '”' : 'Search all records',
    kind: 'Search', run: () => search(term),
  });
  const current = Math.min(index, options.length - 1);
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog.showModal();
    dialog.querySelector('input').focus();
    return () => {
      dialog.close();
      opener?.focus();
    };
  }, []);
  useEffect(() => {
    document.getElementById(list + '-' + current)?.scrollIntoView({ block: 'nearest' });
  }, [list, current, query]);
  function execute(item) {
    close();
    if (item.path) navigate(item.path);
    else item.run();
  }
  return <dialog className="primer-dialog commands" ref={ref} aria-label="Commands"
    onCancel={event => { event.preventDefault(); close(); }}>
    <header>
      <Icon name="search" />
      <Input role="combobox" aria-label="Find pages and commands" placeholder="Find pages and commands…"
        aria-expanded="true" aria-autocomplete="list" aria-controls={list}
        aria-activedescendant={list + '-' + current} autoComplete="off" value={query}
        onChange={event => { setQuery(event.target.value); select(0); }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter') {
            event.preventDefault();
            execute(options[current]);
          }
          if (['ArrowUp', 'ArrowDown'].includes(event.key)) {
            event.preventDefault();
            select((current + (event.key === 'ArrowUp' ? -1 : 1) + options.length) % options.length);
          }
        }} />
      <Button variant="ghost" aria-label="Close commands" onClick={close}><Icon name="close" /></Button>
    </header>
    <div role="listbox" id={list} aria-label="Pages and actions">
      {options.map((item, i) => <div role="option" aria-selected={current === i} key={i} id={list + '-' + i}
        onMouseDown={event => event.preventDefault()} onClick={() => execute(item)}>
        <Icon name={item.icon || (item.kind === 'Pinned' ? 'pin' : item.path ? 'arrow' : 'search')} size={16} />
        <span>{item.title}</span><small>{item.kind}</small>
      </div>)}
    </div>
    <footer>↑ ↓ Move · Enter Select · Esc Close</footer>
  </dialog>;
}
