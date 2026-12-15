import { test, expect } from '@playwright/test';

test('search, grouping and export agree at the 5,000-row cap', async ({ page }) => {
  const offsets = [];
  await page.route('**/api/views/spending/rows*', route => {
    const params = new URL(route.request().url()).searchParams;
    const offset = Number(params.get('offset'));
    const limit = Number(params.get('limit'));
    if (limit === 100) offsets.push(offset);
    const rows = Array.from({ length: limit }, (_, i) => ({
      posted_on: '2026-01-13',
      description: 'Sample ' + (offset + i),
      category: 'Group ' + (i % 24),
      amount_usd: offset + i,
    }));
    return route.fulfill({ json: { rows, hasMore: true } });
  });
  await page.goto('http://127.0.0.1:48139/pages/tables?section=spending');
  const button = name => page.getByRole('button', { name, exact: true });
  const select = name => page.getByRole('combobox', { name, exact: true });
  await button('Filter').click();
  await select('Scope').selectOption('all');
  const count = page.locator('.record-count');
  await expect(count).toHaveText('5000 of 5000 loaded · partial');
  expect(offsets).toEqual(Array.from({ length: 50 }, (_, i) => i * 100));
  const search = page.getByRole('searchbox', { name: /Search Transactions/ });
  await search.fill('Sample 4999');
  await expect(count).toHaveText('1 of 5000 loaded · partial');
  await search.fill('Group 14');
  await expect(count).toHaveText('200 of 5000 loaded · partial');
  await button('Columns').click();
  await select('Calculate').selectOption('Count');
  await select('Group by').selectOption('category');
  const summary = page.getByRole('region', { name: 'Calculation results' });
  await expect(summary).toContainText('Partial results');
  await expect(summary.locator('dd')).toHaveText('200');
  await button('Views').click();
  await expect(button('Export CSV (200)')).toBeVisible();
  await expect(page.getByText(/Partial results, loaded matches only/)).toBeVisible();
  expect(offsets).toHaveLength(50);
});
