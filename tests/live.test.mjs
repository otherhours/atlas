import {fixtureToken} from './helpers/assurance.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLiveAdapter, liveSettings } from '../src/server/live.mjs';

const owner = '00000000-0000-4000-8000-000000000001';
const env = {
  SUPABASE_URL: 'https://example.invalid', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test', ATLAS_OWNER_ID: owner
};
const source = {
  id: 'notes', relation: 'Morning Notes', schema: 'workspace', fields: { id: 'uuid', note: 'text', due: 'date' },
  identity: ['id'], permissions: ['read', 'create'], writable: ['note', 'due']
};
const config = { sources: [source], timezone: 'America/New_York' };
const view = { id: 'recent', source: 'notes', select: ['id', 'note'], order: [{ field: 'note', direction: 'desc' }] };
const data = (value, status = 200, headers = {}) => new Response(JSON.stringify(value), { status, headers });

test('live startup accepts only a publishable or legacy anon key and a fixed project origin', () => {
  for (const role of ['authenticated', 'service_role', 'anon']) {
    const jwt = 'header.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.signature';
    const check = () => liveSettings({ ...env, SUPABASE_PUBLISHABLE_KEY: jwt });
    if (role === 'anon') assert.equal(check().publishableKey, jwt);
    else assert.throws(check, /publishable key/);
  }
  const embedded = new URL('https://example.invalid');
  embedded.username = 'fixture';
  embedded.password = 'fixture';
  for (const url of ['http://external.invalid', embedded.href, 'https://example.invalid/rest/v1', 'https://example.invalid?auth=x']) {
    assert.throws(() => liveSettings({ ...env, SUPABASE_URL: url }));
  }
  assert.doesNotThrow(() => liveSettings({ ...env, SUPABASE_URL: 'http://127.0.0.1:54321/' }));
  assert.throws(() => liveSettings({ ...env, SUPABASE_PUBLISHABLE_KEY: 'sb_secret_example' }));
  assert.throws(() => liveSettings({ ...env, ATLAS_OWNER_ID: '' }));
});

test('verify the caller with Auth before comparing the subject to the configured owner', async () => {
  const calls = [];
  const adapter = createLiveAdapter(config, env, async (url, options) => {
    assert.equal(url.href, 'https://example.invalid/auth/v1/user');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.headers.apikey, env.SUPABASE_PUBLISHABLE_KEY);
    calls.push(options.headers.Authorization);
    if (options.headers.Authorization === 'Bearer invalid') return data({}, 401);
    return data({ id: options.headers.Authorization === 'Bearer ' + fixtureToken(owner) ? owner : 'another-user' });
  });
  await assert.rejects(adapter.authorize({ headers: {} }), { status: 401 });
  assert.deepEqual(calls, []);
  await assert.rejects(adapter.authorize({ headers: { authorization: 'Bearer invalid' } }), { status: 401 });
  await assert.rejects(adapter.authorize({ headers: { authorization: 'Bearer other-token' } }), { status: 403 });
  assert.equal(await adapter.authorize({ headers: { authorization: 'Bearer ' + fixtureToken(owner) } }), fixtureToken(owner));
});

test('PostgREST receives a parameterized relation, selected fields, typed filters and stable order', async () => {
  const adapter = createLiveAdapter(config, env, async (url, options) => {
    assert.equal(url.pathname, '/rest/v1/Morning%20Notes');
    assert.equal(options.headers['Accept-Profile'], 'workspace');
    assert.equal(options.headers.Authorization, 'Bearer owner-token');
    assert.equal(url.searchParams.get('note'), 'eq.x & y');
    assert.match(url.searchParams.get('due'), /^eq\.\d{4}-\d{2}-\d{2}$/);
    assert.equal(url.searchParams.get('select'), '"id","note"');
    assert.equal(url.searchParams.get('order'), '"note".desc.nullslast,"id".asc.nullslast');
    assert.equal(url.searchParams.get('offset'), '1');
    assert.equal(url.searchParams.get('limit'), '1');
    return data([{ id: 'b', note: 'x & y', hidden: 'private' }], 206, { 'Content-Range': '1-1/3' });
  });
  const filtered = { ...view, filters: [{ field: 'note', op: 'eq', value: 'x & y' }, { field: 'due', op: 'today' }] };
  assert.deepEqual(await adapter.rows(filtered, { offset: 1, limit: 1 }, 'owner-token'), {
    rows: [{ id: 'b', note: 'x & y' }], hasMore: true
  });
});

test('view cap applies across pages and can skip an unnecessary request', async () => {
  const capped = { ...view, limit: 3 };
  let calls = 0;
  const adapter = createLiveAdapter(config, env, async (url) => {
    ++calls;
    assert.equal(url.searchParams.get('limit'), '1');
    return data([{ id: '3', note: 'last visible' }], 206, { 'Content-Range': '2-2/8' });
  });
  assert.equal((await adapter.rows(capped, { offset: 2, limit: 99 }, 'owner-token')).hasMore, false);
  assert.deepEqual(await adapter.rows(capped, { offset: 3, limit: 99 }, 'owner-token'), { rows: [], hasMore: false });
  assert.equal(calls, 1);
});

test('create sends caller authorization and only returns configured fields', async () => {
  const record = { note: 'Morning ready', due: '2026-12-11' };
  const adapter = createLiveAdapter(config, env, async (url, options) => {
    assert.equal(url.searchParams.get('select'), '"id","note","due"');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Bearer owner-token');
    assert.equal(options.headers['Content-Profile'], 'workspace');
    assert.deepEqual(JSON.parse(options.body), record);
    return data([{ id: '123', ...record, owner_id: owner }], 201);
  });
  assert.deepEqual(await adapter.create(source, record, 'owner-token'), { row: { id: '123', ...record } });
  await assert.rejects(adapter.create({ ...source, permissions: ['read'] }, record, 'owner-token'), { status: 403 });
});

test('upstream errors are sanitized and ambiguous writes are never retried', async () => {
  for (const status of [401, 403, 409, 502]) {
    let calls = 0;
    const adapter = createLiveAdapter(config, env, async () => { ++calls; return data({ message: 'private row value' }, status); });
    await assert.rejects(adapter.create(source, { note: 'x' }, 'owner-token'), error => error.status === status && !error.message.includes('private row'));
    assert.equal(calls, 1);
  }
});

test('offsets beyond the current result count represent an empty page', async () => {
  const adapter = createLiveAdapter(config, env, async () => data({}, 416, { 'Content-Range': '*/2' }));
  assert.deepEqual(await adapter.rows(view, { offset: 10, limit: 10 }, 'owner-token'), { rows: [], hasMore: false });
});

test('browser login verifies ownership, coordinates token refresh and clears private state on logout', async t => {
  const current = new Map();
  const browser = new EventTarget();
  browser.location = { origin: 'https://atlas.example' };
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    const dest = String(path);
    if (dest === '/api/session-config') return data({ mode: 'supabase', url: env.SUPABASE_URL, publishableKey: env.SUPABASE_PUBLISHABLE_KEY });
    if (dest.endsWith('grant_type=password')) return data({ access_token: 'first', refresh_token: 'renew', expires_in: 1 });
    if (dest === '/api/manifest') {
      assert.equal(init.headers.Authorization, 'Bearer first');
      return data({ mode: 'supabase', timezone: 'UTC', pages: [{ id: 'home', blocks: [] }], sources: [], views: [] });
    }
    if (dest.endsWith('grant_type=refresh_token')) {
      const calls = current.get('refresh-calls') ?? 0;
      current.set('refresh-calls', calls + 1);
      assert.deepEqual(JSON.parse(init.body), { refresh_token: 'renew' });
      return data({ access_token: 'renewed', refresh_token: 'next', expires_in: 3600 });
    }
    if (dest.startsWith('/api/views/')) {
      assert.equal(init.mode, 'same-origin');
      assert.equal(init.credentials, 'omit');
      assert.equal(init.redirect, 'error');
      assert.equal(init.headers.get('authorization'), 'Bearer renewed');
      return data({ rows: [], hasMore: false });
    }
    if (dest.includes('/logout')) {
      assert.equal(init.headers.Authorization, 'Bearer renewed');
      return new Response(null, { status: 204 });
    }
    assert.fail('Unexpected request');
  });
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    setItem: (key, value) => current.set(key, value), getItem: key => current.get(key), removeItem: key => current.delete(key)
  } });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: browser });
  t.after(() => {
    if (originalStorage) Object.defineProperty(globalThis, 'sessionStorage', originalStorage);
    else delete globalThis.sessionStorage;
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else delete globalThis.window;
  });
  const { signIn, sessionStatus, api, signOut } = await import('../src/client/session.js');
  assert.deepEqual(await sessionStatus(), { mode: 'supabase', authenticated: false });
  await signIn('owner@example.invalid', 'fictional-password');
  await Promise.all([api('/api/views/a/rows'), api('/api/views/b/rows')]);
  assert.equal(current.get('refresh-calls'), 1);
  await assert.rejects(api('https://elsewhere.invalid/api/manifest'));
  let ended = false;
  browser.addEventListener('atlas:session-ended', () => { ended = true; });
  await signOut();
  assert.equal(ended, true);
  assert.deepEqual(await sessionStatus(), { mode: 'supabase', authenticated: false });
});

test('disposable Supabase project enforces owner identity and column/row policies at the Data API', {
  skip: process.env.ATLAS_RUN_DISPOSABLE_RLS !== '1' && 'Set ATLAS_RUN_DISPOSABLE_RLS=1 with disposable credentials to exercise real RLS.'
}, async () => {
  // This optional check only reads the fictional decisions seeded by disposable-schema.sql.
  const settings = {
    SUPABASE_URL: process.env.ATLAS_TEST_SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY: process.env.ATLAS_TEST_PUBLISHABLE_KEY,
    ATLAS_OWNER_ID: process.env.ATLAS_TEST_OWNER_ID
  };
  const { url, publishableKey } = liveSettings(settings);
  const first = process.env.ATLAS_TEST_OWNER_ACCESS_TOKEN;
  const second = process.env.ATLAS_TEST_OTHER_ACCESS_TOKEN;
  assert.ok(first && second && first !== second, 'Provide two different disposable Auth access tokens.');
  const adapter = createLiveAdapter({ sources: [], timezone: 'UTC' }, settings);
  const requestWith = token => ({ headers: { authorization: 'Bearer ' + token } });
  // Avoid assertions whose diffs might expose tokens or raw query results in CI.
  assert.ok((await adapter.authorize(requestWith(first))) === first, 'Owner access token must be valid.');
  await assert.rejects(adapter.authorize(requestWith(second)), { status: 403 });
  const read = (fields, token) => {
    const endpoint = new URL('/rest/v1/atlas_sample_decisions', url);
    endpoint.searchParams.set('select', fields);
    endpoint.searchParams.set('limit', '1');
    return fetch(endpoint, {
      headers: { apikey: publishableKey, ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      redirect: 'error', signal: AbortSignal.timeout(15000)
    });
  };
  const [own, other, anonymous, privateColumn] = await Promise.all([
    read('id', first), read('id', second), read('id'), read('owner_id', first)
  ]);
  assert.ok(own.ok && (await own.json()).length === 1, 'Owner must see the seeded example.');
  assert.ok(other.ok && (await other.json()).length === 0, 'RLS must hide all owner records from another authenticated user.');
  assert.ok([401, 403].includes(anonymous.status), 'Anonymous reads should be denied.');
  assert.equal(privateColumn.status, 403, 'The private owner column should not be granted to the API role.');
});

const oldVersion = '00000000-0000-4000-8000-000000000010';
const newVersion = '00000000-0000-4000-8000-000000000011';
const editable = {
  ...source, versionField: 'revision', fields: { ...source.fields, revision: 'uuid', external_code: 'text' },
  identity: ['id', 'external_code'], permissions: ['read', 'create', 'update', 'delete']
};
const identity = { id: owner, external_code: 'A&B,+x=y' };

test('guarded update and delete send composite identity, revision, and a single-row transaction constraint', async () => {
  const calls = [];
  const adapter = createLiveAdapter({ ...config, sources: [editable] }, env, async (url, init) => {
    assert.equal(init.headers.Authorization, 'Bearer owner-token');
    assert.equal(init.headers['Content-Profile'], 'workspace');
    assert.equal(init.headers.Accept, 'application/vnd.pgrst.object+json');
    assert.equal(init.headers.Prefer, 'handling=strict,max-affected=1,return=representation');
    assert.equal(url.searchParams.get('id'), 'eq.' + owner);
    assert.equal(url.searchParams.get('external_code'), 'eq.A&B,+x=y');
    assert.equal(url.searchParams.get('revision'), 'eq.' + oldVersion);
    calls.push(init.method);
    if (init.method === 'PATCH') {
      assert.deepEqual(JSON.parse(init.body), { note: 'edited' });
      return data({ ...identity, note: 'edited', due: '2026-12-11', revision: newVersion });
    }
    assert.equal(init.body, undefined);
    return data({ ...identity });
  });
  const update = await adapter.update(editable, identity, oldVersion, { note: 'edited' }, 'owner-token');
  assert.equal(update.row.revision, newVersion);
  assert.deepEqual(await adapter.remove(editable, identity, oldVersion, 'owner-token'), { deleted: true });
  assert.deepEqual(calls, ['PATCH', 'DELETE']);
});

test('guarded mutations reject incomplete identity before networking, surface stale revisions and never retry', async () => {
  for (const [upstream, code, status] of [[406, 'PGRST116', 409], [400, 'PGRST124', 409], [400, 'PGRST122', 422], [502, null, 502]]) {
    let calls = 0;
    const adapter = createLiveAdapter(config, env, async () => { ++calls; return data({ code, details: 'private' }, upstream); });
    await assert.rejects(adapter.update(editable, { id: owner }, oldVersion, { note: 'edited' }, 'owner-token'), { status: 400 });
    await assert.rejects(adapter.remove(editable, identity, oldVersion, 'owner-token'), error => error.status === status && !error.message.includes('private'));
    assert.equal(calls, 1);
  }
});

test('date and timestamp range filters map to bounded PostgREST parameters with offsets intact', async () => {
  const fields = { ...source.fields, happened_at: 'timestamp' };
  const rangedConfig = { ...config, sources: [{ ...source, fields }] };
  const filters = [
    {field: 'due', op: 'range', from: '2024-02-29', until: '2024-03-01'},
    {field: 'happened_at', op: 'range', from: '2026-02-03T14:00:00.000001+02:00', until: '2026-02-03T14:00:00.000003+02:00'}
  ];
  const adapter = createLiveAdapter(rangedConfig, env, async url => {
    for (const filter of filters) assert.deepEqual(url.searchParams.getAll(filter.field), ['gte.' + filter.from, 'lt.' + filter.until]);
    return data([], 200, { 'Content-Range': '*/0' });
  });
  assert.deepEqual(await adapter.rows({ ...view, filters }, { offset: 0, limit: 1 }, 'owner-token'), { rows: [], hasMore: false });
});

test('unkeyed reads use quoted legacy field names, deterministic projected ordering and bounded pages', async () => {
  const imported = { ...source, identity:[], permissions:['read'], writable:[], fields:{'Check-In':'text', value:'number'} };
  const importedView = { ...view, order:[{field:'value',direction:'desc'}], select:['Check-In','value'], filters:[{field:'Check-In',op:'eq',value:'visit'}] };
  let calls = 0;
  const adapter = createLiveAdapter({...config,sources:[imported]}, env, async url => {
    calls++;
    assert.equal(url.searchParams.get('select'), '"Check-In","value"');
    assert.equal(url.searchParams.get('order'), '"value".desc.nullslast,"Check-In".asc.nullslast');
    assert.equal(url.searchParams.get('"Check-In"'), 'eq.visit');
    assert.equal(url.searchParams.get('limit'), '2');
    return data([{'Check-In':'visit',value:2},{'Check-In':'visit',value:2}], 206, {'Content-Range':'0-1/3'});
  });
  const result = await adapter.rows(importedView, {limit:2}, 'owner-token');
  assert.deepEqual(result, {rows:[{'Check-In':'visit',value:2},{'Check-In':'visit',value:2}],hasMore:true});
  await assert.rejects(adapter.rows(importedView,{limit:101},'owner-token'), {status:400});
  await assert.rejects(adapter.create(imported, {value:1},'owner-token'), {status:403});
  await assert.rejects(adapter.update(imported, {}, '', {value:1},'owner-token'), {status:403});
  await assert.rejects(adapter.remove(imported, {}, '', 'owner-token'), {status:403});
  assert.equal(calls,1);
});
