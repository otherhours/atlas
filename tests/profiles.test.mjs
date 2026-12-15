import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadConfig } from '../src/server/config.mjs';
import { createDemoAdapter } from '../src/server/demo.mjs';
import { alignFixtureDates } from '../src/server/seed-dates.mjs';

for (const name of ['finance', 'fitness', 'projects', 'crm', 'media', 'habits', 'operations', 'knowledge']) {
  test(name + ' has consistent linked records, recent history and guarded demo revisions', async () => {
    const dir = 'examples/' + name;
    const config = await loadConfig(dir);
    const read = async file => JSON.parse(await readFile(dir + '/' + file + '.json', 'utf8'));
    const seed = alignFixtureDates(await read('seed'), config, await read('seed-anchor'), new Date('2028-02-29T18:00:00Z'));
    const adapter = createDemoAdapter(config, seed);
    const tables = config.pages.find(page => page.id === 'tables');
    const home = config.pages.find(page => page.id === config.home);
    const view = id => config.views.find(v => v.id === id);
    for (const block of tables.blocks) {
      const records = seed[view(block.view).source];
      assert.ok(records.length >= 3);
      assert.ok(block.related.length);
      for (const link of block.related) {
        const references = new Set(seed[view(link.view).source].map(row => row[link.target]));
        for (const row of records) assert.ok(references.has(row[link.field]), link.title + ' missing ' + row[link.field]);
      }
    }
    const { rows } = await adapter.rows(view(home.dashboardFilter.view), { offset: 0, limit: 100 });
    const dates = rows.map(row => row[home.dashboardFilter.date]).sort();
    assert.ok(rows.length >= 30);
    assert.ok(dates[0] < '2028-02-01');
    assert.ok(dates.at(-1) >= '2028-02-29');
    for (const block of config.pages.find(page => page.id === 'capture').blocks) {
      const source = config.sources.find(s => s.id === block.source);
      assert.equal(source.versionField, 'revision');
      assert.ok(source.permissions.includes('update'));
      const record = Object.fromEntries(block.fields.map(field => [field, seed[source.id][0][field]]));
      const { row: added } = await adapter.create(source, record);
      assert.ok(added.revision && added.id);
      assert.notEqual(added.revision, seed[source.id][0].revision);
    }
  });
}
