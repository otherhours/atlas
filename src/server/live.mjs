import { matchesType, normalizePage, orderedFields, todayBounds, validateMutation, upcomingView } from './query.mjs';

function failure(status, message) {
  return Object.assign(new Error(message), { status });
}

function isPublicKey(key) {
  if (typeof key !== 'string') return false;
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
  if (key.length > 16384) return false;
  // Some local Supabase stacks issue a legacy anon JWT as their public key.
  const parts = key.split('.');
  if (parts.length !== 3 || !parts.every(part => /^[a-zA-Z0-9_-]+$/.test(part))) return false;
  try {
    return JSON.parse(atob(parts[1].replaceAll('-', '+').replaceAll('_', '/'))).role === 'anon';
  } catch {
    return false;
  }
}

export function publicLiveSettings(env) {
  let url;
  try { url = new URL(env.SUPABASE_URL); } catch { throw new Error('Set SUPABASE_URL to your project origin.'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) ||
      url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('SUPABASE_URL must be an HTTPS project origin (HTTP is supported on loopback).');
  }
  if (!isPublicKey(env.SUPABASE_PUBLISHABLE_KEY)) {
    throw new Error('Set SUPABASE_PUBLISHABLE_KEY to a publishable key or a legacy anon key.');
  }
  return { url: url.origin, publishableKey: env.SUPABASE_PUBLISHABLE_KEY };
}

export function liveSettings(env) {
  const settings = publicLiveSettings(env);
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(env.ATLAS_OWNER_ID ?? '')) {
    throw new Error('ATLAS_OWNER_ID must be the UUID of an existing Supabase Auth user.');
  }
  return settings;
}

// Only inspect a token after Auth has validated this exact bearer via /user.
// Enrollment alone is insufficient. The current session must have completed MFA.
function requireAssurance(token, owner) {
  let claims;
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || !parts.every(Boolean)) throw new Error();
    const bytes = Uint8Array.from(atob(parts[1].replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
    claims = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw failure(401, 'Sign in again.');
  }
  if (claims?.sub !== owner || claims.role !== 'authenticated' || claims.is_anonymous === true) {
    throw failure(401, 'Sign in again.');
  }
  if (claims.aal !== 'aal2') {
    throw Object.assign(failure(403, 'Verify your authenticator code.'), {code: 'MFA_REQUIRED'});
  }
}

function upstreamError(status, writing) {
  if (status === 401) return failure(401, 'Your session has expired. Sign in again.');
  if (status === 403) return failure(403, 'Supabase denied this operation. Check grants and row policies.');
  if (status === 409) return failure(409, 'This record conflicts with an existing record.');
  if (status === 404) return failure(404, 'The configured Supabase resource was not found.');
  if (status === 429) return failure(429, 'Supabase is busy. Try again shortly.');
  if (status >= 400 && status < 500) return failure(422, 'Supabase rejected the configured operation. Check fields and constraints.');
  return failure(502, writing ? 'Save could not be confirmed. Check the history before trying again.' : 'Supabase is unavailable. Try again shortly.');
}

function column(name) {
  return '"' + name.replaceAll('\\', '\\\\').replaceAll('"', '\\"') + '"';
}

// PostgREST reserves unquoted query parameter names such as limit and order.
function filterKey(name) {
  const reserved = ['select', 'limit', 'offset', 'order', 'columns', 'on_conflict', 'and', 'or'];
  return /[ -]/.test(name) || reserved.includes(name) ? column(name) : name;
}

function project(row, fields) {
  if (!row || typeof row !== 'object' || Array.isArray(row) || fields.some(field => !Object.hasOwn(row, field))) {
    throw failure(502, 'Supabase returned an unexpected row. Check the field mapping.');
  }
  return Object.fromEntries(fields.map(field => [field, row[field]]));
}

export function createLiveAdapter(config, env, fetchImpl = fetch) {
  const { url, publishableKey } = liveSettings(env);
  const owner = env.ATLAS_OWNER_ID.toLowerCase();
  const sources = new Map(config.sources.map(source => [source.id, source]));

  async function request(endpoint, token, init = {}, allowEmptyRange = false) {
    if (typeof token !== 'string' || !token.length || token.length > 16384 || !/^[A-Za-z0-9._~-]+$/.test(token)) {
      throw failure(401, 'Sign in to continue.');
    }
    const writing = ['POST', 'PATCH', 'DELETE'].includes(init.method);
    let response;
    try {
      response = await fetchImpl(endpoint, {
        ...init, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(15000),
        headers: { apikey: publishableKey, Authorization: 'Bearer ' + token, Accept: 'application/json', ...init.headers }
      });
    } catch {
      throw upstreamError(502, writing);
    }
    if (allowEmptyRange && response.status === 416 && /^\*\/\d+$/.test(response.headers.get('content-range') ?? '')) {
      return { data: [], headers: response.headers };
    }
    if (!response.ok) {
      if (['PATCH', 'DELETE'].includes(init.method) && [400, 406].includes(response.status)) {
        const details = await response.json().catch(() => null);
        if (details?.code === 'PGRST122') throw failure(422, 'This Supabase Data API does not support the required single-row safeguard.');
        if (details?.code === 'PGRST124') throw failure(409, 'Multiple rows matched. Check the configured unique identity.');
        if (response.status === 406) throw failure(409, 'The record changed, is missing, or cannot be modified. Reload before trying again.');
      }
      throw upstreamError(response.status, writing);
    }
    try { return { data: await response.json(), headers: response.headers }; }
    catch { throw upstreamError(502, writing); }
  }

  async function mutate(action, source, identity, version, changes, token) {
    const update = action === 'update';
    const checked = validateMutation(source, action, identity, version, changes);
    const fields = update ? Object.keys(source.fields) : source.identity;
    const endpoint = new URL('/rest/v1/' + encodeURIComponent(source.relation), url);
    endpoint.searchParams.set('select', fields.map(column).join(','));
    // Each equality is an individual URL parameter (no raw logic expression).
    for (const field of source.identity) endpoint.searchParams.append(filterKey(field), 'eq.' + String(checked.identity[field]));
    endpoint.searchParams.append(filterKey(source.versionField), 'eq.' + checked.version);
    // PostgREST checks both its affected-row limit and singular response inside the mutation transaction.
    const init = {
      method: update ? 'PATCH' : 'DELETE',
      headers: {
        Accept: 'application/vnd.pgrst.object+json',
        'Content-Profile': source.schema,
        Prefer: 'handling=strict,max-affected=1,return=representation'
      }
    };
    if (update) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(checked.changes);
    }
    const { data } = await request(endpoint, token, init);
    const row = project(data, fields);
    if (update && (!matchesType('uuid', row[source.versionField]) || row[source.versionField].toLowerCase() === version.toLowerCase())) {
      throw failure(502, 'Save may have completed without a new revision. Reload and check the database revision trigger.');
    }
    return update ? { row } : { deleted: true };
  }

  return {
    update: (source, identity, version, changes, token) => mutate('update', source, identity, version, changes, token),
    remove: (source, identity, version, token) => mutate('delete', source, identity, version, undefined, token),

    async authorize(req) {
      const header = req.headers.get?.('authorization') ?? req.headers.authorization;
      const match = typeof header === 'string' && /^Bearer ([A-Za-z0-9._~-]+)$/i.exec(header);
      if (!match) throw failure(401, 'Sign in to continue.');
      const { data } = await request(new URL('/auth/v1/user', url), match[1]).catch(error => {
        if (error.status === 403) throw failure(401, 'Your session has expired. Sign in again.');
        throw error;
      });
      if (typeof data?.id !== 'string' || data.id.toLowerCase() !== owner || data.is_anonymous === true) {
        throw Object.assign(failure(403, 'This account does not own this workspace.'), { code: 'OWNER_REQUIRED' });
      }
      requireAssurance(match[1], owner);
      return match[1];
    },

    async rows(view, page, token) {
      const source = sources.get(view.source);
      if (page?.upcoming) view = upcomingView(view, source);
      const { offset, limit } = normalizePage(view, page);
      const available = view.limit === undefined ? Infinity : Math.max(0, view.limit - offset);
      if (available === 0) return { rows: [], hasMore: false };
      const size = Math.min(limit, available);
      const endpoint = new URL('/rest/v1/' + encodeURIComponent(source.relation), url);
      const params = endpoint.searchParams;
      params.set('select', view.select.map(column).join(','));
      params.set('order', orderedFields(view, source).map(({ field, direction }) => column(field) + '.' + direction + '.nullslast').join(','));
      for (const filter of view.filters ?? []) {
        if (filter.op === 'range') {
          params.append(filterKey(filter.field), 'gte.' + filter.from);
          params.append(filterKey(filter.field), 'lt.' + filter.until);
        } else if (filter.op === 'fromToday') {
          const { date, start } = todayBounds(config.timezone);
          params.append(filterKey(filter.field), 'gte.' + (source.fields[filter.field] === 'date' ? date : start));
        } else if (filter.op === 'today') {
          const { date, start, end } = todayBounds(config.timezone);
          if (source.fields[filter.field] === 'date') params.append(filterKey(filter.field), 'eq.' + date);
          else {
            params.append(filterKey(filter.field), 'gte.' + start);
            params.append(filterKey(filter.field), 'lt.' + end);
          }
        } else {
          params.append(filterKey(filter.field), 'eq.' + String(filter.value));
        }
      }
      params.set('offset', String(offset));
      params.set('limit', String(size));
      const { data, headers } = await request(endpoint, token, {
        headers: { 'Accept-Profile': source.schema, Prefer: 'count=exact' }
      }, true);
      if (!Array.isArray(data)) throw failure(502, 'Supabase returned an unexpected result.');
      const total = /\/(\d+)$/.exec(headers.get('content-range') ?? '');
      if (!total || data.length > size) throw failure(502, 'Supabase returned invalid pagination metadata.');
      return { rows: data.map(row => project(row, view.select)), hasMore: data.length > 0 && offset + data.length < Math.min(Number(total[1]), view.limit ?? Infinity) };
    },

    async create(source, record, token) {
      if (!source.permissions.includes('create')) throw failure(403, 'This source is read-only.');
      const fields = Object.keys(source.fields);
      const endpoint = new URL('/rest/v1/' + encodeURIComponent(source.relation), url);
      endpoint.searchParams.set('select', fields.map(column).join(','));
      const { data } = await request(endpoint, token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Profile': source.schema, Prefer: 'return=representation' },
        body: JSON.stringify(record)
      });
      if (!Array.isArray(data) || data.length !== 1) throw upstreamError(502, true);
      return { row: project(data[0], fields) };
    }
  };
}
