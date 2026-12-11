// Tokens are scoped to this tab and to the configured Supabase project.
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
  const data = await response.json();
  if (typeof data?.access_token !== 'string' || typeof data.refresh_token !== 'string' || !Number.isFinite(data.expires_in)) {
    throw problem(502, 'The sign-in service returned an incomplete session.');
  }
  return { token: data.access_token, refresh: data.refresh_token, expires: Date.now() + data.expires_in * 1000 };
}

async function current(config) {
  const previous = saved(config);
  if (!previous?.refresh || !previous?.token) return null;
  if (previous.expires > Date.now() + 30000) return previous;
  if (refreshing) return refreshing;
  const version = generation;
  const pending = exchange(config, 'refresh_token', { refresh_token: previous.refresh })
    .then(next => {
      if (version !== generation) throw problem(401, 'Your session has ended.');
      sessionStorage.setItem(storageKey(config), JSON.stringify(next));
      return next;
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

export async function signIn(email, password) {
  const config = await settings();
  if (config.mode !== 'supabase') return;
  const version = ++generation;
  const next = await exchange(config, 'password', { email, password });
  // The Auth project can contain other users. Verify installation ownership before keeping tokens.
  const owner = await fetch('/api/manifest', {
    headers: { Authorization: 'Bearer ' + next.token }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000)
  });
  if (!owner.ok) {
    if (owner.status === 403) throw problem(403, 'This account does not own this workspace.');
    throw problem(owner.status, 'Could not verify workspace access. Try again.');
  }
  if (version !== generation) throw problem(401, 'Your session has ended.');
  sessionStorage.setItem(storageKey(config), JSON.stringify(next));
}

export async function signOut() {
  const config = await settings();
  if (config.mode !== 'supabase') return;
  const previous = saved(config);
  endSession(config);
  if (previous?.token) {
    try {
      const response = await fetch(config.url + '/auth/v1/logout?scope=local', {
        method: 'POST', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8000),
        headers: { apikey: config.publishableKey, Authorization: 'Bearer ' + previous.token }
      });
      if (!response.ok && response.status !== 401) throw new Error();
    } catch { throw new Error('Signed out of this tab. The authentication service could not confirm session revocation.'); }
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
    const ownerDenied = response.status === 403 && (body?.code === 'OWNER_REQUIRED' || destination.pathname === '/api/manifest');
    if ((response.status === 401 || ownerDenied) && config.mode === 'supabase') endSession(config);
    const message = typeof body?.error === 'string' ? body.error : body?.error?.message;
    throw problem(response.status, message || 'The workspace could not complete this request.');
  }
  return body;
}
