import { test, expect } from '@playwright/test';

test.use({ baseURL: 'http://127.0.0.1:48139', locale: 'en-US' });

async function command(page, words) {
  await page.keyboard.press('Control+/');
  const input = page.getByRole('combobox', { name: 'Find pages and commands' });
  await expect(input).toBeFocused();
  await input.fill(words);
  await input.press('Enter');
}

test('palette handles keyboard selection, pins, recents and a persistent start page', async ({ page }) => {
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Commands' });
  await trigger.click();
  const input = page.getByRole('combobox', { name: 'Find pages and commands' });
  await input.press('ArrowDown');
  await expect(page.getByRole('option', { selected: true }).filter({ hasText: 'Capture' })).toHaveCount(1);
  await input.press('Escape');
  await expect(trigger).toBeFocused();
  await command(page, 'finance');
  await expect(page).toHaveURL(/pages\/finance$/);
  await command(page, 'pin page');
  await expect(page.getByRole('button', { name: 'Unpin page' })).toBeVisible();
  await command(page, 'set finance');
  await command(page, 'movies');
  await command(page, 'home');
  const shortcuts = page.getByRole('group', { name: 'Pinned and recent destinations' });
  await expect(shortcuts).toContainText('Pinned Finance');
  await expect(shortcuts).toContainText('Recent Movies');
  await command(page, 'clear recent');
  await expect(shortcuts).not.toContainText('Movies');
  await page.goto('/');
  await expect(page).toHaveURL(/pages\/finance$/);
  await command(page, 'restore default');
  await page.goto('/');
  await expect(page).toHaveURL(/pages\/home$/);
  await expect(shortcuts).toContainText('Pinned Finance');
  await expect(shortcuts).not.toContainText('Recent');
});

test('phone command opens the requested capture form and search stays explicit', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('button', { name: 'Commands' }).click();
  const dialog = page.getByRole('dialog', { name: 'Commands' });
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await dialog.getByRole('combobox').fill('morning note');
  await dialog.getByRole('option', { name: /Write a morning note/ }).click();
  await expect(page).toHaveURL(/pages\/capture\?section=morning-planning.note/);
  await expect(page.getByLabel('Priority', { exact: true })).toBeVisible();
  const reads = [];
  page.on('request', request => { if (request.url().includes('/api/views/')) reads.push(request.url()); });
  await command(page, 'June Vale');
  const query = page.getByRole('searchbox', { name: 'Search records' });
  await expect(query).toHaveValue('June Vale');
  expect(reads).toEqual([]);
  await query.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('June Vale');
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('June Vale');
});
