import { useState } from 'react';

export function preferenceKey(manifest, mode) {
  return [
    'atlas.ui.v1',
    mode,
    manifest.title,
    manifest.pages.map((page) => page.id).join('.'),
  ].join(':');
}

// Live view names, free-text searches and filters belong to this sign-in.
// Keep them in memory across page switches, never in persistent browser storage.
const privateViews = new Map();
function isPrivateView(key) {
  return key.startsWith('atlas.ui.v1:supabase:') && key.includes(':table:') && key.endsWith(':views');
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
  function save(next) {
    setValue(next);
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
