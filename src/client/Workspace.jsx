import React, { useState, useEffect, useRef, useMemo } from 'react';
import { api } from './session.js';
import { FormBlock, LineBlock, TableBlock } from './blocks.jsx';
import { BreakdownBlock } from './BreakdownBlock.jsx';
import { Icon } from './Icons.jsx';
import ModulePage from '../modules/ModulePage.jsx';
import { workspacePages, layoutOf } from '../server/navigation.mjs';
import { preferenceKey, usePreference } from './preferences.js';
import { LayoutTools, Preview, SectionPicker } from './Dashboard.jsx';
import WorkspaceSearch from './WorkspaceSearch.jsx';

export function Brand() {
  return (
    <span className="brand">
      <svg width="33" height="33" viewBox="0 0 40 40" aria-hidden="true">
        <rect width="40" height="40" rx="10" fill="currentColor" />
        <path d="M7 29 16.5 9h5.8L32 29h-5l-2.6-6H14.6L12 29zm9.2-10h6.5L19.5 12z" fill="#edf5b7" />
      </svg>
      <span>Atlas</span>
    </span>
  );
}

class BlockBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <section className="panel">
        <h2>{this.props.title}</h2>
        <p role="alert" className="notice">
          This block could not be displayed.
        </p>
      </section>
    ) : (
      this.props.children
    );
  }
}

function initialWidth(block, blocks) {
  const i = blocks.indexOf(block);
  if (block.width) return block.width;
  if (block.type === 'line' && blocks[i + 1]?.type === 'form') return 8;
  if (block.type === 'form' && blocks[i - 1]?.type === 'line') return 4;
  return 12;
}

function Blocks({ page, manifest, revision, scope, go, editing, openSearch }) {
  const layout = layoutOf(page);
  const single = layout !== 'dashboard';
  const [choices, save] = usePreference(scope + ':layout:' + page.id, {});
  const [versions, setVersions] = useState({});
  const readSection = () => new URLSearchParams(location.search).get('section');
  const [section, setSection] = useState(readSection);
  useEffect(() => {
    const sync = () => setSection(readSection());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  function choose(id) {
    const url = new URL(location.href);
    url.searchParams.set('section', id);
    history.pushState(null, '', url);
    setSection(id);
  }
  const { blocks } = page;
  const active = blocks.find((b) => b.id === section) || blocks[0];
  const order = Array.isArray(choices.order) ? choices.order : [];
  const sorted = [...blocks].sort(
    (a, b) =>
      (order.includes(a.id) ? order.indexOf(a.id) : Infinity) -
      (order.includes(b.id) ? order.indexOf(b.id) : Infinity),
  );
  function change(index, update) {
    const ids = sorted.map((b) => b.id);
    const widths = { ...choices.widths };
    if (update.move) ids.splice(index + update.move, 0, ...ids.splice(index, 1));
    else widths[ids[index]] = update.width;
    save({ order: ids, widths });
  }
  function refresh(id) {
    setVersions((prev) => ({ ...prev, [id]: (prev[id] || 0) + 1 }));
  }
  if (!blocks.length)
    return (
      <section className="panel empty-capture">
        <Icon name="plusBox" size={32} />
        <h2>No entry forms available</h2>
        <p>
          {!manifest.sources.some((source) => source.permissions.includes('create')) &&
            'This workspace is read-only. '}
          Capture shows forms for sources that allow new records.
        </p>
        <a href="/pages/tables" onClick={go}>
          Browse tables
        </a>
      </section>
    );
  return (
    <>
      {editing && (
        <div className="layout-banner">
          <span>Move blocks or change their widths. This layout is saved in this browser.</span>
          <button onClick={() => save({})}>Reset layout</button>
        </div>
      )}
      {single && layout !== 'capture' && (
        <div className="database-bar">
          <SectionPicker
            page={page}
            active={active}
            choose={choose}
            database={layout === 'database'}
          />
          {layout === 'database' && (
            <button onClick={openSearch}>
              <Icon name="search" size={16} />
              Search all tables
            </button>
          )}
        </div>
      )}
      <div className={'blocks layout-' + layout + (editing ? ' customizing' : '')}>
        {layout === 'capture' && (
          <div className="capture-options">
            <h2>New entry</h2>
            {blocks.map((block) => (
              <button
                key={block.id}
                aria-pressed={block === active}
                onClick={() => choose(block.id)}
              >
                <Icon name={pageIcon({ id: block.page })} />
                {block.title}
                <Icon name="arrow" size={14} />
              </button>
            ))}
          </div>
        )}
        {(single ? [active] : sorted).map((block, index) => {
          const view = manifest.views.find((v) => v.id === block.view);
          const source = manifest.sources.find((s) => s.id === (block.source || view?.source));
          const opts = {
            block,
            view,
            source,
            scope,
            revision: revision + ':' + (versions[source?.id] || 0),
            timeZone: manifest.timeZone || manifest.timezone,
          };
          let element;
          if (block.type === 'table' && view && source)
            element = <TableBlock {...opts} onSave={refresh} />;
          else if (block.type === 'preview' && view && source)
            element = <Preview {...opts} go={go} />;
          else if (block.type === 'line' && view && source)
            element = <LineBlock {...opts} go={go} />;
          else if (block.type === 'breakdown' && view && source)
            element = <BreakdownBlock {...opts} />;
          else if (block.type === 'form' && source)
            element = <FormBlock {...opts} onSave={refresh} />;
          else
            element = (
              <p className="notice panel" role="alert">
                Check the configuration for {block.title}.
              </p>
            );
          const configured = choices.widths?.[block.id];
          const width = single
            ? 12
            : [4, 5, 6, 7, 8, 12].includes(configured)
              ? configured
              : initialWidth(block, blocks);
          return (
            <div
              className={'block-slot slot-' + block.type}
              key={block.id}
              style={{ '--span': width }}
            >
              {editing && (
                <LayoutTools
                  {...{ block, index, width }}
                  length={blocks.length}
                  change={(update) => change(index, update)}
                />
              )}
              <BlockBoundary key={revision} title={block.title}>
                {element}
              </BlockBoundary>
              {layout === 'capture' && block.page && (
                <a className="capture-link" href={'/pages/' + block.page} onClick={go}>
                  Open {manifest.pages.find((p) => p.id === block.page)?.title}{' '}
                  <Icon name="external" size={14} />
                </a>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

function pageIcon(page) {
  const icons = {
    home: 'home',
    weight: 'weight',
    'morning-planning': 'planning',
    people: 'people',
    finance: 'finance',
    work: 'work',
    movies: 'movies',
    logs: 'logs',
    tables: 'grid',
    capture: 'plusBox',
    'database-map': 'database',
    'ci-cd': 'pipeline',
  };
  return (
    icons[page.id] ||
    (page.blocks?.some((b) => b.type === 'line')
      ? 'chart'
      : page.blocks?.some((b) => b.type === 'form')
        ? 'edit'
        : 'grid')
  );
}

function GroupEditor({ pages, groups, save, close }) {
  const ref = useRef(null);
  const [values, set] = useState(groups);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');
    return () => dialog.close?.();
  }, []);
  return (
    <dialog
      className="record-dialog group-editor"
      ref={ref}
      onCancel={close}
      aria-label="Organize pages"
    >
      <h2>Organize pages</h2>
      <form
        className="entry-form"
        onSubmit={(e) => {
          e.preventDefault();
          save(Object.fromEntries(pages.map((p) => [p.id, values[p.id]?.trim() || 'Pages'])));
          close();
        }}
      >
        <p>Give pages the same group name to place them together.</p>
        <datalist id="group-names">
          {[...new Set(['Pages', ...Object.values(values)])]
            .filter((v) => typeof v === 'string' && v)
            .map((v) => (
              <option key={v} value={v} />
            ))}
        </datalist>
        {pages.map((p) => (
          <label key={p.id}>
            {p.title}
            <input
              value={typeof values[p.id] === 'string' ? values[p.id] : 'Pages'}
              maxLength={36}
              list="group-names"
              onChange={(e) => set({ ...values, [p.id]: e.target.value })}
            />
          </label>
        ))}
        <div className="dialog-actions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primary">Save groups</button>
        </div>
      </form>
    </dialog>
  );
}

export default function Workspace({ manifest, mode, onLogout }) {
  const pages = useMemo(() => workspacePages(manifest.pages), [manifest]);
  const modules = manifest.modules || [];
  const scope = preferenceKey(manifest, mode);
  const [path, setPath] = useState(location.pathname);
  const [mobile, setMobile] = useState(false);
  const [collapsed, collapse] = usePreference(scope + ':collapsed', false);
  const [groups, saveGroups] = usePreference(scope + ':groups', {});
  const [closed, saveClosed] = usePreference(scope + ':closed', []);
  const [organize, setOrganize] = useState(false);
  const [editing, setEditing] = useState(false);
  const [searching, setSearching] = useState(false);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const finder = useRef(null);
  const pendingFind = useRef(false);
  const [pins, setPins] = usePreference('atlas.pinned.v1:' + manifest.title + ':' + mode, []);
  const matches = (item) => item.title.toLowerCase().includes(filter.trim().toLowerCase());
  const configured = pages.find((p) => p.id === manifest.home) || pages[0];
  const overview = pages.find((p) => p.overview);
  const home = overview && configured.id === 'weight' ? overview : configured;
  const page = path === '/' ? home : pages.find((p) => path === '/pages/' + p.id);
  const plugin = modules.find((m) => path === '/modules/' + m.id);
  const selection = page || plugin;
  const selectedPath = page ? '/pages/' + page.id : plugin ? '/modules/' + plugin.id : '';
  const pinned = pins.includes(selectedPath);
  const canEdit = page && layoutOf(page) === 'dashboard' && page.blocks.length > 1;
  const capture = pages.find((p) => p.id === 'capture');
  const normal = pages.filter((p) => p !== overview && p !== capture);
  const grouped = new Map();
  for (const item of normal) {
    const name = (typeof groups[item.id] === 'string' && groups[item.id].trim()) || 'Pages';
    if (!grouped.has(name)) grouped.set(name, []);
    grouped.get(name).push(item);
  }
  function openFinder() {
    pendingFind.current =
      collapsed || (!mobile && !!window.matchMedia?.('(max-width: 760px)').matches);
    if (window.matchMedia?.('(max-width: 760px)').matches) setMobile(true);
    if (collapsed) collapse(false);
    finder.current?.focus();
  }
  useEffect(() => {
    function shortcut(e) {
      if (
        !(e.metaKey || e.ctrlKey) ||
        e.key.toLowerCase() !== 'k' ||
        document.querySelector('dialog[open]')
      )
        return;
      e.preventDefault();
      openFinder();
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [collapsed, mobile]);
  useEffect(() => {
    if (pendingFind.current) {
      pendingFind.current = false;
      finder.current?.focus();
    }
  }, [mobile, collapsed]);
  function resetNavigation() {
    setFilter('');
    setMobile(false);
    setEditing(false);
    setError('');
    setSearching(false);
    setOrganize(false);
  }
  useEffect(() => {
    function back() {
      setPath(location.pathname);
      resetNavigation();
    }
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  useEffect(() => {
    if (path === '/' && home && location.pathname === '/') {
      const url = '/pages/' + home.id;
      history.replaceState(null, '', url + location.search);
      setPath(url);
    }
    document.title = (selection?.title ? selection.title + ' · ' : '') + 'Atlas';
  }, [path, home, selection]);
  useEffect(() => {
    if (!mobile) return;
    const close = (e) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
        setMobile(false);
        document.querySelector('.nav-toggle')?.focus();
      }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [mobile]);
  function go(e) {
    if (e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    const url = new URL(e.currentTarget.href);
    if (url.pathname === '/') url.pathname = '/pages/' + home.id;
    if (url.href !== location.href) history.pushState(null, '', url);
    if (path === url.pathname) window.dispatchEvent(new Event('popstate'));
    setPath(url.pathname);
    resetNavigation();
    window.scrollTo(0, 0);
  }
  function link(item, section = 'pages') {
    return (
      <a
        key={item.id}
        className="nav-link"
        aria-label={item.title}
        title={item.title}
        aria-current={item === selection ? 'page' : undefined}
        href={'/' + section + '/' + item.id}
        onClick={go}
      >
        <Icon name={pageIcon(item)} />
        <span>{item.title}</span>
      </a>
    );
  }
  const firstGroup = grouped.keys().next().value;
  return (
    <div className={'shell' + (mobile ? ' nav-open' : '') + (collapsed ? ' rail' : '')}>
      <a href="#content" className="skip">
        Skip to content
      </a>
      <aside id="workspace-nav">
        <div className="brand-row">
          <a href="/" className="brand-link" onClick={go} aria-label="Atlas home">
            <Brand />
          </a>
          <button
            className="rail-toggle"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => {
              collapse(!collapsed);
              setFilter('');
            }}
          >
            <Icon name="panel" size={17} />
          </button>
          <button
            className="mobile-close"
            onClick={() => setMobile(false)}
            aria-label="Dismiss menu"
          >
            <Icon name="close" />
          </button>
        </div>
        <button className="rail-find" onClick={openFinder} aria-label="Expand page finder">
          <Icon name="search" />
        </button>
        <label className="nav-finder">
          <Icon name="search" size={16} />
          <input
            ref={finder}
            type="search"
            value={filter}
            placeholder="Find a page"
            aria-label="Find a page"
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && filter) {
                e.stopPropagation();
                setFilter('');
              }
              if (e.key === 'Enter' && filter.trim()) {
                e.preventDefault();
                document.querySelector('#workspace-nav nav a')?.click();
              }
            }}
          />
          <kbd>⌘ K</kbd>
        </label>
        {[overview, capture].some((p) => p && matches(p)) && (
          <nav aria-label="Workspace">
            {[overview, capture].filter((p) => p && matches(p)).map((p) => link(p))}
          </nav>
        )}
        {!!pins.length && !filter && (
          <nav aria-label="Pinned pages">
            <h2 className="nav-heading">Pinned</h2>
            {pages.filter((p) => pins.includes('/pages/' + p.id)).map((p) => link(p))}
            {modules
              .filter((m) => pins.includes('/modules/' + m.id))
              .map((m) => link(m, 'modules'))}
          </nav>
        )}
        {[...grouped].map(([name, items]) => {
          const hidden = !filter && !collapsed && closed.includes(name);
          if (!items.some(matches)) return null;
          return (
            <nav key={name} aria-label={name}>
              <div className="nav-section">
                <h2 className="nav-heading">
                  <button
                    aria-expanded={!hidden}
                    onClick={() =>
                      saveClosed(hidden ? closed.filter((v) => v !== name) : [...closed, name])
                    }
                  >
                    {name}
                    <Icon name={hidden ? 'arrow' : 'down'} size={12} />
                  </button>
                </h2>
                {name === firstGroup && (
                  <button
                    className="organize"
                    title="Organize pages"
                    aria-label="Organize pages"
                    onClick={() => setOrganize(true)}
                  >
                    <Icon name="sliders" size={15} />
                  </button>
                )}
              </div>
              {!hidden && items.filter(matches).map((p) => link(p))}
            </nav>
          );
        })}
        {modules.some(matches) && (
          <nav aria-label="Modules">
            <h2 className="nav-heading">Modules</h2>
            {modules.filter(matches).map((m) => link(m, 'modules'))}
          </nav>
        )}
        {![...pages, ...modules].some(matches) && (
          <p role="status" className="no-pages">
            No matching pages
          </p>
        )}
        <div className="connection">
          <span className="connection-icon">
            <Icon name="database" size={16} />
          </span>
          <span>
            {mode === 'demo' ? 'Demo workspace' : 'Supabase workspace'}
            <small>
              {mode === 'demo' ? manifest.demoNotice || 'Resets on server restart' : manifest.title}
            </small>
          </span>
          {mode === 'supabase' && (
            <button
              aria-label="Sign out"
              title="Sign out"
              onClick={async () => {
                try {
                  await onLogout();
                } catch (err) {
                  setError(err.message);
                }
              }}
            >
              <Icon name="logout" />
            </button>
          )}
        </div>
      </aside>
      {mobile && (
        <button
          className="scrim"
          aria-label="Dismiss navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <div className="workspace-body">
        <header className="topbar">
          <button
            className="nav-toggle"
            aria-label={mobile ? 'Close navigation' : 'Open navigation'}
            aria-expanded={mobile}
            aria-controls="workspace-nav"
            onClick={() => setMobile(!mobile)}
          >
            <Icon name="menu" />
          </button>
          <span className="crumb-home">Workspace</span>
          <Icon name="arrow" size={12} />
          <span className="crumb-title">{selection?.title || 'Page not found'}</span>
          <div className="page-actions">
            <button
              aria-label="Search workspace records"
              title="Search all tables"
              onClick={() => setSearching(true)}
            >
              <Icon name="search" size={17} />
            </button>
            {selection && (
              <>
                <button
                  className="pin-page"
                  aria-pressed={pinned}
                  aria-label={pinned ? 'Unpin page' : 'Pin page'}
                  title={pinned ? 'Unpin page' : 'Pin page'}
                  onClick={() =>
                    setPins(
                      pinned ? pins.filter((p) => p !== selectedPath) : [...pins, selectedPath],
                    )
                  }
                >
                  <Icon name="pin" size={16} />
                </button>
                <button
                  className="refresh"
                  aria-label="Refresh"
                  title="Refresh page"
                  onClick={() => setRevision((v) => v + 1)}
                >
                  <Icon name="refresh" size={16} />
                  <span>Refresh</span>
                </button>
              </>
            )}
            {capture && capture.blocks.length > 0 && page !== capture && (
              <a
                className="primary quick-add"
                href="/pages/capture"
                onClick={go}
                aria-label="New entry"
              >
                <Icon name="plus" size={16} />
                <span>New entry</span>
              </a>
            )}
          </div>
        </header>
        <main id="content" className="content">
          <div className="page-head">
            <div>
              {page?.overview && (
                <p className="today">
                  {new Intl.DateTimeFormat('en-US', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                    timeZone: manifest.timezone,
                  }).format(new Date())}
                </p>
              )}
              <h1>{selection?.title || 'Page not found'}</h1>
              {selection?.description && <p>{selection.description}</p>}
            </div>
            {canEdit && (
              <button
                className={editing ? 'primary' : 'customize'}
                onClick={() => setEditing(!editing)}
              >
                <Icon name={editing ? 'check' : 'sliders'} size={16} />
                {editing ? 'Done' : 'Edit layout'}
              </button>
            )}
          </div>
          {error && (
            <p role="alert" className="error-text">
              {error}
            </p>
          )}
          {page ? (
            <Blocks
              key={page.id}
              {...{ page, manifest, scope, revision, go, editing }}
              openSearch={() => setSearching(true)}
            />
          ) : plugin ? (
            <BlockBoundary key={plugin.id + ':' + revision} title={plugin.title}>
              <ModulePage id={plugin.id} api={api} />
            </BlockBoundary>
          ) : (
            home && (
              <a href={'/pages/' + home.id} onClick={go}>
                Go to {home.title}
              </a>
            )
          )}
        </main>
      </div>
      {organize && (
        <GroupEditor
          pages={normal}
          groups={groups}
          save={saveGroups}
          close={() => setOrganize(false)}
        />
      )}
      {searching && <WorkspaceSearch manifest={manifest} close={() => setSearching(false)} />}
    </div>
  );
}
