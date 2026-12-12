import { test as base, expect } from '@playwright/test';
import { layoutOf } from '../../src/server/navigation.mjs';
import { privateWorkspace } from '../helpers/private-workspace.mjs';

const test = base.extend({
  directory: [undefined, { option: true }],
  workspace: async ({ page, baseURL, directory }, use) => {
    const workspace = await privateWorkspace(baseURL, directory);
    // Route every request, including navigation and the built assets, to a
    // fresh Node instance. No external account or saved browser state is used.
    await page.route('**/*', async route => {
      const req = route.request();
      const response = await workspace.request(req.url(), {
        method: req.method(), headers: req.headers(), body: req.postData(),
      });
      await route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: response.body ? Buffer.from(await response.arrayBuffer()) : undefined,
      });
    });
    await use(workspace);
  },
});

test.use({ baseURL: 'https://atlas.test', locale: 'en-US' });

async function signIn(page, email = 'owner@example.invalid', password = 'fixture-only') {
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('protected views reject invalid sessions and the login form rejects a non-owner', async ({ page, workspace }) => {
  for (const path of ['/api/manifest', '/api/views/weights/rows', '/api/modules/database-map']) {
    for (const [token, status] of [['', 401], ['expired', 401], ['guest', 403]]) {
      const headers = token ? { Authorization: 'Bearer ' + token } : {};
      expect((await workspace.request(path, { headers })).status).toBe(status);
    }
  }
  await page.goto('/pages/weight');
  await signIn(page, 'owner@example.invalid', 'incorrect');
  await expect(page.getByRole('alert')).toContainText('Sign-in failed');
  await signIn(page, 'guest@example.invalid');
  await expect(page.getByRole('alert')).toContainText('does not own');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sign in to Atlas' })).toBeVisible();
  expect(workspace.state.reads).toHaveLength(0);
});

test('read-only Weight charts the full history, switches ranges and pages through records', async ({ page, workspace }) => {
  await page.goto('/pages/weight');
  await signIn(page);
  const chart = page.getByRole('img', { name: /^Weight over time/ });
  const history = page.getByRole('table', { name: 'Weight' });
  await expect(chart).toHaveAccessibleName('Weight over time from Aug 1, 2025 to Dec 11, 2026');
  await expect(page.locator('.chart-summary strong')).toHaveText('162.25');
  expect(workspace.state.reads).toContainEqual({ offset: 100, limit: 100 });
  for (const [range, start] of [['30D', 'Nov 12, 2026'], ['90D', 'Sep 13, 2026'], ['All', 'Aug 1, 2025']]) {
    await page.getByRole('button', { name: range, exact: true }).click();
    await expect(chart).toHaveAccessibleName('Weight over time from ' + start + ' to Dec 11, 2026');
  }
  await expect(history.locator('tbody tr')).toHaveCount(25);
  await page.getByRole('button', { name: 'Next page of Weight' }).click();
  await expect(page.getByText('Rows 26–50', { exact: true })).toBeVisible();
  await expect(history.getByRole('cell', { name: '2026-11-17', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Previous page of Weight' }).click();
  await expect(history.getByRole('cell', { name: 'December 11, 2026', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Save|Edit|Delete) record$/ })).toHaveCount(0);
  const write = await workspace.request('/api/sources/weights/rows', {
    method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ record: { Date: '2026-12-12', Weight: 150 } }),
  });
  expect(write.status).toBe(403);
});

test('owner survives reload, sees the schema snapshot and signs out', async ({ page, workspace }) => {
  await page.goto('/');
  await signIn(page);
  await expect(page.getByRole('table', { name: 'Weight' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('img', { name: /^Weight over time/ })).toBeVisible();
  await page.getByRole('link', { name: 'Database Map' }).click();
  await expect(page.getByText(/Schema snapshot/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'public.Weight' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByLabel('Email')).toBeVisible();
  expect(workspace.state.logouts).toBe(1);
  await page.reload();
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
});

test('parallel chart and table reads share a token refresh, then clear expired access', async ({ page, workspace }) => {
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await page.goto('/pages/weight');
  await signIn(page);
  const history = page.getByRole('table', { name: 'Weight' });
  const chart = page.getByRole('img', { name: /^Weight over time/ });
  await expect(history).toBeVisible();
  await expect(chart).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-12-12T13:00:00Z'));
  const refresh = page.getByRole('button', { name: 'Refresh', exact: true });
  await refresh.click();
  await expect.poll(() => workspace.state.refreshes).toBe(1);
  await expect(history).toBeVisible();
  await expect(chart).toBeVisible();
  expect(workspace.state.refreshes).toBe(1);
  workspace.state.expired = true;
  await refresh.click();
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect(history).toHaveCount(0);
  await expect(chart).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});

test.describe('configured workspace', () => {
  test.use({ directory: process.env.ATLAS_TEST_CONFIG_DIR });

  test('all configured pages and sections render with synthetic data', async ({ page, workspace }) => {
    await page.goto('/');
    await signIn(page);
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    for (const screen of workspace.config.pages) {
      await test.step(screen.id, async () => {
        await page.goto('/pages/' + screen.id);
        await expect(page.getByRole('heading', { level: 1, name: screen.title, exact: true })).toBeVisible();
        for (const block of screen.blocks) {
          if (layoutOf(screen) === 'capture') {
            await page.getByRole('button', { name: block.title, exact: true }).click();
          } else if (layoutOf(screen) !== 'dashboard') {
            await page.getByRole('combobox', { name: /section/i }).selectOption(block.id);
          }
          const panel = page.locator('section').filter({
            has: page.getByRole('heading', { level: 2, name: block.title, exact: true }),
          });
          const target = { table: 'tbody td', form: 'form', line: 'svg[role=img]', breakdown: 'dl' }[block.type];
          await expect(panel.locator(target).first()).toBeVisible();
        }
        await expect(page.getByRole('alert')).toHaveCount(0);
      });
    }
  });
});
