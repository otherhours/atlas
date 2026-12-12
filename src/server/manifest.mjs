export function publicManifest(config, mode) {
  const sources = config.sources.map(({ id, label, fields, identity, versionField, permissions, writable }) => ({
    id, label: label || id, fields, identity, ...(versionField ? { versionField } : {}), permissions, writable,
  }));
  const views = config.views.map(({ id, source, select, limit, filters }) => ({
    id, source, select, ...(limit ? { limit } : {}), ...(filters?.length ? { filtered: true } : {}),
  }));
  return { version: config.version, title: config.title, timezone: config.timezone, home: config.home, pages: config.pages, mode, sources, views };
}
