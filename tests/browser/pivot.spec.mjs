import { test, expect } from '@playwright/test';

test('pivot totals, inspection, search, saved views and column hiding agree on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:48139/pages/tables?section=spending');
  const button = name => page.getByRole('button', { name, exact: true });
  const select = name => page.getByRole('combobox', { name, exact: true });
  await button('Columns').click();
  await select('Calculate').selectOption('Sum');
  await select('Group by').selectOption('category');
  await select('Pivot columns').selectOption('posted_on');
  const table = page.getByRole('table', { name: 'Sum · Amount (USD) by Category and Posted on' });
  const total = table.locator('tfoot td').first();
  await expect(total).toHaveText('62.7');
  await expect(table.locator('tbody td').first()).toHaveText('-30.6');
  const cell = table.getByRole('button', { name: /Materials .* -18.75/ });
  await cell.click();
  await expect(page.getByRole('dialog')).toContainText('Uncoated sample sheets');
  await page.keyboard.press('Escape');
  await expect(cell).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('searchbox', { name: /Search Transactions/ }).fill('sample');
  await expect(total).toHaveText('-34.95');
  await button('Views').click();
  await page.getByLabel('View name').fill('Expense pivot');
  await button('Save view').click();
  await button('Default view').click();
  await expect(table).toHaveCount(0);
  await button('Expense pivot').click();
  await expect(total).toHaveText('-34.95');
  await button('Columns').click();
  await page.getByRole('checkbox', { name: 'Posted on' }).uncheck();
  await expect(table).toHaveCount(0);
  await expect(page.locator('.group-summary dd')).toHaveCount(2);
});

test('pivot pagination preserves totals and exposes the remaining intersections', async ({ page }) => {
  const rows = Array.from({ length: 15 }, (_, i) => ({
    posted_on: '2026-01-01', description: 'Entry ' + i, category: 'Group ' + i, amount_usd: i,
  }));
  await page.route('**/api/views/spending/rows*', route => route.fulfill({ json: { rows, hasMore: false } }));
  await page.goto('http://127.0.0.1:48139/pages/tables?section=spending');
  await page.getByRole('button', { name: 'Columns', exact: true }).click();
  const select = name => page.getByRole('combobox', { name, exact: true });
  await select('Calculate').selectOption('Count');
  await select('Group by').selectOption('category');
  await select('Pivot columns').selectOption('description');
  const pivot = page.getByRole('region', { name: 'Calculation results' });
  await expect(pivot.locator('tbody tr')).toHaveCount(12);
  await expect(pivot.locator('tfoot td').first()).toHaveText('15');
  await pivot.getByRole('button', { name: 'Next rows' }).click();
  await pivot.getByRole('button', { name: 'Next columns' }).click();
  await expect(pivot.locator('tbody tr')).toHaveCount(3);
  await expect(pivot.locator('tfoot td').first()).toHaveText('15');
  await pivot.getByRole('button', { name: /Group 14 .* Entry 14/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Entry 14');
});
