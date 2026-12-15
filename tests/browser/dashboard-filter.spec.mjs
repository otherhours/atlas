import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.use({ baseURL: 'http://127.0.0.1:48140', locale: 'en-US' });

test('a shared read filters only ledger blocks and carries through to downloaded CSV', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let reads = 0;
  page.on('request', request => { if (request.url().includes('/api/views/ledger/rows')) reads++; });
  await page.goto('/pages/finance');
  const toolbar = page.getByRole('group', { name: 'Dashboard filters' });
  const toggle = page.getByRole('button', { name: 'Filter dashboard by Production' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(toolbar).toContainText('2 of 15 records');
  const ledger = page.locator('.table-panel').last();
  await expect(ledger.locator('.record-count')).toHaveText('2 of 15');
  await expect(page.getByRole('region', { name: 'Net activity' })).toContainText('-87');
  await expect(page.getByRole('region', { name: 'Available funds' })).toContainText('465.5');
  await expect(page.locator('.scatter-point')).toHaveCount(2);
  await toolbar.getByLabel('Posted on from').fill('2026-01-14');
  await toolbar.getByLabel('Through').fill('2026-01-14');
  await expect(toolbar).toContainText('1 of 15 records');
  await ledger.getByRole('button', { name: 'Views', exact: true }).click();
  const pending = page.waitForEvent('download');
  await ledger.getByRole('button', { name: 'Export CSV (1)' }).click();
  const csv = await readFile(await (await pending).path(), 'utf8');
  expect(csv.trim().split('\r\n')).toHaveLength(2);
  expect(csv).toContain('Prototype setup charge');
  await toolbar.getByLabel('Through').fill('2026-01-13');
  await expect(toolbar.getByRole('status')).toContainText('End date must');
  await expect(page.locator('.scatter-point')).toHaveCount(0);
  await toolbar.getByRole('button', { name: 'Clear dashboard filters' }).click();
  await expect(page.locator('.scatter-point')).toHaveCount(15);
  expect(reads).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await toggle.click();
  await page.reload();
  await expect(toolbar).toContainText('15 of 15 records');
});

test('exact categories match across pages and disclose original loaded scope', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/views/ledger/rows*', route => {
    const offset = Number(new URL(route.request().url()).searchParams.get('offset'));
    calls++;
    const rows = Array.from({ length: 100 }, (_, i) => ({
      description: 'Entry ' + (offset + i), amount_usd: 1, posted_on: '2026-01-14',
      category: offset + i === 4999 ? 'Sales' : i ? 'sales' : null,
    }));
    return route.fulfill({ json: { rows, hasMore: true } });
  });
  await page.goto('/pages/finance');
  const toolbar = page.getByRole('group', { name: 'Dashboard filters' });
  await toolbar.getByRole('combobox').selectOption({ label: 'Sales' });
  await expect(toolbar).toContainText('1 of 5,000 loaded · partial');
  await expect(page.locator('.table-panel').last()).toContainText('Entry 4999');
  await expect(page.getByRole('region', { name: 'Net activity' })).toContainText('Partial result from 5,000 loaded records');
  await toolbar.getByRole('combobox').selectOption({ label: 'Uncategorized' });
  await expect(toolbar).toContainText('50 of 5,000 loaded · partial');
  expect(calls).toBe(50);
});

test('revision recovery fetches the original server page after dashboard filtering', async ({ page }) => {
  await page.route('**/api/manifest', async route => {
    const response = await route.fetch();
    const json = await response.json();
    Object.assign(json.pages.find(p => p.id === 'finance'), {
      blocks: [{ type: 'table', title: 'Contacts', view: 'collaborators', id: 'people' }],
      dashboardFilter: { view: 'collaborators', category: 'discipline' },
    });
    await route.fulfill({ response, json });
  });
  const rows = Array.from({ length: 31 }, (_, i) => ({
    contact_name: 'Person ' + i, discipline: i === 30 ? 'Woodcut' : 'Print', last_contact: '2026-01-01',
    id: '882a752c-d9a9-5236-9b98-' + String(i).padStart(12, '0'),
    version_id: '3f4307e1-a4fe-55cd-b72d-0b7250876dcf',
  }));
  const offsets = [];
  await page.route('**/api/views/collaborators/rows*', route => {
    const params = new URL(route.request().url()).searchParams;
    const offset = Number(params.get('offset'));
    offsets.push(offset);
    return route.fulfill({ json: { rows: rows.slice(offset, offset + Number(params.get('limit'))), hasMore: false } });
  });
  await page.route('**/api/sources/collaborators/rows', route => route.fulfill({ status: 409, json: { error: 'Changed' } }));
  await page.goto('/pages/finance');
  await page.getByRole('combobox', { name: 'Discipline' }).selectOption({ label: 'Woodcut' });
  await page.locator('td[data-field="Discipline"]').press('F2');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Discipline').fill('Engraving');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await dialog.getByRole('button', { name: 'Refresh record' }).click();
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeEnabled();
  expect(offsets).toEqual([0, 25]);
});
