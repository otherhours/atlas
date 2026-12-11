import React, { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, sessionStatus, signIn, signOut } from './session.js';
import { FormBlock, LineBlock, TableBlock } from './blocks.jsx';
import { Icon } from './Icons.jsx';
import ModulePage from '../modules/ModulePage.jsx';
import './workbench.css';

function Brand() {
  return (
    <span className="brand">
      <svg width="31" height="31" viewBox="0 0 40 40" aria-hidden="true">
        <rect width="40" height="40" rx="8" fill="currentColor" />
        <path
          d="M7 29 16.5 9h5.8L32 29h-5l-2.6-6H14.6L12 29zm9.2-10h6.5L19.5 12z"
          fill="#e1ec9d"
        />
      </svg>
      Atlas
    </span>
  );
}
function Login({ onLogin }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError('');
    setBusy(true);
    try {
      await signIn(data.get('email'), data.get('password'));
      onLogin();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="center-shell">
      <div className="login-panel">
        <Brand />
        <h1>Sign in to Atlas</h1>
        <form className="entry-form" onSubmit={submit}>
          <label>
            Email
            <input name="email" type="email" autoComplete="username" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          <button className="primary" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          {error && (
            <p role="alert" className="error-text">
              {error}
            </p>
          )}
        </form>
      </div>
    </main>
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
function Blocks({ page, manifest, generation }) {
  const [sourceRevisions, setSourceRevisions] = useState({});
  const refreshSource = (source) =>
    setSourceRevisions((current) => ({
      ...current,
      [source]: (current[source] || 0) + 1,
    }));
  return (
    <div className="blocks">
      {page.blocks.map((block) => {
        const view = manifest.views.find((v) => v.id === block.view);
        const source = manifest.sources.find(
          (s) => s.id === (block.source || view?.source),
        );
        const options = {
          block,
          view,
          source,
          revision: generation + ':' + (sourceRevisions[source?.id] || 0),
          timeZone: manifest.timeZone || manifest.timezone,
        };
        let element;
        if (block.type === 'table' && view && source)
          element = <TableBlock {...options} onSave={refreshSource} />;
        else if (block.type === 'line' && view && source)
          element = <LineBlock {...options} />;
        else if (block.type === 'form' && source)
          element = <FormBlock {...options} onSave={refreshSource} />;
        else
          element = (
            <section className="panel">
              <h2>{block.title}</h2>
              <p className="notice" role="alert">
                Check this block’s source and view configuration.
              </p>
            </section>
          );
        return (
          <div className={'block-slot slot-' + block.type} key={block.id}>
            <BlockBoundary key={generation} title={block.title}>
              {element}
            </BlockBoundary>
          </div>
        );
      })}
      {!page.blocks.length && (
        <p className="panel notice">This page has no configured blocks.</p>
      )}
    </div>
  );
}
function pageIcon(page) {
  if (page.blocks?.some((b) => b.type === 'line')) return 'chart';
  if (page.blocks?.some((b) => b.type === 'form')) return 'edit';
  return 'grid';
}
function Workspace({ manifest, mode, onLogout }) {
  const [path, setPath] = useState(location.pathname);
  const [mobile, setMobile] = useState(false);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const pages = manifest.pages || [];
  const modules = manifest.modules || [];
  const home = pages.find((p) => p.id === manifest.home) || pages[0];
  const [group, id] = path.replace(/^\/+|\/+$/g, '').split('/');
  const page =
    path === '/'
      ? home
      : group === 'pages' && path === '/pages/' + id
        ? pages.find((p) => p.id === id)
        : undefined;
  const plugin =
    group === 'modules' && path === '/modules/' + id
      ? modules.find((m) => m.id === id)
      : undefined;
  const selection = page || plugin;
  useEffect(() => {
    function back() {
      setPath(location.pathname);
      setMobile(false);
    }
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  useEffect(() => {
    if (path === '/' && home) {
      const url = '/pages/' + home.id;
      history.replaceState(null, '', url);
      setPath(url);
    }
    document.title =
      (selection?.title ? selection.title + ' · ' : '') + 'Atlas';
  }, [path, home, selection]);
  useEffect(() => {
    if (!mobile) return;
    const close = (event) => {
      if (event.key === 'Escape') {
        setMobile(false);
        document.querySelector('.nav-toggle')?.focus();
      }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [mobile]);
  const go = (event) => {
    if (
      event.metaKey ||
      event.altKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.button !== 0
    )
      return;
    event.preventDefault();
    const next = new URL(event.currentTarget.href).pathname;
    if (next !== path) history.pushState(null, '', next);
    setPath(next);
    setMobile(false);
    setError('');
    window.scrollTo(0, 0);
  };
  function navLink(item, section) {
    const active = item === selection;
    return (
      <a
        key={item.id}
        className="nav-link"
        aria-current={active ? 'page' : undefined}
        href={'/' + section + '/' + item.id}
        onClick={go}
      >
        <Icon name={section === 'modules' ? 'database' : pageIcon(item)} />
        <span>{item.title}</span>
      </a>
    );
  }
  return (
    <div className={'shell' + (mobile ? ' nav-open' : '')}>
      <a href="#content" className="skip">
        Skip to content
      </a>
      <aside id="workspace-nav">
        <a href="/" className="brand-link" onClick={go} aria-label="Atlas home">
          <Brand />
        </a>
        <nav aria-label="Pages">
          <h2 className="nav-heading">Pages</h2>
          {pages.map((item) => navLink(item, 'pages'))}
        </nav>
        {modules.length > 0 && (
          <nav aria-label="Modules">
            <h2 className="nav-heading">Modules</h2>
            {modules.map((item) => navLink(item, 'modules'))}
          </nav>
        )}
        <div className="connection">
          <span className="connection-icon">
            <Icon name="database" size={16} />
          </span>
          <span>
            {mode === 'demo' ? 'Demo workspace' : 'Supabase workspace'}
            {mode === 'demo' && <small>{manifest.demoNotice || 'Resets on server restart'}</small>}
          </span>
          {mode === 'supabase' && (
            <button
              title="Sign out"
              aria-label="Sign out"
              onClick={async () => {
                try {
                  await signOut();
                  onLogout();
                } catch (e) {
                  setError(e.message);
                }
              }}
            >
              <Icon name="logout" size={16} />
            </button>
          )}
        </div>
      </aside>
      {mobile && (
        <button
          type="button"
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
            aria-controls="workspace-nav"
            aria-expanded={mobile}
            onClick={() => setMobile(!mobile)}
          >
            <Icon name="menu" />
          </button>
          <span className="crumb-home">Workspace</span>
          <Icon name="arrow" size={12} />
          <span>{selection?.title || 'Page'}</span>
          {selection && (
            <button
              className="refresh"
              onClick={() => setRevision((v) => v + 1)}
              title="Refresh page"
            >
              <Icon name="refresh" size={15} />
              <span>Refresh</span>
            </button>
          )}
        </header>
        <main id="content" className="content">
          <div className="page-head">
            <h1>{selection?.title || 'Page not found'}</h1>
            {selection?.description && <p>{selection.description}</p>}
          </div>
          {error && (
            <p role="alert" className="error-text">
              {error}
            </p>
          )}
          {page ? (
            <Blocks
              key={page.id}
              page={page}
              manifest={manifest}
              generation={revision}
            />
          ) : plugin ? (
            <BlockBoundary
              key={plugin.id + ':' + revision}
              title={plugin.title}
            >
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
    </div>
  );
}

function Atlas() {
  const [state, setState] = useState({ loading: true });
  const [run, setRun] = useState(0);
  const refresh = useCallback(() => {
    setState({ loading: true });
    setRun((v) => v + 1);
  }, []);
  useEffect(() => {
    let active = true;
    const ended = () => {
      active = false;
      setState({ login: true });
    };
    async function start() {
      const status = await sessionStatus();
      if (!active) return;
      if (status.mode === 'supabase' && !status.authenticated) {
        setState({ login: true });
        return;
      }
      const manifest = await api('/api/manifest');
      if (active) setState({ manifest, mode: status.mode });
    }
    window.addEventListener('atlas:session-ended', ended);
    start().catch((error) => {
      if (active) setState({ error: error.message });
    });
    return () => {
      active = false;
      window.removeEventListener('atlas:session-ended', ended);
    };
  }, [run]);
  if (state.login) return <Login onLogin={refresh} />;
  if (state.manifest)
    return (
      <Workspace
        manifest={state.manifest}
        mode={state.mode}
        onLogout={refresh}
      />
    );
  return (
    <main className="center-shell">
      <div className="login-panel">
        <Brand />
        {state.error ? (
          <>
            <h1>Workspace unavailable</h1>
            <p role="alert">{state.error}</p>
            <button onClick={refresh}>Try again</button>
          </>
        ) : (
          <p role="status">Opening workspace…</p>
        )}
      </div>
    </main>
  );
}
createRoot(document.getElementById('root')).render(<Atlas />);
