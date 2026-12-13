import React, { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, sessionStatus, signIn, signOut } from './session.js';
import './primer/foundation.css';
import './workspace.css';
import './dashboard.css';
import { Button } from './primer/button.tsx';
import { Input } from './primer/input.tsx';
import { usePreference } from './preferences.js';
import Workspace, { Brand } from './Workspace.jsx';

function Login({ onLogin, warning, dismiss }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError('');
    setBusy(true);
    try {
      const manifest = await signIn(data.get('email'), data.get('password'));
      onLogin(manifest);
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
        {warning && (
          <div role="alert" className="notice">
            <p>{warning}</p>
            <Button variant="ghost" type="button" onClick={dismiss}>Dismiss</Button>
          </div>
        )}
        <form className="entry-form" onSubmit={submit}>
          <label>
            Email
            <Input name="email" type="email" autoComplete="username" required />
          </label>
          <label>
            Password
            <Input name="password" type="password" autoComplete="current-password" required />
          </label>
          <Button type="submit" className="primary" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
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
function Atlas() {
  const [appearance, setAppearance] = usePreference('atlas.appearance', 'system');
  const theme = ['light', 'dark'].includes(appearance) ? appearance : 'system';
  React.useLayoutEffect(() => {
    document.documentElement.dataset.primerTheme = theme;
  }, [theme]);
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
  if (state.login)
    return (
      <Login
        onLogin={(manifest) => setState({ manifest, mode: 'supabase' })}
        warning={state.warning}
        dismiss={() => setState({ login: true })}
      />
    );
  if (state.manifest)
    return (
      <Workspace
        manifest={state.manifest}
        theme={theme}
        setTheme={setAppearance}
        mode={state.mode}
        onLogout={async () => {
          try {
            // Local sign-out synchronously switches to Login before the service replies.
            await signOut();
          } catch (error) {
            if (error.code !== 'UNCONFIRMED_LOGOUT') throw error;
            setState((prev) => prev.login ? { ...prev, warning: error.message } : prev);
          }
        }}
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
            <Button onClick={refresh}>Try again</Button>
          </>
        ) : (
          <p role="status">Opening workspace…</p>
        )}
      </div>
    </main>
  );
}
createRoot(document.getElementById('root')).render(<Atlas />);
