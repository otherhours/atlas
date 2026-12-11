import example from 'virtual:atlas-pages-example';
import {createDemoAdapter} from '../server/demo.mjs';
import {alignFixtureDates} from '../server/seed-dates.mjs';

const key = 'atlas.pages.demo.v1';
const {config, manifest} = example;
let adapter;

function rowsAdapter() {
  if (adapter) return adapter;
  const seed = alignFixtureDates(structuredClone(example.seed), config, example.anchor, new Date());
  let saved = {};
  try {
    const raw = sessionStorage.getItem(key);
    if (raw) saved = JSON.parse(raw);
  } catch {
    // Read-only browsing remains available if session storage is unavailable.
  }
  const combined = {...seed};
  for (const source of config.sources) {
    if (Array.isArray(saved?.[source.id])) combined[source.id] = [...(seed[source.id] || []), ...saved[source.id]];
  }
  function persistCreate(source, row) {
    const next = {...saved, [source.id]: [...(saved?.[source.id] || []), row]};
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
    } catch {
      throw new Error('Unable to save to this tab. Free some browser storage and try again.');
    }
    saved = next;
  }
  try {
    adapter = createDemoAdapter(config, combined, {persistCreate});
  } catch {
    // A stale, incompatible saved fixture must not break the public demo.
    saved = {};
    adapter = createDemoAdapter(config, seed, {persistCreate});
  }
  return adapter;
}

export async function sessionStatus() { return {mode: 'demo', authenticated: true}; }
export async function signIn() {}
export async function signOut() {}

export async function api(path, options = {}) {
  options.signal?.throwIfAborted();
  const url = new URL(path, location.origin);
  if (url.origin !== location.origin) throw new Error('Unknown demo route.');
  const method = options.method || 'GET';
  if (method === 'GET' && url.pathname === '/api/manifest') return manifest;
  const [, prefix, kind, id, resource, extra] = url.pathname.split('/');
  if (prefix !== 'api' || resource !== 'rows' || extra !== undefined) throw new Error('Unknown demo route.');
  if (method === 'GET' && kind === 'views') {
    const view = config.views.find(view => view.id === id);
    if (!view) throw new Error('Unknown demo view.');
    const page = {};
    for (const [param, raw] of url.searchParams) {
      if (!['offset', 'limit'].includes(param) || Object.hasOwn(page, param) || !/^\d+$/.test(raw)) throw new Error('Invalid pagination.');
      page[param] = Number(raw);
    }
    return rowsAdapter().rows(view, page);
  }
  if (method === 'POST' && kind === 'sources') {
    const source = config.sources.find(source => source.id === id);
    if (!source) throw new Error('Unknown demo source.');
    return rowsAdapter().create(source, JSON.parse(options.body).record);
  }
  throw new Error('This demo does not support that operation.');
}
