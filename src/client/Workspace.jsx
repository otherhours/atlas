import Commands, { destinations } from './Commands.jsx';
import ActivityBlock from './ActivityBlock.jsx';
import RichText from './RichText.jsx';
import DashboardFilter from './DashboardFilter.jsx';
import ScatterBlock from './ScatterBlock.jsx';
import MetricBlock from './MetricBlock.jsx';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Button } from './primer/button.tsx';
import { Input } from './primer/input.tsx';
import { Select } from './primer/select.tsx';
import { api } from './session.js';
import FormBlock from './FormBlock.jsx';
import { LineBlock, TableBlock } from './blocks.jsx';
import { BreakdownBlock } from './BreakdownBlock.jsx';
import { Icon } from './Icons.jsx';
import atlasMark from './brand/atlas.svg?no-inline';
import ModulePage from '../modules/ModulePage.jsx';
import { workspacePages, layoutOf } from '../server/navigation.mjs';
import { preferenceKey, usePreference } from './preferences.js';
import { LayoutTools, Preview, SectionPicker } from './Dashboard.jsx';
import WorkspaceSearch from './WorkspaceSearch.jsx';

export function Brand() {
  return (
    <span className="brand">
      <img src={atlasMark} width="32" height="32" alt="" />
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
  if (block.type === 'metric') return 4;
  if (['donut', 'bar', 'area', 'scatter', 'markdown', 'activity'].includes(block.type)) return 6;
  if (blocks[0]?.type === 'form' && blocks[1]?.type === 'line' && i < 2)
    return i === 0 ? 4 : 8;
  if (block.type === 'line' && blocks[i + 1]?.type === 'form') return 8;
  if (block.type === 'form' && blocks[i - 1]?.type === 'line') return 4;
  return 12;
}

function Blocks({ page, manifest, revision, scope, go, editing, openSearch, drafts, versions, refresh }) {
  const layout = layoutOf(page);
  const single = layout !== 'dashboard';
  const [choices, save] = usePreference(scope + ':layout:' + page.id, {});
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
        <div className="layout-banner primer-toolbar">
          <span>Move blocks or change their widths. This layout is saved in this browser.</span>
          <Button variant="ghost" onClick={() => save({})}>
            Reset layout
          </Button>
        </div>
      )}
      {single && layout !== 'capture' && (
        <div className="database-bar primer-toolbar">
          <SectionPicker
            page={page}
            active={active}
            choose={choose}
            database={layout === 'database'}
          />
          {layout === 'database' && (
            <Button variant="secondary" onClick={openSearch}>
              <Icon name="search" size={16} />
              Search all tables
            </Button>
          )}
        </div>
      )}
      <DashboardFilter filter={page.dashboardFilter} manifest={manifest} revision={revision} versions={versions}>
      <div className={'blocks layout-' + layout + (editing ? ' customizing' : '')}>
        {layout === 'capture' && (
          <div className="capture-options">
            <h2>New entry</h2>
            <label className="capture-picker primer-field">
              New entry
              <Select value={active.id} onChange={(event) => choose(event.target.value)}>
                {blocks.map((block) => (
                  <option key={block.id} value={block.id}>
                    {block.title}
                  </option>
                ))}
              </Select>
            </label>
            {blocks.map((block) => (
              <Button
                variant="ghost"
                key={block.id}
                aria-pressed={block === active}
                onClick={() => choose(block.id)}
              >
                <Icon name={pageIcon({ id: block.page })} />
                {block.title}
                <Icon name="arrow" size={14} />
              </Button>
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
            element = <TableBlock manifest={manifest} {...opts} onSave={refresh} />;
          else if (block.type === 'markdown')
            element = <section className="panel dashboard-note" aria-label={block.title}>
              <h2>{block.title}</h2>
              <RichText text={block.text} />
            </section>;
          else if (block.type === 'activity' && view && source)
            element = <ActivityBlock {...opts} />;
          else if (block.type === 'metric' && view && source)
            element = <MetricBlock {...opts} />;
          else if (block.type === 'preview' && view && source)
            element = <Preview {...opts} go={go} />;
          else if (block.type === 'scatter' && view && source)
            element = <ScatterBlock {...opts} />;
          else if (['line', 'area'].includes(block.type) && view && source)
            element = <LineBlock {...opts} go={go} />;
          else if (['breakdown', 'bar', 'donut'].includes(block.type) && view && source)
            element = <BreakdownBlock {...opts} />;
          else if (block.type === 'form' && source)
            element = <FormBlock {...opts} drafts={drafts} onSave={refresh} />;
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
                <a
                  className="capture-link primer-button primer-button-ghost"
                  href={'/pages/' + block.page}
                  onClick={go}
                >
                  Open {manifest.pages.find((p) => p.id === block.page)?.title}{' '}
                  <Icon name="external" size={14} />
                </a>
              )}
            </div>
          );
        })}
      </div>
      </DashboardFilter>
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
    const opener = document.activeElement;
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');
    return () => {
      dialog.close?.();
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog
      className="primer-dialog record-dialog group-editor"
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
            <Input
              value={typeof values[p.id] === 'string' ? values[p.id] : 'Pages'}
              maxLength={36}
              list="group-names"
              onChange={(e) => set({ ...values, [p.id]: e.target.value })}
            />
          </label>
        ))}
        <div className="dialog-actions">
          <Button variant="ghost" type="button" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" className="primary">
            Save groups
          </Button>
        </div>
      </form>
    </dialog>
  );
}

export default function Workspace({ manifest, mode, onLogout, theme, setTheme }) {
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
  const [commands, setCommands] = useState(false);
  const [recent, setRecent] = useState([]);
  const [start, setStart] = usePreference(scope + ':start', '');
  const [revision, setRevision] = useState(0);
  const [drafts] = useState(() => new Map());
  const [versions, setVersions] = useState({});
  function refresh(id) {
    setVersions((prev) => ({ ...prev, [id]: (prev[id] || 0) + 1 }));
  }
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const finder = useRef(null);
  const navToggle = useRef(null);
  const closeMenu = useRef(null);
  const pendingFind = useRef(false);
  const [pins, setPins] = usePreference('atlas.pinned.v1:' + manifest.title + ':' + mode, []);
  const matches = (item) => item.title.toLowerCase().includes(filter.trim().toLowerCase());
  const configured = pages.find((p) => p.id === manifest.home) || pages[0];
  const overview = pages.find((p) => p.overview);
  const defaultHome = overview && configured.id === 'weight' ? overview : configured;
  const home = pages.find(item => item.id === start) || defaultHome;
  const page = path === '/' ? home : pages.find((p) => path === '/pages/' + p.id);
  const plugin = modules.find((m) => path === '/modules/' + m.id);
  const selection = page || plugin;
  const selectedPath = page ? '/pages/' + page.id : plugin ? '/modules/' + plugin.id : '';
  const pinned = pins.includes(selectedPath);
  const links = destinations(pages, modules, pins, recent.filter(value => value !== selectedPath));
  const quickLinks = links.filter(item => item.path !== selectedPath && ['Pinned', 'Recent'].includes(item.kind)).slice(0, 6);
  function togglePin() {
    setPins(pinned ? pins.filter(value => value !== selectedPath) : [...pins, selectedPath]);
  }
  useEffect(() => {
    if (selectedPath) setRecent(prev => [selectedPath, ...prev.filter(value => value !== selectedPath)].slice(0, 7));
  }, [selectedPath]);
  const canEdit = page && layoutOf(page) === 'dashboard' && page.blocks.length > 1;
  const capture = pages.find((p) => p.id === 'capture');
  const normal = pages.filter((p) => p !== overview && p !== capture);
  const grouped = new Map();
  for (const item of normal) {
    const name = (typeof groups[item.id] === 'string' && groups[item.id].trim()) || 'Pages';
    if (!grouped.has(name)) grouped.set(name, []);
    grouped.get(name).push(item);
  }
  function closeDrawer() {
    setMobile(false);
    requestAnimationFrame(() => navToggle.current?.focus());
  }
  function openFinder() {
    const narrow = window.matchMedia?.('(max-width: 860px)').matches;
    pendingFind.current = narrow ? !mobile : collapsed;
    if (narrow) setMobile(true);
    else if (collapsed) collapse(false);
    finder.current?.focus();
  }
  useEffect(() => {
    function shortcut(e) {
      if (
        !(e.metaKey || e.ctrlKey) ||
        e.altKey || e.shiftKey || !['k', '/'].includes(e.key.toLowerCase()) ||
        document.querySelector('dialog[open]')
      )
        return;
      e.preventDefault();
      if (e.key === '/') setCommands(true);
      else openFinder();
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
    setCommands(false);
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
    const viewport = window.matchMedia('(max-width: 860px)');
    const resize = () => {
      if (!viewport.matches) setMobile(false);
    };
    if (document.activeElement !== finder.current) closeMenu.current?.focus();
    viewport.addEventListener('change', resize);
    const close = (e) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
        closeDrawer();
      }
    };
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('keydown', close);
      viewport.removeEventListener('change', resize);
    };
  }, [mobile]);
  function go(e) {
    if (e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(e.currentTarget.href);
  }
  function navigate(href) {
    const url = new URL(href, location.href);
    if (url.pathname === '/') url.pathname = '/pages/' + home.id;
    if (url.href !== location.href) history.pushState(null, '', url);
    if (path === url.pathname) window.dispatchEvent(new Event('popstate'));
    setPath(url.pathname);
    resetNavigation();
    if (mobile)
      requestAnimationFrame(() =>
        document.getElementById('content')?.focus({ preventScroll: true }),
      );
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
    <div
      className={
        'shell primer-workspace primer-ledger' +
        (mobile ? ' is-nav-open' : '') +
        (collapsed ? ' rail' : '')
      }
    >
      <a href="#content" className="skip" inert={mobile}>
        Skip to content
      </a>
      <aside className="primer-nav" id="workspace-nav" aria-label="Workspace navigation">
        <div className="brand-row">
          <a href="/" className="brand-link" onClick={go} aria-label="Atlas home">
            <Brand />
          </a>
          <Button
            variant="ghost"
            className="rail-toggle"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => {
              collapse(!collapsed);
              setFilter('');
            }}
          >
            <Icon name="panel" size={17} />
          </Button>
          <Button
            variant="ghost"
            className="mobile-close"
            ref={closeMenu}
            onClick={closeDrawer}
            aria-label="Dismiss menu"
          >
            <Icon name="close" />
          </Button>
        </div>
        <Button
          variant="ghost"
          className="rail-find"
          onClick={openFinder}
          aria-label="Expand page finder"
        >
          <Icon name="search" />
        </Button>
        <label className="nav-finder">
          <Icon name="search" size={16} />
          <Input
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
          <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd>
        </label>
        <Button variant="ghost" className="command-open" aria-label="Commands"
          aria-keyshortcuts="Control+/ Meta+/" title="Commands" onClick={() => setCommands(true)}>
          <Icon name="commands" size={16} /><span>Commands</span>
          <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ /' : 'Ctrl /'}</kbd>
        </Button>
        <div className="destinations">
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
            const hidden = !filter && (!collapsed || mobile) && closed.includes(name);
            if (!items.some(matches)) return null;
            return (
              <nav key={name} aria-label={name}>
                <div className="nav-section">
                  <h2 className="nav-heading">
                    <Button
                      variant="ghost"
                      aria-expanded={!hidden}
                      onClick={() =>
                        saveClosed(hidden ? closed.filter((v) => v !== name) : [...closed, name])
                      }
                    >
                      {name}
                      <Icon name={hidden ? 'arrow' : 'down'} size={12} />
                    </Button>
                  </h2>
                  {name === firstGroup && (
                    <Button
                      variant="ghost"
                      className="organize"
                      title="Organize pages"
                      aria-label="Organize pages"
                      onClick={() => setOrganize(true)}
                    >
                      <Icon name="sliders" size={15} />
                    </Button>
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
        </div>
        <div className="connection">
          <label className="appearance" title={'Appearance · ' + theme}>
            <Icon name="appearance" size={18} />
            <Select
              aria-label="Appearance"
              title={'Appearance · ' + theme}
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </Select>
          </label>
          <span className="connection-icon">
            <Icon name="database" size={16} />
          </span>
          <span className="connection-name">
            {mode === 'demo' ? 'Demo workspace' : 'Supabase workspace'}
            <small>
              {mode === 'demo' ? manifest.demoNotice || 'Resets on server restart' : manifest.title}
            </small>
          </span>
          {mode === 'supabase' && (
            <Button
              variant="ghost"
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
            </Button>
          )}
        </div>
      </aside>
      {mobile && (
        <button
          className="primer-nav-backdrop"
          aria-label="Dismiss navigation"
          tabIndex={-1}
          onClick={closeDrawer}
        />
      )}
      <div className="workspace-body primer-main" inert={mobile}>
        <header className="topbar primer-toolbar">
          <Button
            variant="ghost"
            className="nav-toggle primer-nav-toggle"
            ref={navToggle}
            aria-label={mobile ? 'Close navigation' : 'Open navigation'}
            aria-expanded={mobile}
            aria-controls="workspace-nav"
            onClick={() => setMobile(!mobile)}
          >
            <Icon name="menu" />
          </Button>
          <span className="crumb-home">Workspace</span>
          <Icon name="arrow" size={12} />
          <span className="crumb-title">{selection?.title || 'Page not found'}</span>
          <div className="page-actions">
            <Button
              variant="ghost"
              aria-label="Search workspace records"
              title="Search all tables"
              onClick={() => setSearching(true)}
            >
              <Icon name="search" size={17} />
            </Button>
            {selection && (
              <>
                <Button
                  variant="ghost"
                  className="pin-page"
                  aria-pressed={pinned}
                  aria-label={pinned ? 'Unpin page' : 'Pin page'}
                  title={pinned ? 'Unpin page' : 'Pin page'}
                  onClick={togglePin}
                >
                  <Icon name="pin" size={16} />
                </Button>
                <Button
                  variant="ghost"
                  className="refresh"
                  aria-label="Refresh"
                  title="Refresh page"
                  onClick={() => setRevision((v) => v + 1)}
                >
                  <Icon name="refresh" size={16} />
                  <span>Refresh</span>
                </Button>
              </>
            )}
            {capture && capture.blocks.length > 0 && page !== capture && (
              <a
                className={
                  'primer-button quick-add' +
                  (editing || page?.blocks.some((b) => b.type === 'form')
                    ? ' primer-button-secondary'
                    : '')
                }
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
        <main id="content" className="content" tabIndex={-1}>
          <div className="page-head">
            <div>
              <h1 className="primer-display">{selection?.title || 'Page not found'}</h1>
              {page?.overview && (
                <p className="today">
                  <Icon name="calendar" size={16} />
                  {new Intl.DateTimeFormat('en-US', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                    timeZone: manifest.timezone,
                  }).format(new Date())}
                </p>
              )}
              {selection?.description && <p>{selection.description}</p>}
            </div>
            {canEdit && (
              <Button
                variant={editing ? 'default' : 'secondary'}
                className={editing ? 'primary' : 'customize'}
                onClick={() => setEditing(!editing)}
              >
                <Icon name={editing ? 'check' : 'sliders'} size={16} />
                {editing ? 'Done' : 'Edit layout'}
              </Button>
            )}
          </div>
          {error && (
            <p role="alert" className="error-text">
              {error}
            </p>
          )}
          {page?.overview && quickLinks.length > 0 && (
            <div className="home-links" role="group" aria-label="Pinned and recent destinations">
              {quickLinks.map(item => <a key={item.path} href={item.path} onClick={go}
                className="primer-button primer-button-secondary">
                <small>{item.kind}</small> {item.title}
              </a>)}
            </div>
          )}
          {page ? (
            <Blocks
              key={page.id}
              {...{ page, manifest, scope, revision, go, editing, drafts, versions, refresh }}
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
      {commands && <Commands links={links} close={() => setCommands(false)}
        navigate={href => {
          navigate(href);
          requestAnimationFrame(() => document.getElementById('content')?.focus({ preventScroll: true }));
        }}
        search={term => { setMobile(false); setSearching(term || true); }}
        actions={[
          ...(capture?.layout === 'capture' ? capture.blocks.map(block => ({
            title: 'New entry · ' + block.title, kind: 'Capture', icon: 'plusBox',
            path: '/pages/capture?section=' + encodeURIComponent(block.id),
          })) : []),
          ...(selection ? [{ title: pinned ? 'Unpin page' : 'Pin page', kind: 'Favorites', icon: 'pin', run: togglePin }] : []),
          ...(page && page !== home ? [{ title: 'Set ' + page.title + ' as start page', kind: 'Preference', icon: 'home', run: () => setStart(page.id) }] : []),
          ...(start ? [{ title: 'Restore default start page', kind: 'Preference', icon: 'home', run: () => setStart('') }] : []),
          ...['light', 'dark', 'system'].filter(value => value !== theme).map(value => ({
            title: 'Use ' + value + ' appearance', kind: 'Preference', icon: 'appearance', run: () => setTheme(value),
          })),
          ...(recent.length > 1 ? [{ title: 'Clear recent pages', kind: 'History', icon: 'close', run: () => setRecent([]) }] : []),
        ]} />}
      {searching && <WorkspaceSearch initialQuery={typeof searching === 'string' ? searching : ''} manifest={manifest} close={() => setSearching(false)} />}
    </div>
  );
}
