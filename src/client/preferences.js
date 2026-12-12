import { useState } from 'react';

export function preferenceKey(manifest, mode) {
  return [
    'atlas.ui.v1',
    mode,
    manifest.title,
    manifest.pages.map((page) => page.id).join('.'),
  ].join(':');
}

// Store presentation choices only. Never cache the rows returned by a view.
export function usePreference(key, initial) {
  const [value, setValue] = useState(() => {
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
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* This tab still works. */
    }
  }
  return [value, save];
}
