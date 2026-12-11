import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = async relative => JSON.parse(await readFile(new URL(relative, root), 'utf8'));

function assertObjectProperties(instance, schema) {
  assert.equal(schema.additionalProperties, false);
  for (const key of Object.keys(instance)) assert.ok(Object.hasOwn(schema.properties, key), 'Undocumented property: ' + key);
  for (const key of schema.required) assert.ok(Object.hasOwn(instance, key), 'Missing required property: ' + key);
}

function checkRefs(value, defs) {
  if (!value || typeof value !== 'object') return;
  if (value.$ref) {
    assert.match(value.$ref, /^#\/\$defs\/[A-Za-z]+$/);
    assert.ok(Object.hasOwn(defs, value.$ref.split('/').at(-1)), 'Unknown schema definition: ' + value.$ref);
  }
  for (const item of Object.values(value)) checkRefs(item, defs);
}

test('operator schemas resolve their references and describe every shipped config and page property', async () => {
  const catalog = await read('schema/atlas.schema.json');
  const page = await read('schema/page.schema.json');
  for (const schema of [catalog, page]) {
    assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
    checkRefs(schema, schema.$defs);
  }
  const profiles = await readdir(new URL('examples/', root), { withFileTypes: true });
  for (const entry of profiles.filter(e => e.isDirectory())) {
    const prefix = 'examples/' + entry.name + '/';
    const config = await read(prefix + 'atlas.json');
    assertObjectProperties(config, catalog);
    for (const source of config.sources) assertObjectProperties(source, catalog.$defs.source);
    for (const view of config.views) {
      assertObjectProperties(view, catalog.$defs.view);
      for (const filter of view.filters ?? []) assertObjectProperties(filter, catalog.$defs[filter.op + 'Filter']);
    }
    for (const slug of config.pages) {
      const definition = await read(prefix + 'pages/' + slug + '.json');
      assertObjectProperties(definition, page);
      for (const block of definition.blocks) assertObjectProperties(block, page.$defs[block.type]);
    }
  }
});
