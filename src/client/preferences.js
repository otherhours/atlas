import { useEffect, useState } from 'react';

export function preferenceKey(manifest, mode) {
  return [
    'atlas.ui.v1',
    mode,
    manifest.title,
    manifest.pages.map((page) => page.id).join('.'),
  ].join(':');
}

// Demo builds briefly included the block defaults in saved-view keys. Recover
// every layout for this workspace, including defaults the operator has removed.
export function migrateDemoViews(manifest) {
  const prefix = preferenceKey(manifest, 'demo') + ':table:';
  let keys;
  try { keys = Object.keys(localStorage); } catch { return; }
  for (const key of keys) {
    if (!key.startsWith(prefix) || !key.endsWith('}:views')) continue;
    const split = key.indexOf(':{', prefix.length);
    if (split < 0) continue;
    const target = key.slice(0, split) + ':views';
    try {
      const previous = JSON.parse(localStorage.getItem(key));
      const views = JSON.parse(localStorage.getItem(target) ?? '[]');
      if (!Array.isArray(previous) || !Array.isArray(views)) continue;
      const names = new Set(views.map(view => view.name));
      for (const view of previous) {
        let name = view.name;
        for (let i = 2; names.has(name); i++) name = view.name + ' (' + i + ')';
        views.push({ ...view, name });
        names.add(name);
      }
      localStorage.setItem(target, JSON.stringify(views));
      localStorage.removeItem(key);
    } catch {
      // Leave the original intact if the data is unreadable or storage is full.
    }
  }
}

// Live view names, free-text searches and filters belong to this sign-in.
// Keep them in memory across page switches, never in persistent browser storage.
const privateViews = new Map();
const viewListeners = new Map();
function isViewKey(key) {
  return key.includes(':table:') && key.endsWith(':views');
}
function isPrivateView(key) {
  return key.startsWith('atlas.ui.v1:supabase:') && isViewKey(key);
}

export function clearPrivateViews() {
  privateViews.clear();
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && isPrivateView(key)) localStorage.removeItem(key);
    }
  } catch {
    // Storage may be disabled. Never fall back to reading legacy view values.
  }
}

export function usePreference(key, initial) {
  const ephemeral = isPrivateView(key);
  const [value, setValue] = useState(() => {
    if (ephemeral) return privateViews.get(key) ?? initial;
    try {
      const item = JSON.parse(localStorage.getItem(key));
      if (
        item !== null &&
        typeof item === typeof initial &&
        Array.isArray(item) === Array.isArray(initial)
      )
        return item;
    } catch {
      /* Storage is optional. */
    }
    return initial;
  });
  // Two blocks can show the same projection with different layouts. Keep the
  // named list current in each block so a later save cannot replace a sibling's edits.
  useEffect(() => {
    if (!isViewKey(key)) return;
    const listeners = viewListeners.get(key) ?? new Set();
    viewListeners.set(key, listeners);
    listeners.add(setValue);
    return () => {
      listeners.delete(setValue);
      if (!listeners.size) viewListeners.delete(key);
    };
  }, [key]);
  function save(next) {
    setValue(next);
    viewListeners.get(key)?.forEach(update => {
      if (update !== setValue) update(next);
    });
    if (ephemeral) {
      privateViews.set(key, next);
      return;
    }
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* This tab still works. */
    }
  }
  return [value, save];
}
