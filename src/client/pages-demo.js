import example from 'virtual:atlas-pages-example';
import {createDemoAdapter, demoRowKey} from '../server/demo.mjs';
import {alignFixtureDates} from '../server/seed-dates.mjs';

const storageKey = 'atlas.pages.workspace.v1';
const {config, manifest} = example;
let adapter;

function restoreRows(seed, saved) {
  const restored = {...seed};
  for (const [id, entries] of Object.entries(saved)) {
    const source = config.sources.find(item => item.id === id);
    if (!source?.identity.length || !Array.isArray(entries) || entries.length > 500) throw new Error('Invalid saved workspace.');
    const rows = new Map((seed[id] || []).map(row => [demoRowKey(source, row), row]));
    for (const [key, row] of entries) {
      if (typeof key !== 'string') throw new Error('Invalid saved identity.');
      if (row === null) rows.delete(key);
      else if (demoRowKey(source, row) === key) rows.set(key, row);
      else throw new Error('Invalid saved record.');
    }
    restored[id] = [...rows.values()];
  }
  return restored;
}

function readChanges() {
  const current = sessionStorage.getItem(storageKey);
  if (current !== null) return JSON.parse(current);
  // The original preview stored only newly created measurements and morning notes.
  const previous = JSON.parse(sessionStorage.getItem('atlas.pages.demo.v1') || '{}');
  const migrated = {};
  for (const source of config.sources) {
    const rows = previous?.[source.id];
    if (Array.isArray(rows)) migrated[source.id] = rows.map(row => [demoRowKey(source, row), row]);
  }
  return migrated;
}

function rowsAdapter() {
  if (adapter) return adapter;
  const seed = alignFixtureDates(structuredClone(example.seed), config, example.anchor, new Date());
  let saved = {};

  // Store each changed row once. Unmodified fictional records keep their relative dates.
  function persistChange(source, key, row) {
    const changes = new Map(saved[source.id]);
    changes.set(key, row);
    if (changes.size > 500) throw new Error('This tab has reached the demo limit of 500 changed records per source.');
    const next = {...saved, [source.id]: [...changes]};
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      throw new Error('Unable to save to this tab. Free some browser storage and try again.');
    }
    saved = next;
  }
  try {
    saved = readChanges();
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('Invalid saved workspace.');
    adapter = createDemoAdapter(config, restoreRows(seed, saved), {persistChange});
  } catch {
    // Older or corrupted fixtures must not prevent loading the synthetic workspace.
    saved = {};
    adapter = createDemoAdapter(config, seed, {persistChange});
  }
  return adapter;
}

export async function sessionStatus() { return {mode: 'demo', authenticated: true}; }
export function watchSession() { return () => {}; }
export async function signIn() {}
export async function signOut() {}

export async function api(path, options = {}) {
  options.signal?.throwIfAborted();
  const url = new URL(path, location.origin);
  if (url.origin !== location.origin) throw new Error('Unknown demo route.');
  const method = options.method || 'GET';
  if (method === 'GET' && url.pathname === '/api/manifest') return manifest;
  const [, prefix, kind, id, resource, extra] = url.pathname.split('/');
  if (prefix !== 'api' || extra !== undefined) throw new Error('Unknown demo route.');
  if (method === 'GET' && kind === 'modules' && resource === undefined && Object.hasOwn(example.modules, id)) {
    return structuredClone(example.modules[id]);
  }
  if (resource !== 'rows') throw new Error('Unknown demo route.');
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
  if (kind === 'sources') {
    const source = config.sources.find(source => source.id === id);
    if (!source) throw new Error('Unknown demo source.');
    const {record, identity, version, changes} = JSON.parse(options.body || '{}');
    const store = rowsAdapter();
    if (method === 'POST') return store.create(source, record);
    if (method === 'PATCH') return store.update(source, identity, version, changes);
    if (method === 'DELETE') return store.remove(source, identity, version);
  }
  throw new Error('This demo does not support that operation.');
}
