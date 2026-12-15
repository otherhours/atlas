import { open, realpath } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import {validateCatalogSnapshot} from './catalog-snapshot.mjs';
import { compareValues, matchesType } from './query.mjs';

const types = ['uuid', 'text', 'number', 'date', 'timestamp', 'boolean'];
const slug = /^[a-z][a-z0-9_-]{0,63}$/;
const column = /^[A-Za-z_][A-Za-z0-9_ -]{0,62}$/;
const reserved = new Set([...Object.getOwnPropertyNames(Object.prototype), 'prototype']);

function fail(path, message) {
  throw new Error(`${path}: ${message}`);
}

function object(value, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path, 'expected an object');
}

function shape(value, path, required, optional = []) {
  object(value, path);
  const allowed = required.concat(optional);
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) fail(path, `unrecognized property ${key}`);
  }
  for (const key of required) {
    if (!Object.hasOwn(value, key)) fail(path, `missing ${key}`);
  }
}

function array(value, path, min = 1, max = 256) {
  if (!Array.isArray(value) || value.length < min || value.length > max) fail(path, `expected an array of ${min}–${max} items`);
}

function unique(values, path) {
  if (new Set(values).size !== values.length) fail(path, 'entries must be unique');
}

function label(value, path, max = 160) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) fail(path, 'expected nonempty display text');
}

function name(value, path, pattern = column) {
  if (typeof value !== 'string' || !pattern.test(value) || value.trim() !== value || reserved.has(value)) fail(path, 'invalid identifier');
}

function oneOf(value, allowed, path) {
  if (!allowed.includes(value)) fail(path, `expected one of ${allowed.join(', ')}`);
}

function fields(value, allowed, path, min = 1) {
  array(value, path, min, 100);
  unique(value, path);
  for (const field of value) {
    if (typeof field !== 'string' || !Object.hasOwn(allowed, field)) fail(path, 'unknown field');
  }
}

function validateSource(source, path) {
  shape(source, path, ['id', 'schema', 'relation', 'fields', 'identity', 'permissions', 'writable'], ['label', 'versionField']);
  name(source.id, path + '.id', slug);
  if (source.label !== undefined) label(source.label, path + '.label');
  name(source.schema, path + '.schema');
  name(source.relation, path + '.relation');
  object(source.fields, path + '.fields');
  array(Object.keys(source.fields), path + '.fields', 1, 100);
  for (const [key, type] of Object.entries(source.fields)) {
    name(key, path + '.fields');
    oneOf(type, types, path + '.fields.' + key);
  }
  array(source.permissions, path + '.permissions');
  unique(source.permissions, path + '.permissions');
  for (const permission of source.permissions) oneOf(permission, ['read', 'create', 'update', 'delete'], path + '.permissions');
  if (!source.permissions.includes('read')) fail(path + '.permissions', 'read permission is required');
  const readOnly = source.permissions.length === 1;
  fields(source.identity, source.fields, path + '.identity', readOnly ? 0 : 1);
  fields(source.writable, source.fields, path + '.writable', 0);
  const canWriteFields = source.permissions.some(op => ['create', 'update'].includes(op));
  if (canWriteFields !== Boolean(source.writable.length)) fail(path + '.writable', 'list writable fields when enabling create or update');
  const editsExisting = source.permissions.some(op => ['update', 'delete'].includes(op));
  if (editsExisting || source.versionField !== undefined) {
    if (typeof source.versionField !== 'string' || !Object.hasOwn(source.fields, source.versionField) || source.fields[source.versionField] !== 'uuid') {
      fail(path + '.versionField', 'configure a database-generated UUID version field for update and delete');
    }
    if (source.identity.includes(source.versionField) || source.writable.includes(source.versionField)) {
      fail(path + '.versionField', 'version field must be separate from identity and writable fields');
    }
  }
  if (editsExisting && source.identity.some(key => source.writable.includes(key))) {
    fail(path + '.writable', 'identity fields must be read-only when updating or deleting');
  }
}

function validateView(view, sources, path) {
  shape(view, path, ['id', 'source', 'select', 'order'], ['filters', 'limit']);
  name(view.id, path + '.id', slug);
  const src = sources.get(view.source);
  if (!src) fail(path + '.source', 'unknown source');
  fields(view.select, src.fields, path + '.select');
  array(view.order, path + '.order', 0, 100);
  for (const [index, term] of view.order.entries()) {
    const at = path + '.order[' + index + ']';
    shape(term, at, ['field', 'direction']);
    fields([term.field], src.fields, at + '.field');
    oneOf(term.direction, ['asc', 'desc'], at + '.direction');
  }
  unique(view.order.map(term => term.field), path + '.order');
  if (view.limit !== undefined && (!Number.isInteger(view.limit) || view.limit < 1 || view.limit > 100)) fail(path + '.limit', 'expected an integer from 1 to 100');
  if (view.filters === undefined) return;
  array(view.filters, path + '.filters', 0, 100);
  for (const [index, filter] of view.filters.entries()) {
    const at = path + '.filters[' + index + ']';
    const keys = ['field', 'op'];
    if (filter?.op === 'eq') keys.push('value');
    if (filter?.op === 'range') keys.push('from', 'until');
    shape(filter, at, keys);
    fields([filter.field], src.fields, at + '.field');
    oneOf(filter.op, ['eq', 'today', 'range'], at + '.op');
    const type = src.fields[filter.field];
    if (filter.op === 'eq' && !matchesType(type, filter.value)) fail(at + '.value', `expected a valid ${type}`);
    if (filter.op === 'today' || filter.op === 'range') oneOf(type, ['date', 'timestamp'], at + '.field');
    if (filter.op === 'range') {
      for (const key of ['from', 'until']) {
        if (!matchesType(type, filter[key])) fail(at + '.' + key, `expected a valid ${type}`);
      }
      if (compareValues(type, filter.from, filter.until) >= 0) fail(at + '.until', 'must be later than from');
    }
  }
}

function validateBlock(block, views, sources, path) {
  object(block, path);
  const keys = ['id', 'title', 'type'];
  oneOf(block.type, ['table', 'line', 'form', 'breakdown', 'metric', 'bar', 'area', 'donut', 'scatter', 'markdown', 'activity'], path + '.type');
  name(block.id, path + '.id', slug);
  label(block.title, path + '.title');
  if (block.type === 'markdown') {
    shape(block, path, keys.concat(['text']));
    label(block.text, path + '.text', 16000);
    return;
  }
  if (block.type === 'form') {
    shape(block, path, keys.concat(['source', 'action', 'fields']));
    const source = sources.get(block.source);
    if (!source?.permissions.includes('create')) fail(path + '.source', 'expected a create-enabled source');
    oneOf(block.action, ['create'], path + '.action');
    fields(block.fields, source.fields, path + '.fields');
    if (!block.fields.every(field => source.writable.includes(field))) fail(path + '.fields', 'form contains a read-only field');
    return;
  }

  const view = views.get(block.view);
  if (!view) fail(path + '.view', 'unknown view');
  if (block.type === 'activity') {
    shape(block, path, keys.concat(['view', 'date', 'headline']), ['body']);
    const { fields } = sources.get(view.source);
    if (!view.select.includes(block.date) || !['date', 'timestamp'].includes(fields[block.date]))
      fail(path + '.date', 'expected a selected date or timestamp');
    for (const field of ['headline', 'body']) {
      if (block[field] !== undefined && (!view.select.includes(block[field]) || fields[block[field]] !== 'text'))
        fail(path + '.' + field, 'expected a selected text field');
    }
    return;
  }
  if (block.type === 'metric') {
    const required = keys.concat(['view', 'calculation']);
    oneOf(block.calculation, ['Count', 'Sum', 'Average', 'Minimum', 'Maximum', 'Latest'], path + '.calculation');
    if (block.calculation !== 'Count') required.push('measure');
    if (block.calculation === 'Latest') required.push('date');
    shape(block, path, required, ['unit', 'target', 'date']);
    const { fields } = sources.get(view.source);
    if (block.measure !== undefined && (!view.select.includes(block.measure) || fields[block.measure] !== 'number'))
      fail(path + '.measure', 'expected a selected number');
    if (block.date !== undefined && (!view.select.includes(block.date) || !['date', 'timestamp'].includes(fields[block.date])))
      fail(path + '.date', 'expected a selected date or timestamp');
    if (block.target !== undefined && !(Number.isFinite(block.target) && block.target > 0))
      fail(path + '.target', 'expected a positive number');
    if (block.unit !== undefined) label(block.unit, path + '.unit', 32);
    return;
  }
  if (block.type === 'table') {
    shape(block, path, keys.concat('view'), ['sections', 'related', 'display', 'summary']);
    const source = sources.get(view.source);
    function visibleField(key, at) {
      if (!view.select.includes(key) || source.fields[key] === 'uuid' ||
          key === source.versionField || (source.identity.includes(key) && /(?:^|_)id$/i.test(key)))
        fail(at, 'choose selected nontechnical fields');
    }
    if (block.summary !== undefined) {
      const summary = block.summary;
      const at = path + '.summary';
      object(summary, at);
      oneOf(summary.calculation, ['Count', 'Sum', 'Average', 'Minimum', 'Maximum'], at + '.calculation');
      const numeric = summary.calculation !== 'Count';
      shape(summary, at, numeric ? ['calculation', 'measure'] : ['calculation'], ['group', 'across']);
      if (numeric && source.fields[summary.measure] !== 'number') fail(at, 'expected a numeric measure');
      if (summary.across !== undefined && (!summary.group || summary.across === summary.group))
        fail(at, 'choose distinct row and column fields for a pivot');
      for (const key of [summary.measure, summary.group, summary.across]) {
        if (key !== undefined) visibleField(key, at);
      }
    }
    if (block.display !== undefined) {
      const display = block.display;
      const at = path + '.display';
      object(display, at);
      oneOf(display.layout, ['board', 'gallery', 'calendar', 'timeline', 'heatmap'], at + '.layout');
      const dated = ['calendar', 'timeline', 'heatmap'].includes(display.layout);
      const required = dated ? ['layout', 'start'] : display.layout === 'board' ? ['layout', 'lane'] : ['layout'];
      shape(display, at, required, dated ? ['cardTitle', 'end'] : ['cardTitle']);
      const names = [display.lane, display.cardTitle, display.start, display.end].filter(key => key !== undefined);
      unique(names, at);
      if (dated) {
        for (const key of [display.start, display.end].filter(key => key !== undefined)) {
          if (!['date', 'timestamp'].includes(source.fields[key])) fail(at, 'expected a date or timestamp');
        }
      }
      for (const key of names) visibleField(key, at);
    }
    if (block.sections !== undefined) {
      array(block.sections, path + '.sections', 1, 20);
      const selected = Object.fromEntries(view.select.map(key => [key, true]));
      block.sections.forEach((section, i) => {
        const at = path + '.sections[' + i + ']';
        shape(section, at, ['title', 'fields']);
        label(section.title, at + '.title');
        fields(section.fields, selected, at + '.fields');
      });
      unique(block.sections.flatMap(section => section.fields), path + '.sections');
    }
    if (block.related !== undefined) {
      array(block.related, path + '.related', 1, 10);
      block.related.forEach((link, i) => {
        const at = path + '.related[' + i + ']';
        shape(link, at, ['title', 'field', 'view', 'target']);
        label(link.title, at + '.title');
        const target = views.get(link.view);
        if (!target) fail(at + '.view', 'unknown view');
        if (!view.select.includes(link.field) || !target.select.includes(link.target))
          fail(at, 'both link fields must be selected in their views');
        if (sources.get(view.source).fields[link.field] !== sources.get(target.source).fields[link.target])
          fail(at, 'link field types must match');
      });
      unique(block.related.map(link => link.title), path + '.related');
    }
    return;
  }
  if (['breakdown', 'bar', 'donut'].includes(block.type)) {
    shape(block, path, keys.concat(['view', 'group', 'value']), ['unit']);
    const source = sources.get(view.source);
    if (!view.select.includes(block.group) || source.fields[block.group] !== 'text') fail(path + '.group', 'expected a selected text category');
    if (!view.select.includes(block.value) || source.fields[block.value] !== 'number') fail(path + '.value', 'expected a selected numeric amount');
    if (block.unit !== undefined) label(block.unit, path + '.unit', 32);
    return;
  }
  shape(block, path, keys.concat(['view', 'x', 'y']), block.type === 'scatter' ? ['unit'] : ['unit', 'dateFormat']);
  const src = sources.get(view.source);
  if (!view.select.includes(block.x) || !view.select.includes(block.y)) fail(path, 'axes must be selected in the view');
  if (block.type === 'scatter') {
    oneOf(src.fields[block.x], ['number'], path + '.x');
  } else if (block.dateFormat !== undefined) {
    oneOf(block.dateFormat, ['iso-or-english-month'], path + '.dateFormat');
    oneOf(src.fields[block.x], ['text'], path + '.x');
    if (view.limit !== undefined) fail(path + '.view', 'choose a view without a row limit for a text date axis');
  } else {
    oneOf(src.fields[block.x], ['date', 'timestamp'], path + '.x');
  }
  oneOf(src.fields[block.y], ['number'], path + '.y');
  if (block.unit !== undefined) label(block.unit, path + '.unit', 32);
}

// JSON.parse validates the syntax but silently takes the last repeated key.
// Inspect the already-valid token stream to catch duplicates, including escaped keys.
function checkKeys(json, path) {
  const tokens = /"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:"]+/g;
  const stack = [];
  let token;
  while ((token = tokens.exec(json))) {
    const text = token[0];
    const context = stack.at(-1);
    if (text === '{' || text === '[') {
      if (stack.length >= 32) fail(path, 'configuration is too deeply nested');
      stack.push({ keys: text === '{' ? new Set() : null, expectKey: text === '{' });
    } else if (text === '}' || text === ']') {
      stack.pop();
    } else if (text === ',' && context?.keys) {
      context.expectKey = true;
    } else if (context?.expectKey && text.startsWith('"')) {
      const key = JSON.parse(text);
      if (context.keys.has(key)) fail(path, `duplicate property ${key}`);
      context.keys.add(key);
      context.expectKey = false;
    }
  }
}

async function readConfigFile(root, file, optional = false) {
  let handle;
  try {
    const path = await realpath(join(root, file));
    const rel = relative(root, path);
    if (rel === '..' || rel.startsWith('..' + sep)) fail(file, 'must stay inside the configuration directory');
    handle = await open(path, 'r');
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > 1024 * 1024) fail(file, 'expected a regular JSON file of at most 1 MiB');
    const raw = await handle.readFile('utf8');
    let value;
    try { value = JSON.parse(raw); } catch { fail(file, 'invalid JSON'); }
    checkKeys(raw, file);
    return value;
  } catch (error) {
    if (optional && error.code === 'ENOENT') return undefined;
    if (error.code) fail(file, 'could not open this configuration file');
    throw error;
  } finally {
    await handle?.close();
  }
}

export async function loadCatalogSnapshot(dir, config) {
  const raw = await readConfigFile(await realpath(dir), 'catalog.json', true);
  return raw === undefined ? null : validateCatalogSnapshot(raw,config);
}

export async function loadConfig(dir) {
  const root = await realpath(dir);
  const file = 'atlas.json';
  const config = await readConfigFile(root, file);
  shape(config, file, ['version', 'title', 'timezone', 'home', 'sources', 'views', 'pages']);
  if (config.version !== 1) fail(file + '.version', 'use configuration version 1');
  label(config.title, file + '.title');
  label(config.timezone, file + '.timezone');
  try { new Intl.DateTimeFormat('en', { timeZone: config.timezone }); } catch { fail(file + '.timezone', 'expected a valid IANA timezone'); }
  array(config.sources, file + '.sources');
  config.sources.forEach((source, i) => validateSource(source, file + '.sources[' + i + ']'));
  unique(config.sources.map(s => s.id), file + '.sources');
  const sources = new Map(config.sources.map(s => [s.id, s]));
  array(config.views, file + '.views');
  config.views.forEach((view, i) => validateView(view, sources, file + '.views[' + i + ']'));
  unique(config.views.map(v => v.id), file + '.views');
  const views = new Map(config.views.map(v => [v.id, v]));
  array(config.pages, file + '.pages');
  unique(config.pages, file + '.pages');
  for (const id of config.pages) name(id, file + '.pages', slug);
  if (!config.pages.includes(config.home)) fail(file + '.home', 'expected the slug of a configured page');
  const pages = [];
  for (const id of config.pages) {
    const path = 'pages/' + id + '.json';
    const page = await readConfigFile(root, path);
    shape(page, path, ['id', 'title', 'blocks'], ['description', 'layout', 'dashboardFilter']);
    if (page.id !== id) fail(path + '.id', 'must match page filename');
    label(page.title, path + '.title');
    if (page.layout !== undefined) oneOf(page.layout, ['dashboard', 'sections', 'database', 'capture'], path + '.layout');
    if (page.description !== undefined) label(page.description, path + '.description', 1000);
    array(page.blocks, path + '.blocks');
    page.blocks.forEach((block, i) => validateBlock(block, views, sources, path + '.blocks[' + i + ']'));
    if (page.layout === 'capture' && page.blocks.some(block => block.type !== 'form')) fail(path, 'capture requires form blocks');
    if (page.layout === 'database' && page.blocks.some(block => block.type !== 'table')) fail(path, 'database requires table blocks');
    if (page.dashboardFilter !== undefined) {
      const filter = page.dashboardFilter;
      const at = path + '.dashboardFilter';
      shape(filter, at, ['view'], ['category', 'date']);
      if (page.layout !== 'dashboard') fail(at, 'requires dashboard layout');
      const view = views.get(filter.view);
      if (!view || !page.blocks.some(block => block.view === view.id)) fail(at, 'expected a view on this dashboard');
      const fields = sources.get(view.source).fields;
      if (!filter.category && !filter.date) fail(at, 'expected a category or date');
      if (filter.category !== undefined && (!view.select.includes(filter.category) || fields[filter.category] !== 'text'))
        fail(at + '.category', 'expected a selected text field');
      if (filter.date !== undefined && (!view.select.includes(filter.date) || !['date', 'timestamp'].includes(fields[filter.date])))
        fail(at + '.date', 'expected a selected date or timestamp');
    }
    unique(page.blocks.map(b => b.id), path + '.blocks');
    pages.push(page);
  }
  return { ...config, pages };
}

export {publicManifest} from './manifest.mjs';
