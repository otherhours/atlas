import { test, expect } from '@playwright/test';

test('a fresh instance opens Weight and accepts a direct link after refresh', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Weight', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Weight over time' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /weight/i }).first()).toBeVisible();
  await page.goto('/pages/morning-planning');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Morning planning', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Review the cover proof', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Confirm print dimensions', exact: true })).toHaveCount(0);
  await expect(page.getByRole('cell', { name: 'Use recycled stock', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Test the binding', exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Morning planning saves a note and Records displays the same row', async ({ page }) => {
  const note = 'Reserve a quiet hour for the index.';
  await page.goto('/pages/morning-planning');
  await page.getByLabel('Written on', { exact: true }).fill('2029-01-20');
  await page.getByLabel('Priority', { exact: true }).fill(note);
  const saved = page.waitForResponse(response =>
    response.url().endsWith('/api/sources/morning-notes/rows') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Save record', exact: true }).click();
  expect((await saved).ok()).toBe(true);
  await page.getByRole('link', { name: 'Records', exact: true }).first().click();
  await expect(page.getByRole('cell', { name: note, exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('cell', { name: note, exact: true })).toBeVisible();
});

test('an unavailable view leaves other blocks usable and recovers on retry', async ({ page }) => {
  await page.route('**/api/views/work-today/rows*', route => route.fulfill({
    status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Work unavailable' }),
  }), { times: 1 });
  await page.goto('/pages/morning-planning');
  await expect(page.getByRole('cell', { name: 'Use recycled stock', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Write a morning note' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Work unavailable');
  await expect(page.getByText('Review the cover proof', { exact: true })).toHaveCount(0);
  const priority = page.getByLabel('Priority', { exact: true });
  await priority.fill('Keep this draft');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('cell', { name: 'Review the cover proof', exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(priority).toHaveValue('Keep this draft');
});

test('another configuration uses the same bundle with its own fields and home page', async ({ page }) => {
  await page.goto('http://127.0.0.1:48138/');
  await expect(page.getByRole('heading', { name: 'Running', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Distance by run' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /distance/i }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Morning planning' })).toHaveCount(0);
  await page.goto('http://127.0.0.1:48138/pages/running');
  await expect(page.getByRole('heading', { name: 'Recent runs' })).toBeVisible();
});

test('phone layout exposes planning data without page-level horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/pages/morning-planning');
  await expect(page.getByRole('heading', { name: 'Morning planning', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Review the cover proof', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Write a morning note' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  await page.getByRole('button', {name: 'Open navigation'}).click();
  await page.getByRole('navigation', {name: 'Pages'}).getByRole('link', {name: 'Weight'}).click();
  await expect(page.getByRole('heading', {name: 'Weight', exact: true})).toBeVisible();
});
