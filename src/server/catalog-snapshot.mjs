// Snapshot metadata can be displayed to the owner. Limit it to declared column
// names and known catalog values; reject row payloads and arbitrary extra text.
const kinds = new Set(['Table','Partitioned table','View','Materialized view','Foreign table','Relation']);
const types = new Set([
  'bigint','integer','smallint','bigserial','serial','smallserial','int2','int4','int8',
  'text','uuid','boolean','bool','double precision','float4','float8','real','money','date','interval',
  'json','jsonb','bytea','inet','cidr','macaddr','macaddr8','name','oid','tsvector','tsquery','xml',
  'timestamptz','timetz','int4range','int8range','numrange','tsrange','tstzrange','daterange'
]);
function postgresType(value) {
  if (value === null) return true;
  if (typeof value !== 'string' || value.length > 90) return false;
  const base = value.replace(/(?:\[\])+$/, '');
  if (types.has(base)) return true;
  return /^(?:numeric|decimal)(?:\(\d{1,4}(?:,\s?-?\d{1,4})?\))?$/.test(base)
    || /^(?:character varying|character|varchar|char|bit varying|bit)(?:\(\d{1,8}\))?$/.test(base)
    || /^(?:timestamp|time)(?:\([0-6]\))?(?: with(?:out)? time zone)?$/.test(base);
}
function requireValue(ok, path, message) {
  if (!ok) throw new Error('catalog.json ' + path + ': ' + message);
}
function shape(value, path, required, optional = []) {
  requireValue(value && typeof value === 'object' && !Array.isArray(value),path,'expected a metadata object');
  const allowed = new Set([...required,...optional]);
  requireValue(Object.keys(value).every(key=>allowed.has(key)) && required.every(key=>Object.hasOwn(value,key)),path,'unexpected or missing metadata fields');
}
function columnList(list, allowed, path, minimum = 0) {
  requireValue(Array.isArray(list) && list.length >= minimum && list.length <= allowed.size &&
    list.every(column=>allowed.has(column)) && new Set(list).size === list.length,path,'expected distinct configured column names');
}

export function validateCatalogSnapshot(value, config) {
  shape(value,'snapshot',['schema','capturedAt','tables'],['truncated']);
  requireValue(value.schema === 'public','schema','only the configured public schema is supported');
  const captured = value.capturedAt;
  requireValue(typeof captured === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(captured) &&
    Number.isFinite(Date.parse(captured)) && new Date(captured).toISOString() === (captured.includes('.') ? captured : captured.slice(0,-1) + '.000Z'),
    'capturedAt','supply the metadata capture time as an ISO UTC timestamp');
  requireValue(value.truncated === undefined || value.truncated === false,'truncated','only explicit snapshots are supported');
  const sources = new Map();
  for (const source of config.sources.filter(s=>s.schema === 'public')) {
    const columns = sources.get(source.relation) ?? new Set();
    for (const name of Object.keys(source.fields)) columns.add(name);
    sources.set(source.relation,columns);
  }
  requireValue(Array.isArray(value.tables) && value.tables.length <= sources.size,'tables','expected a list of configured relations');
  const included = new Map();
  for (const [i,table] of value.tables.entries()) {
    const path = 'tables[' + i + ']';
    shape(table,path,['name','kind','rls','columns','types','primary','relationships']);
    requireValue(sources.has(table.name) && !included.has(table.name),path+'.name','expected a distinct configured public relation');
    requireValue(table.kind === null || kinds.has(table.kind),path+'.kind','unknown relation kind');
    requireValue(table.rls === null || typeof table.rls === 'boolean',path+'.rls','expected true, false or null');
    columnList(table.columns,sources.get(table.name),path+'.columns',1);
    requireValue(Array.isArray(table.types) && table.types.length === table.columns.length && table.types.every(postgresType),
      path+'.types','supply one PostgreSQL built-in type or null per column');
    const columns = new Set(table.columns);
    if (table.primary !== null) columnList(table.primary,columns,path+'.primary');
    included.set(table.name,columns);
  }
  for (const [i,table] of value.tables.entries()) {
    if (table.relationships === null) continue;
    const path = 'tables[' + i + '].relationships';
    requireValue(Array.isArray(table.relationships) && table.relationships.length <= 256,path,'expected a list or null');
    const names = new Set();
    for (const link of table.relationships) {
      shape(link,path,['name','columns','target','targetColumns']);
      requireValue(typeof link.name === 'string' && /^[A-Za-z_][A-Za-z0-9_ -]{0,62}$/.test(link.name) && !names.has(link.name),path,'invalid or duplicate constraint identifier');
      requireValue(included.has(link.target),path,'target relation must be present in the snapshot');
      columnList(link.columns,included.get(table.name),path+'.columns',1);
      columnList(link.targetColumns,included.get(link.target),path+'.targetColumns',1);
      requireValue(link.columns.length === link.targetColumns.length,path,'source and target keys must have equal lengths');
      names.add(link.name);
    }
  }
  return {schema:'public',source:'snapshot',capturedAt:captured,truncated:false,tables:value.tables};
}
