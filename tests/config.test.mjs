import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, publicManifest } from '../src/server/config.mjs';

const example = new URL('../examples/demo/', import.meta.url);

async function copyConfig(t) {
  const temp = await mkdtemp(join(tmpdir(), 'atlas-config-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const dir = join(temp, 'config');
  await cp(example, dir, { recursive: true });
  return { temp, dir };
}

test('resolves page order, retains full internal source declarations and returns a curated manifest', async () => {
  for (const example of ['demo', 'running']) {
    const config = await loadConfig(new URL('../examples/' + example + '/', import.meta.url));
    assert.ok(config.sources[0].relation);
    const manifest = publicManifest(config, 'demo');
    assert.equal(manifest.pages[0].id, config.home);
    assert.equal(manifest.views[0].id, config.views[0].id);
    assert.ok(!JSON.stringify(manifest.sources).includes('"relation"'));
    assert.deepEqual(manifest.sources[0].identity, config.sources[0].identity);
    assert.ok(!Object.hasOwn(manifest.views[0], 'order'));
    assert.ok(!Object.hasOwn(manifest.views[0], 'filters'));
  }
});

for (const [name, mutate, file, expected] of [
  ['unknown version', c => { c.version = 9; }, 'atlas.json', /version/],
  ['injected property', c => { c.sources[0].url = 'https:\/\/invalid.test'; }, 'atlas.json', /unrecognized property/],
  ['path escape', c => { c.pages[0] = '..\/secret'; }, 'atlas.json', /invalid identifier/],
  ['repeated IDs', c => { c.views[1].id = c.views[0].id; }, 'atlas.json', /unique/],
  ['invalid timezone', c => { c.timezone = 'fake\/planet'; }, 'atlas.json', /timezone/],
  ['unknown source', c => { c.views[0].source = 'missing'; }, 'atlas.json', /unknown source/],
  ['unknown field', c => { c.views[0].select = ['missing']; }, 'atlas.json', /unknown field/],
  ['wrong filter type', c => { c.views[0].filters = [{ field: 'measured_on', op: 'eq', value: '2025-02-31' }]; }, 'atlas.json', /valid date/],
  ['range on a number', c => { c.views[0].filters = [{ field: 'weight_kg', op: 'range', from: 1, until: 3 }]; }, 'atlas.json', /date, timestamp/],
  ['open-ended range', c => { c.views[0].filters = [{ field: 'measured_on', op: 'range', from: '2026-01-01' }]; }, 'atlas.json', /missing until/],
  ['impossible range bound', c => { c.views[0].filters = [{ field: 'measured_on', op: 'range', from: '2026-02-30', until: '2026-04-01' }]; }, 'atlas.json', /valid date/],
  ['timestamp for date-only bound', c => { c.views[0].filters = [{ field: 'measured_on', op: 'range', from: '2026-02-01T00:00:00Z', until: '2026-04-01' }]; }, 'atlas.json', /valid date/],
  ['reversed date bounds', c => { c.views[0].filters = [{ field: 'measured_on', op: 'range', from: '2026-02-01', until: '2026-01-01' }]; }, 'atlas.json', /later than from/],
  ['equivalent instants as range bounds', c => { c.views.find(v => v.id === 'work-today').filters = [{ field: 'due_at', op: 'range', from: '2026-02-01T00:00:00.000012Z', until: '2026-01-31T19:00:00.000012-05:00' }]; }, 'atlas.json', /later than from/],
  ['latest metric without date', p => {
    p.blocks[0] = { type: 'metric', id: 'm', title: 'Latest', view: 'weight-series', calculation: 'Latest', measure: 'weight_kg' };
  }, 'pages/weight.json', /missing date/],
  ['nonpositive progress target', p => {
    p.blocks[0] = { type: 'metric', id: 'm', title: 'Count', view: 'weight-series', calculation: 'Count', target: 0 };
  }, 'pages/weight.json', /positive number/],
  ['metric with invalid measure', p => {
    p.blocks[0] = { type: 'metric', id: 'm', title: 'Sum', view: 'weight-series', calculation: 'Sum', measure: 'measured_on' };
  }, 'pages/weight.json', /selected number/],
  ['date on scatter axis', p => { p.blocks[0].type = 'scatter'; }, 'pages/weight.json', /number/],
  ['number on area time axis', p => {
    Object.assign(p.blocks[0], { type: 'area', x: 'weight_kg' });
  }, 'pages/weight.json', /date, timestamp/],
  ...['bar', 'donut'].map(type => [type + ' without category', p => {
    p.blocks[0] = { type, id: 'grouped', title: 'Weights', view: 'weight-series', group: 'measured_on', value: 'weight_kg' };
  }, 'pages/weight.json', /text category/]),
  ['dashboard filter outside dashboard layout', p => {
    p.dashboardFilter = { view: 'weight-series', date: 'measured_on' };
  }, 'pages/weight.json', /requires dashboard layout/],
  ['dashboard filter on unselected field', p => {
    p.layout = 'dashboard';
    p.dashboardFilter = { view: 'weight-series', category: 'secret' };
  }, 'pages/weight.json', /selected text field/],
  ['empty Markdown', p => {
    p.blocks[0] = { type: 'markdown', id: 'brief', title: 'Brief', text: '  ' };
  }, 'pages/weight.json', /nonempty/],
  ['activity headline must be text', p => {
    p.blocks[0] = { type: 'activity', id: 'feed', title: 'Feed', view: 'weight-series', date: 'measured_on', headline: 'weight_kg' };
  }, 'pages/weight.json', /selected text/],
  ['wrong axis type', p => { p.blocks[0].y = p.blocks[0].x; }, 'pages/weight.json', /number/],
  ['form writes disallowed field', p => { p.blocks[1].fields = ['id']; }, 'pages/weight.json', /read-only/],
  ['non-table in database layout', p => { p.layout='database'; }, 'pages/weight.json', /requires table blocks/],
  ['non-form in capture layout', p => { p.layout='capture'; }, 'pages/weight.json', /requires form blocks/],
  ['unselected detail field', p => {
    p.blocks[2].sections = [{ title: 'Extra', fields: ['id'] }];
  }, 'pages/weight.json', /unknown field/],
  ['duplicate detail fields', p => {
    p.blocks[2].sections = ['A', 'B'].map(title => ({ title, fields: ['weight_kg'] }));
  }, 'pages/weight.json', /unique/],
  ['missing related view', p => {
    p.blocks[2].related = [{ title: 'More', field: 'weight_kg', view: 'missing', target: 'id' }];
  }, 'pages/weight.json', /unknown view/],
  ['unselected related field', p => {
    p.blocks[2].related = [{ title: 'More', field: 'weight_kg', view: 'weight-series', target: 'id' }];
  }, 'pages/weight.json', /must be selected/],
  ['incompatible related keys', p => {
    p.blocks[2].related = [{ title: 'More', field: 'weight_kg', view: 'weight-series', target: 'measured_on' }];
  }, 'pages/weight.json', /types must match/],
  ['pivot without row field', p => {
    p.blocks[2].summary = { calculation: 'Count', across: 'measured_on' };
  }, 'pages/weight.json', /distinct/],
  ['pivot using an unselected field', p => {
    p.blocks[2].summary = { calculation: 'Count', group: 'measured_on', across: 'id' };
  }, 'pages/weight.json', /nontechnical/],
  ['summary on a date measure', p => {
    p.blocks[2].summary = { calculation: 'Average', measure: 'measured_on' };
  }, 'pages/weight.json', /numeric measure/],
  ['calendar without a date', p => {
    p.blocks[2].display = { layout: 'calendar' };
  }, 'pages/weight.json', /missing start/],
  ['heatmap with a numeric date', p => {
    p.blocks[2].display = { layout: 'heatmap', start: 'weight_kg' };
  }, 'pages/weight.json', /date or timestamp/],
  ['timeline with identical bounds', p => {
    p.blocks[2].display = { layout: 'timeline', start: 'measured_on', end: 'measured_on' };
  }, 'pages/weight.json', /unique/],
  ['board without a lane', p => {
    p.blocks[2].display = { layout: 'board' };
  }, 'pages/weight.json', /missing lane/],
  ['unselected gallery title', p => {
    p.blocks[2].display = { layout: 'gallery', cardTitle: 'missing' };
  }, 'pages/weight.json', /nontechnical/],
  ['unknown block kind', p => { p.blocks[0].type = 'html'; }, 'pages/weight.json', /type/],
]) {
  test('config rejects ' + name, async t => {
    const { dir } = await copyConfig(t);
    const path = join(dir, file);
    const value = JSON.parse(await readFile(path, 'utf8'));
    mutate(value);
    await writeFile(path, JSON.stringify(value));
    await assert.rejects(loadConfig(dir), expected);
  });
}

test('duplicate escaped keys and symlinked page escaping the root fail closed', async t => {
  const { temp, dir } = await copyConfig(t);
  const page = join(dir, 'pages', 'weight.json');
  const raw = await readFile(page, 'utf8');
  await writeFile(page, raw.replace('"id":', '"\\u0069d":"extra","id":'));
  await assert.rejects(loadConfig(dir), /duplicate property id/);
  await unlink(page);
  const outside = join(temp, 'elsewhere.json');
  await writeFile(outside, raw);
  await symlink(outside, page);
  await assert.rejects(loadConfig(dir), /inside the configuration/);
});

test('editable sources require a separate immutable UUID version and never let clients write their identity', async t => {
  const { dir } = await copyConfig(t);
  const path = join(dir, 'atlas.json');
  const config = JSON.parse(await readFile(path, 'utf8'));
  const source = config.sources[0];
  source.permissions.push('update', 'delete');
  await writeFile(path, JSON.stringify(config));
  await assert.rejects(loadConfig(dir), /versionField/);
  source.versionField = 'id';
  await writeFile(path, JSON.stringify(config));
  await assert.rejects(loadConfig(dir), /separate/);
  source.versionField = 'row_version';
  source.fields.row_version = 'uuid';
  source.writable.push('id');
  await writeFile(path, JSON.stringify(config));
  await assert.rejects(loadConfig(dir), /identity fields/);
  source.writable.pop();
  await writeFile(path, JSON.stringify(config));
  assert.equal(publicManifest(await loadConfig(dir), 'demo').sources[0].versionField, 'row_version');
});

test('range filter accepts valid civil dates and offset-aware microsecond timestamp windows', async t => {
  const { dir } = await copyConfig(t);
  const path = join(dir, 'atlas.json');
  const config = JSON.parse(await readFile(path, 'utf8'));
  config.views[0].filters = [{ field: 'measured_on', op: 'range', from: '2024-02-29', until: '2024-03-01' }];
  config.views.find(v => v.id === 'work-today').filters = [{ field: 'due_at', op: 'range', from: '2026-02-01T00:00:00.000012Z', until: '2026-01-31T19:00:00.000013-05:00' }];
  await writeFile(path, JSON.stringify(config));
  await loadConfig(dir);
});

test('text line axes require a declared parser and a complete view', async t => {
  const {dir} = await copyConfig(t);
  const pagePath = join(dir, 'pages/weight.json');
  const configPath = join(dir, 'atlas.json');
  const page = JSON.parse(await readFile(pagePath,'utf8'));
  const config = JSON.parse(await readFile(configPath,'utf8'));
  const line = page.blocks[0];
  line.dateFormat = 'iso-or-english-month';
  await writeFile(pagePath,JSON.stringify(page));
  await assert.rejects(loadConfig(dir), /expected.*text/);
  config.sources[0].fields.measured_on = 'text';
  await writeFile(configPath,JSON.stringify(config));
  const mapped = await loadConfig(dir);
  assert.equal(publicManifest(mapped,'demo').pages[0].blocks[0].dateFormat,line.dateFormat);
  const view = config.views.find(v => v.id === line.view);
  view.limit = 5;
  await writeFile(configPath,JSON.stringify(config));
  await assert.rejects(loadConfig(dir), /without a row limit/);
  delete view.limit;
  await writeFile(configPath,JSON.stringify(config));
  line.dateFormat='auto';
  await writeFile(pagePath,JSON.stringify(page));
  await assert.rejects(loadConfig(dir), /iso-or-english-month/);
  delete line.dateFormat;
  await writeFile(pagePath,JSON.stringify(page));
  await assert.rejects(loadConfig(dir), /date, timestamp/);
});

test('unkeyed sources accept only read-only permissions; literal hyphens never enable query expressions', async t => {
  const {dir} = await copyConfig(t);
  const file = join(dir, 'atlas.json');
  const config = JSON.parse(await readFile(file, 'utf8'));
  const imported = {id:'imports', schema:'public', relation:'Archive-cards', fields:{'Last Check-In':'date'}, identity:[], writable:[], permissions:['read']};
  config.sources.push(imported);
  config.views.push({id:'imports', source:'imports', select:['Last Check-In'], order:[]});
  await writeFile(file, JSON.stringify(config));
  assert.deepEqual((await loadConfig(dir)).sources.at(-1).identity, []);
  for (const operation of ['create','update','delete']) {
    imported.permissions = ['read', operation];
    await writeFile(file, JSON.stringify(config));
    await assert.rejects(loadConfig(dir), /identity/);
  }
  imported.permissions = ['read'];
  for (const expression of ['metadata->owner','relation.field','label,secret','name::text']) {
    imported.fields[expression] = 'text';
    await writeFile(file, JSON.stringify(config));
    await assert.rejects(loadConfig(dir), /invalid identifier/);
    delete imported.fields[expression];
  }
});

test('database and capture layouts accept dedicated tables and forms', async t => {
  const {dir}=await copyConfig(t);
  const file=join(dir,'pages/weight.json');
  const page=JSON.parse(await readFile(file,'utf8'));
  for(const [layout,type] of [['database','table'],['capture','form']]){
    await writeFile(file,JSON.stringify({...page,layout,blocks:page.blocks.filter(block=>block.type===type)}));
    const config=await loadConfig(dir);
    assert.equal(config.pages.find(item=>item.id==='weight').layout,layout);
  }
});
