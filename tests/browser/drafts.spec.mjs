import { test, expect } from '@playwright/test';

test.use({ baseURL: 'http://127.0.0.1:48139' });

test('a capture draft follows the matching form and a lost receipt cannot cause a repeat submit', async ({ page }) => {
  let attempts = 0;
  await page.route('**/api/sources/morning-notes/rows', async route => {
    attempts++;
    await route.fetch();
    await route.abort();
  });
  await page.goto('/pages/capture?section=morning-planning.note');
  const priority = page.getByLabel('Priority', { exact: true });
  const note = 'Review synthetic prints after receipt loss';
  await priority.fill(note);
  await page.getByRole('link', { name: 'Morning planning', exact: true }).click();
  await expect(priority).toHaveValue(note);
  const save = page.getByRole('button', { name: 'Save record' });
  await save.click();
  await expect(page.getByRole('alert')).toContainText('Save could not be confirmed');
  await expect(save).toBeDisabled();
  await expect(priority).toHaveValue(note);
  await expect(page.getByRole('cell', { name: note, exact: true })).toHaveCount(1);
  await page.getByRole('link', { name: 'Capture', exact: true }).click();
  await page.getByRole('button', { name: 'Write a morning note' }).click();
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: /Already saved/ }).click();
  await expect(priority).toHaveValue('');
  await expect(save).toBeEnabled();
  expect(attempts).toBe(1);
});

test('a mismatched success response keeps the draft until acknowledged and reload removes it', async ({ page }) => {
  await page.route('**/api/sources/morning-notes/rows', route => route.fulfill({ status: 201, json: { row: {} } }));
  await page.goto('/pages/morning-planning');
  const priority = page.getByLabel('Priority', { exact: true });
  await priority.fill('Do not persist this synthetic draft');
  await priority.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Save could not be confirmed');
  await page.getByRole('button', { name: /resume editing/ }).click();
  await expect(priority).toBeEnabled();
  await expect(priority).toHaveValue('Do not persist this synthetic draft');
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain('synthetic draft');
  await page.reload();
  await expect(priority).toHaveValue('');
});
