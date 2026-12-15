import { test, expect } from '@playwright/test';

test.use({ baseURL: 'http://127.0.0.1:48140', locale: 'en-US' });

test('notes link to pages and feed entries open their original records on phones', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/pages/logs');
  const note = page.getByRole('region', { name: 'Winter print run' });
  await expect(note.locator('li')).toHaveCount(3);
  const feed = page.getByRole('region', { name: 'Studio activity' });
  await expect(feed.locator('strong')).toHaveText('green cover');
  await expect(feed.locator('em')).toHaveText(['90 gsm', '120 gsm']);
  const proof = feed.getByRole('button', { name: 'Proofing session' });
  await proof.click();
  await expect(page.getByRole('dialog')).toContainText('Proofing session');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('dialog')).toContainText('Paper delivery');
  await page.keyboard.press('Escape');
  await expect(proof).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await note.getByRole('link', { name: 'studio contacts' }).click();
  await expect(page).toHaveURL(/pages\/people$/);
  await expect(page.getByText('Studio contacts', { exact: false }).first()).toBeVisible();
});

test('feed sorts, expands and renders untrusted text without loading resources', async ({ page }) => {
  const rows = Array.from({ length: 7 }, (_, i) => ({
    held_on: i ? '2026-02-0' + i : null, event: 'Entry ' + i,
    outcome: '<img src="/never.png"> ![img](/never.png) [bad](javascript:alert) **OK**',
  }));
  const requested = [];
  page.on('request', request => { if (request.url().includes('never.png')) requested.push(request.url()); });
  await page.route('**/api/views/milestones/rows*', route => route.fulfill({ json: { rows, hasMore: false } }));
  await page.goto('/pages/logs');
  const feed = page.locator('.activity');
  await expect(feed.locator('li > button')).toHaveText(['Entry 6', 'Entry 5', 'Entry 4', 'Entry 3', 'Entry 2']);
  await expect(feed).toContainText('Excluded 1');
  await feed.getByRole('button', { name: /Show more/ }).click();
  await expect(feed.locator('li > button').last()).toHaveText('Entry 1');
  await expect(feed.locator('strong')).toHaveCount(6);
  await expect(feed.locator('img, a')).toHaveCount(0);
  expect(requested).toEqual([]);
});

test('local links in notes and activity preserve drafts and uncertain saves', async ({ page }) => {
  await page.route('**/api/views/milestones/rows*', route => route.fulfill({ json: {
    rows: [{ held_on: '2026-02-01', event: 'Review', outcome: '[Open weight](/pages/weight)' }],
    hasMore: false,
  } }));
  let writes = 0;
  await page.route('**/api/sources/weights/rows', route => {
    writes++;
    return route.abort();
  });
  await page.goto('/pages/weight');
  const weight = page.locator('input[name="weight_kg"]');
  const logs = page.getByRole('link', { name: 'Logs', exact: true });
  await weight.fill('71.8');
  await logs.click();
  await page.getByRole('link', { name: 'studio contacts' }).click();
  await expect(page).toHaveURL(/pages\/people$/);
  await page.getByRole('link', { name: 'Weight', exact: true }).click();
  await expect(weight).toHaveValue('71.8');

  const save = page.getByRole('button', { name: 'Save record' });
  await save.click();
  await expect(page.getByRole('alert')).toContainText('Save could not be confirmed');
  await logs.click();
  await page.getByRole('link', { name: 'Open weight' }).click();
  await expect(weight).toHaveValue('71.8');
  await expect(save).toBeDisabled();
  await expect(page.getByRole('button', { name: /resume editing/ })).toBeVisible();
  expect(writes).toBe(1);
});
