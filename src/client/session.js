// Tokens are scoped to this tab and to the configured Supabase project.
import { prepareFactor, verifyFactor } from './factors.js';

const idleMs = 30 * 60_000;
const lifetimeMs = 12 * 60 * 60_000;
let settingsRequest;
let refreshing;
let generation = 0;

function problem(status, message) {
  return Object.assign(new Error(message), { status });
}

async function settings() {
  if (!settingsRequest) {
    settingsRequest = fetch('/api/session-config', { cache: 'no-store', redirect: 'error' })
      .then(async response => {
        if (!response.ok) throw new Error('Unable to load workspace settings.');
        const value = await response.json();
        if (value.mode !== 'demo' && value.mode !== 'supabase') throw new Error('Unknown workspace mode.');
        return value;
      }).catch(error => {
        settingsRequest = undefined;
        throw error;
      });
  }
  return settingsRequest;
}

function storageKey(config) {
  return 'atlas.session.v1:' + config.url;
}

function saved(config) {
  try { return JSON.parse(sessionStorage.getItem(storageKey(config)) ?? 'null'); }
  catch { return null; }
}

function endSession(config) {
  ++generation;
  refreshing = undefined;
  sessionStorage.removeItem(storageKey(config));
  window.dispatchEvent(new Event('atlas:session-ended'));
}

async function exchange(config, grant, payload) {
  let response;
  try {
    response = await fetch(config.url + '/auth/v1/token?grant_type=' + grant, {
      method: 'POST', cache: 'no-store', redirect: 'error', credentials: 'omit',
      signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json', apikey: config.publishableKey },
      body: JSON.stringify(payload)
    });
  } catch { throw problem(503, 'Could not reach the sign-in service. Try again.'); }
  if (!response.ok) {
    if ([400, 401, 403, 422].includes(response.status)) {
      throw problem(401, grant === 'password' ? 'Sign-in failed. Check your email and password.' : 'Your session expired. Sign in again.');
    }
    throw problem(response.status, 'The sign-in service is unavailable. Try again later.');
  }
  return sessionFrom(await response.json());
}

function sessionFrom(data) {
  if (typeof data?.access_token !== 'string' || typeof data.refresh_token !== 'string' || !data.access_token || !data.refresh_token || !Number.isFinite(data.expires_in) || data.expires_in <= 0) {
    throw problem(502, 'The sign-in service returned an incomplete session.');
  }
  return { token: data.access_token, refresh: data.refresh_token, expires: Date.now() + data.expires_in * 1000 };
}

function stale(session) {
  return !Number.isFinite(session.started) || !Number.isFinite(session.active) ||
    Date.now() - session.active >= idleMs || Date.now() - session.started >= lifetimeMs;
}

// A suspended tab cannot rely on timers alone. Re-check before requests and on resume.
export function watchSession() {
  let stopped = false;
  let cleanup;
  void settings().then(config => {
    if (stopped || config.mode !== 'supabase') return;
    let rechecking = false;
    function check(event) {
      const session = saved(config);
      if (!session) return;
      if (stale(session)) {
        void signOut().catch(error => window.dispatchEvent(new CustomEvent('atlas:logout-warning', {detail: error.message})));
      } else if (event?.type === 'pageshow' || (event?.type === 'visibilitychange' && !document.hidden)) {
        // A tab restored from the back/forward cache may outlive its Auth session.
        // The regular API handler clears denied sessions. A network error is inconclusive.
        if (!rechecking) {
          rechecking = true;
          void api('/api/manifest').catch(() => {}).finally(() => { rechecking = false; });
        }
      } else if (event?.isTrusted && ['pointerdown','keydown','wheel'].includes(event.type) &&
                 Date.now() - session.active >= 10000) {
        sessionStorage.setItem(storageKey(config), JSON.stringify({...session, active: Date.now()}));
      }
    }
    const events = ['pointerdown','keydown','wheel','focus','pageshow','visibilitychange'];
    for (const event of events) window.addEventListener(event, check, true);
    const interval = window.setInterval(check, 15000);
    cleanup = () => {
      window.clearInterval(interval);
      for (const event of events) window.removeEventListener(event, check, true);
    };
    check();
  }).catch(() => {});
  return () => { stopped = true; cleanup?.(); };
}

async function current(config) {
  const previous = saved(config);
  if (!previous?.refresh || !previous?.token) return null;
  if (stale(previous)) {
    await signOut().catch(error => window.dispatchEvent(new CustomEvent('atlas:logout-warning', {detail: error.message})));
    return null;
  }
  if (previous.expires > Date.now() + 30000) return previous;
  if (refreshing) return refreshing;
  const version = generation;
  const pending = exchange(config, 'refresh_token', { refresh_token: previous.refresh })
    .then(next => {
      if (version !== generation) {
        void revoke(config, next.token);
        throw problem(401, 'Your session has ended.');
      }
      const stored = saved(config);
      if (!stored || stale(stored)) {
        endSession(config);
        void revoke(config, next.token);
        throw problem(401, 'Your session has ended.');
      }
      const updated = { ...next, started: stored.started, active: stored.active };
      sessionStorage.setItem(storageKey(config), JSON.stringify(updated));
      return updated;
    }).catch(error => {
      if (version === generation && error.status === 401) endSession(config);
      throw error;
    }).finally(() => {
      if (refreshing === pending) refreshing = undefined;
    });
  refreshing = pending;
  return pending;
}

export async function sessionStatus() {
  const config = await settings();
  if (config.mode === 'demo') return { mode: 'demo', authenticated: true };
  try { return { mode: 'supabase', authenticated: Boolean(await current(config)) }; }
  catch (error) {
    if (error.status === 401) return { mode: 'supabase', authenticated: false };
    throw error;
  }
}

async function revoke(config, token, scope = 'local') {
  try {
    const response = await fetch(config.url + '/auth/v1/logout?scope=' + scope, {
      method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: { apikey: config.publishableKey, Authorization: 'Bearer ' + token }
    });
    return response.ok;
  } catch { return false; }
}

async function checkOwner(session) {
  const response = await fetch('/api/manifest', {
    headers: { Authorization: 'Bearer ' + session.token }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000)
  }).catch(() => null);
  if (response?.ok) return true;
  if (response?.status === 403) {
    const body = await response.json().catch(() => null);
    if (body?.code === 'MFA_REQUIRED') return false;
    throw problem(403, 'This account does not own this workspace.');
  }
  throw problem(response?.status || 503, 'Could not verify workspace access. Try again.');
}

function remember(config, session, version) {
  if (version !== generation) throw problem(401, 'Your session has ended.');
  const now = Date.now();
  sessionStorage.setItem(storageKey(config), JSON.stringify({ ...session, started: now, active: now }));
}

export async function signIn(email, password) {
  const config = await settings();
  if (config.mode !== 'supabase') return;
  const version = ++generation;
  const first = await exchange(config, 'password', { email, password });
  try {
    if (await checkOwner(first)) {
      remember(config, first, version);
      return;
    }
    // Only a verified owner with an insufficient assurance level reaches this step.
    const factor = await prepareFactor(config, first.token);
    const expires = Math.min(first.expires, Date.now() + 5 * 60_000);
    let pending = first;
    const cancel = async () => {
      const previous = pending;
      pending = null;
      if (previous) await revoke(config, previous.token);
    };
    return {
      ...factor, cancel, expires,
      async verify(id, code, closeOthers) {
        if (!pending || version !== generation || Date.now() >= expires ||
            !factor.choices.some(choice => choice.id === id)) {
          throw problem(401, 'Verification expired. Sign in again.');
        }
        const next = sessionFrom(await verifyFactor(config, pending.token, id, code));
        if (!pending || version !== generation || Date.now() >= expires) {
          await revoke(config, next.token);
          throw problem(401, 'Verification expired. Sign in again.');
        }
        pending = next;
        try {
          if (!await checkOwner(next)) throw problem(403, 'A verified authenticator is required.');
          if (closeOthers && !await revoke(config, next.token, 'others')) {
            throw problem(503, 'Could not confirm sign-out on other devices. Sign in again.');
          }
          if (!pending || Date.now() >= expires) throw problem(401, 'Verification expired. Sign in again.');
          remember(config, next, version);
          pending = null;
        } catch (error) {
          await cancel();
          throw error;
        }
      },
    };
  } catch (error) {
    // A valid sign-in to another app must not leave a new orphaned Auth session.
    await revoke(config, first.token);
    throw error;
  }
}

export async function signOut() {
  const config = await settings();
  if (config.mode !== 'supabase') return;
  const previous = saved(config);
  endSession(config);
  if (previous?.token && !await revoke(config, previous.token)) {
    throw new Error('Signed out of this tab. The authentication service could not confirm session revocation.');
  }
}

export async function api(path, options = {}) {
  const destination = new URL(path, window.location.origin);
  if (destination.origin !== window.location.origin || !destination.pathname.startsWith('/api/')) {
    throw new Error('Workspace requests must target the local API.');
  }
  const config = await settings();
  const version = generation;
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (config.mode === 'supabase') {
    const session = await current(config);
    if (!session) throw problem(401, 'Sign in to continue.');
    headers.set('Authorization', 'Bearer ' + session.token);
  }
  const writing = (options.method ?? 'GET').toUpperCase() !== 'GET';
  let response;
  try {
    response = await fetch(destination, { ...options, headers, cache: 'no-store', redirect: 'error', signal: options.signal ?? AbortSignal.timeout(20000) });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw problem(503, writing ? 'Save could not be confirmed. Check the history before trying again.' : 'Could not reach the workspace.');
  }
  const body = await response.json().catch(() => null);
  if (version !== generation) throw problem(401, 'Your session has ended.');
  if (!response.ok) {
    const ownerDenied = response.status === 403 && (body?.code === 'OWNER_REQUIRED' || body?.code === 'MFA_REQUIRED' || destination.pathname === '/api/manifest');
    if ((response.status === 401 || ownerDenied) && config.mode === 'supabase') endSession(config);
    const message = typeof body?.error === 'string' ? body.error : body?.error?.message;
    throw problem(response.status, message || 'The workspace could not complete this request.');
  }
  return body;
}
