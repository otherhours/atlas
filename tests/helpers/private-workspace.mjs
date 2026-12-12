import { fileURLToPath } from 'node:url';
import { loadConfig } from '../../src/server/config.mjs';
import { createApp } from '../../src/server/main.mjs';
import { localFetch } from './local-http.mjs';

// Text ordering puts September ahead of December and the oldest date on the
// second chart request. The chart must fetch all rows before sorting by date.
const weights = [
  { Date: 'September 10, 2026', Weight: 154 },
  { Date: 'December 11, 2026', Weight: 162.25 },
  ...Array.from({ length: 112 }, (_, i) => ({
    Date: new Date(Date.UTC(2026, 11, 10 - i)).toISOString().slice(0, 10),
    Weight: 162 - i / 4,
  })).filter(row => row.Date !== '2026-09-10'),
  { Date: '2025-08-01', Weight: 141 },
];

// Optional operator profiles supply only the schema and page definitions.
// Never load their demo rows or connect to their database.
function syntheticRows(source) {
  if (source.relation === 'Weight' && source.fields.Date === 'text' && source.fields.Weight === 'number') {
    return weights;
  }
  const values = {
    uuid: '00000000-0000-4000-8000-000000000003', text: 'Example', number: 42,
    boolean: true, date: '2026-11-20', timestamp: '2026-11-20T12:00:00Z',
  };
  return [Object.fromEntries(Object.entries(source.fields).map(([name, type]) => [name, values[type]]))];
}

export async function privateWorkspace(origin, directory) {
  const env = {
    ATLAS_MODE: 'supabase',
    ATLAS_CONFIG_DIR: directory ?? fileURLToPath(new URL('../fixtures/read-only/', import.meta.url)),
    ATLAS_DATABASE_MAP: '1',
    ATLAS_OWNER_ID: '00000000-0000-4000-8000-000000000001',
    SUPABASE_URL: origin,
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
  };
  const config = await loadConfig(env.ATLAS_CONFIG_DIR);
  const state = { expired: false, refreshes: 0, logouts: 0, reads: [] };
  const denied = () => Response.json({}, { status: 401 });
  const session = token => Response.json({
    access_token: token, refresh_token: 'fixture-refresh', expires_in: 3600,
  });

  // Only the upstream is simulated. Atlas verifies each token and builds the
  // PostgREST query through its regular server-side Supabase adapter.
  async function upstream(url, options) {
    const headers = new Headers(options.headers);
    if (url.origin !== origin || headers.get('apikey') !== env.SUPABASE_PUBLISHABLE_KEY) return denied();
    const auth = headers.get('authorization');
    if (url.pathname === '/auth/v1/user') {
      if (state.expired) return denied();
      if (auth === 'Bearer guest') return Response.json({ id: '00000000-0000-4000-8000-000000000002' });
      return auth === 'Bearer owner' ? Response.json({ id: env.ATLAS_OWNER_ID }) : denied();
    }
    if (auth !== 'Bearer owner' || (options.method ?? 'GET') !== 'GET') return denied();
    const source = config.sources.find(item =>
      item.schema === headers.get('accept-profile') &&
      url.pathname === '/rest/v1/' + encodeURIComponent(item.relation));
    if (!source) return denied();
    const rows = syntheticRows(source);
    const offset = Number(url.searchParams.get('offset'));
    const limit = Number(url.searchParams.get('limit'));
    state.reads.push({ offset, limit });
    const page = rows.slice(offset, offset + limit);
    const range = page.length ? offset + '-' + (offset + page.length - 1) : '*';
    return Response.json(page, { headers: { 'Content-Range': range + '/' + rows.length } });
  }

  const app = await createApp(env, { fetchImpl: upstream });
  const atlas = localFetch(app, origin);
  async function request(input, options = {}) {
    const url = new URL(input, origin);
    if (url.origin !== origin) throw new Error('Unexpected external request: ' + url.origin);
    if (!url.pathname.startsWith('/auth/v1/')) return atlas(url, options);
    const headers = new Headers(options.headers);
    if (options.method !== 'POST' || headers.get('apikey') !== env.SUPABASE_PUBLISHABLE_KEY) return denied();
    if (url.pathname === '/auth/v1/logout' && headers.get('authorization') === 'Bearer owner') {
      state.logouts++;
      return new Response(null, { status: 204 });
    }
    if (url.pathname !== '/auth/v1/token') return denied();
    const body = JSON.parse(options.body);
    const grant = url.searchParams.get('grant_type');
    if (grant === 'refresh_token' && body.refresh_token === 'fixture-refresh') {
      state.refreshes++;
      return session('owner');
    }
    if (grant !== 'password' || body.password !== 'fixture-only') return denied();
    return session(body.email === 'owner@example.invalid' ? 'owner' : 'guest');
  }
  return { request, state, config };
}
