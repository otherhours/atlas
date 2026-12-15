import React, { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, sessionStatus, signIn, signOut, watchSession } from './session.js';
import './primer/foundation.css';
import './workspace.css';
import './dashboard.css';
import { Button } from './primer/button.tsx';
import { Input } from './primer/input.tsx';
import { clearPrivateViews, migrateDemoViews, usePreference } from './preferences.js';
import Workspace, { Brand } from './Workspace.jsx';

clearPrivateViews();

function Login({ onLogin, notice, dismiss }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [challenge, setChallenge] = useState(null);
  useEffect(() => {
    if (!challenge) return;
    const timer = window.setTimeout(() => {
      setChallenge(null);
      setError('Verification expired. Sign in again.');
    }, Math.max(0, challenge.expires - Date.now()));
    return () => {
      window.clearTimeout(timer);
      void challenge.cancel();
    };
  }, [challenge]);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setError('');
    setBusy(true);
    try {
      if (challenge) {
        onLogin(await challenge.verify(data.get('factor'), data.get('code'), data.has('others'), data.has('trustedTab')));
      } else {
        const next = await signIn(data.get('email'), data.get('password'));
        if (next.manifest) onLogin(next.manifest);
        else setChallenge(next);
      }
    } catch (error) {
      setError(error.message);
      if (error.status) setChallenge(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="center-shell">
      <div className="login-panel">
        <Brand />
        <h1>{challenge ? (challenge.secret ? 'Set up your authenticator' : 'Verify your sign-in') : 'Sign in to Atlas'}</h1>
        {!challenge && notice && (
          <div role="alert" className="error-text">
            {notice}
            <Button variant="ghost" type="button" onClick={dismiss}>Dismiss</Button>
          </div>
        )}
        <form key={challenge ? 'code' : 'password'} className="entry-form" onSubmit={submit}>
          {challenge ? (
            <>
              {challenge.secret && (
                <p className="auth-instructions">
                  Add a time-based account in your authenticator app using this setup key.
                  Keep it private and save a secure backup.
                  <code>{challenge.secret}</code>
                </p>
              )}
              {challenge.choices.length === 1 ? (
                <input type="hidden" name="factor" value={challenge.choices[0].id} />
              ) : (
                <label>
                  Authenticator
                  <select name="factor">
                    {challenge.choices.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
                  </select>
                </label>
              )}
              <label>
                Authenticator code
                <Input name="code" inputMode="numeric" autoComplete="one-time-code"
                  pattern="[0-9]{6}" maxLength={6} required autoFocus />
              </label>
              <div className="primer-field checkbox-field">
                <label htmlFor="trustedTab">Stay signed in to this tab for up to 24 hours (personal device only)</label>
                <input type="checkbox" id="trustedTab" name="trustedTab" disabled={busy}
                  aria-describedby="trustedTabHint" />
                <small id="trustedTabHint">
                  Duplicated tabs or tabs restored after a browser restart may keep you signed in.
                  Sign out when you’re done.
                </small>
              </div>
              <div className="primer-field checkbox-field">
                <label htmlFor="others">Sign out other sessions across this Supabase project, including other apps</label>
                <input type="checkbox" id="others" name="others" disabled={busy} />
              </div>
            </>
          ) : (
            <>
              <label>
                Email
                <Input name="email" type="email" autoComplete="username" required />
              </label>
              <label>
                Password
                <Input name="password" type="password" autoComplete="current-password" required />
              </label>
            </>
          )}
          <Button type="submit" className="primary" disabled={busy}>
            {challenge ? (busy ? 'Verifying…' : 'Verify code') : (busy ? 'Signing in…' : 'Sign in')}
          </Button>
          {challenge && (
            <Button variant="ghost" disabled={busy} onClick={() => { setChallenge(null); setError(''); }}>
              Cancel
            </Button>
          )}
          {error && <p role="alert" className="error-text">{error}</p>}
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
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const warn = event => setNotice(event.detail);
    window.addEventListener('atlas:logout-warning', warn);
    return () => window.removeEventListener('atlas:logout-warning', warn);
  }, []);
  useEffect(() => {
    if (state.mode === 'supabase' && state.manifest) return watchSession();
  }, [state]);
  const [run, setRun] = useState(0);
  const refresh = useCallback(() => {
    setNotice('');
    setState({ loading: true });
    setRun((v) => v + 1);
  }, []);
  useEffect(() => {
    let active = true;
    const ended = () => {
      active = false;
      clearPrivateViews();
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
      if (!active) return;
      if (status.mode === 'demo') migrateDemoViews(manifest);
      setState({ manifest, mode: status.mode });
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
  if (state.login) return (
    <Login
      onLogin={manifest => {
        setNotice('');
        setState({ manifest, mode: 'supabase' });
      }}
      notice={notice}
      dismiss={() => setNotice('')}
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
          try { await signOut(); }
          catch (error) { setNotice(error.message); }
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
