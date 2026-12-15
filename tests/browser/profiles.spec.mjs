import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { createApp } from '../../src/server/main.mjs';

const profiles = ['finance', 'fitness', 'projects', 'crm', 'media', 'habits', 'operations', 'knowledge'];

for (const [i, name] of profiles.entries()) {
  test(name + ' opens every page, filters, captures a note and shows the saved row', async ({ page }) => {
    const dir = 'examples/' + name;
    const app = await createApp({ ATLAS_MODE: 'demo', ATLAS_CONFIG_DIR: dir });
    const server = createServer(app).listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const base = 'http://127.0.0.1:' + server.address().port;
      const width = [390, 820, 1440][i % 3];
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: i % 2 ? 'dark' : 'light' });
      const seed = JSON.parse(await readFile(dir + '/seed.json', 'utf8'));
      const config = JSON.parse(await readFile(dir + '/atlas.json', 'utf8'));
      const notes = config.sources[2].id;
      await page.goto(base);
      await expect(page.locator('.metric-value')).toHaveCount(3);
      const check = async () => {
        await expect(page.getByText('Loading records…', { exact: true })).toHaveCount(0);
        await expect(page.getByRole('alert')).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        expect(errors).toEqual([]);
      };
      await check();
      const filter = page.locator('.dashboard-filter select');
      await filter.selectOption({ index: 1 });
      await expect(page.locator('.dashboard-filter button')).toBeEnabled();
      await page.goto(base + '/pages/review');
      await expect(page.locator('.group-summary')).toContainText('All loaded matches');
      await expect(page.locator('.activity time').first()).toBeVisible();
      await check();
      await page.goto(base + '/pages/capture');
      const form = page.locator('.entry-form');
      await expect(form).toBeVisible();
      await page.goto(base + '/pages/capture?section=' + notes);
      const fixture = seed[notes][0];
      const title = 'Sample note for ' + name;
      for (const field of config.sources[2].writable.filter(key => key !== 'noted_on')) {
        await form.locator('[name="' + field + '"]').fill(field === 'title' ? title : fixture[field]);
      }
      await form.locator('[name="noted_on"]').fill('2099-01-01');
      await form.getByRole('button', { name: 'Save record' }).click();
      await expect(page.getByText('Record saved.', { exact: true })).toBeVisible();
      await check();
      await page.goto(base + '/pages/tables?section=' + notes);
      await expect(page.locator('.table-panel')).toContainText(title);
      await check();
      await page.goto(base + '/pages/review');
      await expect(page.locator('.activity li > button').first()).toHaveText(title);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
}
