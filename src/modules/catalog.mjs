// Only catalog relations are consulted. The schema is always a bound parameter.
const catalogQuery = `
SELECT c.relname AS name, c.relkind AS kind, c.relrowsecurity AS rls,
  ARRAY(SELECT a.attname FROM pg_catalog.pg_attribute a
        WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
        ORDER BY a.attnum) AS columns,
  ARRAY(SELECT pg_catalog.format_type(a.atttypid, a.atttypmod) FROM pg_catalog.pg_attribute a
        WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
        ORDER BY a.attnum) AS types,
  ARRAY(SELECT a.attname FROM pg_catalog.pg_constraint pk
        JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY(pk.conkey)
        WHERE pk.conrelid = c.oid AND pk.contype = 'p' ORDER BY a.attnum) AS primary_columns,
  COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'name', f.conname, 'target', target.relname,
      'columns', ARRAY(SELECT a.attname FROM pg_catalog.unnest(f.conkey) WITH ORDINALITY k(col, ord)
          JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.col ORDER BY k.ord),
      'targetColumns', ARRAY(SELECT a.attname FROM pg_catalog.unnest(f.confkey) WITH ORDINALITY k(col, ord)
          JOIN pg_catalog.pg_attribute a ON a.attrelid = target.oid AND a.attnum = k.col ORDER BY k.ord)
    ) ORDER BY f.conname)
    FROM pg_catalog.pg_constraint f JOIN pg_catalog.pg_class target ON target.oid = f.confrelid
    WHERE f.contype = 'f' AND f.conrelid = c.oid AND target.relnamespace = c.relnamespace),
    '[]'::jsonb) AS relationships
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = $1 AND c.relkind IN ('r','p','v','m','f')
ORDER BY c.relname LIMIT 251`;

export function catalogReader(env, request) {
  const ref = env.ATLAS_MAP_PROJECT_REF ?? '';
  const schema = env.ATLAS_MAP_SCHEMA || 'public';
  const token = env.ATLAS_MAP_ACCESS_TOKEN;
  if (!/^[a-z0-9]{20}$/.test(ref) || !token || !/^[a-zA-Z_][a-zA-Z_0-9]{0,62}$/.test(schema)) {
    throw Object.assign(new Error('Configure the project, schema and metadata token for Database Map.'), {status: 503});
  }
  return async () => {
    const rows = await request(`https://api.supabase.com/v1/projects/${ref}/database/query/read-only`, {
      method: 'POST', headers: {'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json'},
      body: JSON.stringify({query: catalogQuery, parameters: [schema]})
    });
    if (!Array.isArray(rows)) throw new Error('Invalid catalog response.');
    const tables = rows.slice(0, 250).map(row => ({
      name: fieldName(row.name),
      kind: ({r:'Table', p:'Partitioned table', v:'View', m:'Materialized view', f:'Foreign table'})[row.kind] || 'Relation',
      rls: row.rls === true,
      columns: row.columns.map(fieldName),
      types: row.types.map(type => typeof type === 'string' ? type.slice(0, 256) : ''),
      primary: row.primary_columns.map(fieldName),
      relationships: row.relationships.map(link => ({
        name: fieldName(link.name), target: fieldName(link.target),
        columns: link.columns.map(fieldName), targetColumns: link.targetColumns.map(fieldName)
      }))
    }));
    return {schema, tables, truncated: rows.length > 250};
  };
}

function fieldName(value) {
  if (typeof value !== 'string' || !value.length || value.length > 128) throw new Error('Invalid metadata identifier.');
  return value;
}
