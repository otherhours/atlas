import { expect, test } from '@playwright/test';

test.use({ baseURL: 'http://127.0.0.1:48140', locale: 'en-US' });

test('phone charts show proportional funds, aligned signed bars and source records', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/pages/finance');
  const funds = page.getByRole('region', { name: 'Funds by account' });
  await expect(funds.locator('.share-ring')).toContainText('465.5');
  await expect(funds).toContainText('73.1%');
  await funds.getByRole('button', { name: 'Print fund' }).click();
  await expect(page.getByRole('dialog')).toContainText('340.5');
  await page.keyboard.press('Escape');
  const bars = page.getByRole('region', { name: 'Net by category' });
  await expect(bars.locator('.bar-track.diverging')).toHaveCount(5);
  const widths = await bars.locator('.bar-track').evaluateAll(nodes => nodes.map(n => n.offsetWidth));
  expect(new Set(widths).size).toBe(1);
  const category = bars.getByRole('button', { name: 'Production', exact: true });
  await category.click();
  await expect(page.getByRole('dialog')).toContainText('Prototype setup charge');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('dialog')).toContainText('Press maintenance');
  await page.keyboard.press('Escape');
  await expect(category).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('area baseline passes through signed values and scatter opens the chosen record', async ({ page }) => {
  await page.goto('/pages/finance');
  const plot = page.locator('.plot');
  const origin = await plot.locator('.area-zero').evaluate(el => el.getBBox().y);
  const box = await plot.locator('.series-line').evaluate(el => ({ y: el.getBBox().y, height: el.getBBox().height }));
  expect(origin).toBeGreaterThan(box.y);
  expect(origin).toBeLessThan(box.y + box.height);
  await plot.press('ArrowLeft');
  await expect(plot.locator('.plot-caption')).toContainText('-18.6');
  const scatter = page.locator('.scatter-plot');
  await scatter.press('End');
  await expect(page.locator('.scatter-inspection')).toContainText('Winter market sales');
  await scatter.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('Winter market sales');
  await page.keyboard.press('Escape');
  await expect(scatter).toBeFocused();
  await scatter.locator('.scatter-point').nth(2).click({ force: true });
  await expect(page.getByRole('dialog')).toContainText('Consignment payment');
});

for (const amounts of [[-1, 8], [0, 0], [1, 2, 3, 4, 5, 6, 7]]) {
  test('donut falls back to bars for ' + amounts.join(', '), async ({ page }) => {
    await page.route('**/api/views/reserves/rows*', route => route.fulfill({ json: {
      rows: amounts.map((balance_usd, i) => ({ balance_usd, account: 'Fund ' + i })), hasMore: false,
    } }));
    await page.goto('/pages/finance');
    const panel = page.getByRole('region', { name: 'Funds by account' });
    await expect(panel).toContainText('Showing bars');
    await expect(panel.locator('.share-ring')).toHaveCount(0);
    await expect(panel.locator('.bar-track')).toHaveCount(amounts.length);
  });
}
