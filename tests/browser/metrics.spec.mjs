import { expect, test } from '@playwright/test';

test.use({ baseURL: 'http://127.0.0.1:48140', locale: 'en-US' });

test('Studio metrics show progress, signed totals, keyboard trends and source records', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/pages/finance');
  const region = name => page.getByRole('region', { name, exact: true });
  const cash = region('Available funds');
  await expect(cash).toContainText('465.5');
  await expect(cash.getByRole('progressbar')).toHaveAttribute('max', '600');
  await expect(cash).toContainText('77.6% of target 600 USD');
  const activity = region('Net activity');
  await expect(activity.locator('.metric-value')).toContainText('235.15');
  await expect(region('Last transaction').locator('.metric-value')).toContainText('-42');
  const trend = activity.getByRole('group', { name: /Daily values/ });
  await trend.focus();
  await expect(trend).toContainText('Jan 14, 2026 · -42');
  await trend.press('ArrowLeft');
  await expect(trend).toContainText('Jan 12, 2026 · -18.6');
  await trend.press('ArrowLeft');
  await expect(trend).toContainText('Jan 9, 2026 · 76.5');
  const inspect = activity.getByRole('button', { name: 'Inspect 15 records' });
  await inspect.click();
  await expect(page.getByRole('dialog')).toContainText('Prototype setup charge');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('dialog')).toContainText('Paper sampler');
  await page.keyboard.press('Escape');
  await expect(inspect).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('partial KPIs disclose the cap, omit invalid data and keep true over-target values', async ({ page }) => {
  await page.route('**/api/views/reserves/rows*', route => {
    const offset = Number(new URL(route.request().url()).searchParams.get('offset'));
    const rows = Array.from({ length: 100 }, (_, i) => ({ balance_usd: i + offset ? 1 : null }));
    return route.fulfill({ json: { rows, hasMore: true } });
  });
  await page.goto('/pages/finance');
  const cash = page.getByRole('region', { name: 'Available funds' });
  await expect(cash).toContainText('Partial result from 5,000 loaded records');
  await expect(cash).toContainText('Excluded 1 record');
  await expect(cash).toContainText('833.2% of target');
  await expect(cash.getByRole('progressbar')).toHaveAttribute('value', '600');
});
