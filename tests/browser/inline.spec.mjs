import { test, expect } from '@playwright/test';

test.use({ baseURL: 'http://127.0.0.1:48139' });
const people = '/pages/tables?section=collaborators';
const endpoint = '**/api/sources/collaborators/rows';

test('F2 edits one field, restores focus and uses the new revision on the next edit', async ({ page }) => {
  const writes = [];
  await page.route(endpoint, route => {
    writes.push(route.request().postDataJSON());
    return route.continue();
  });
  await page.goto(people);
  const cell = page.locator('tbody tr').filter({ hasText: 'June Vale' }).locator('[data-field="Discipline"]');
  const input = page.getByRole('dialog').getByLabel('Discipline');
  await cell.press('F2');
  await expect(input).toBeFocused();
  const original = await input.inputValue();
  await input.fill('Discarded draft');
  await input.press('Escape');
  await expect(cell).toBeFocused();
  expect(writes).toHaveLength(0);
  for (const value of ['Typography', original]) {
    await cell.press('F2');
    await input.fill(value);
    await input.press('Enter');
    await expect(cell).toHaveText(value);
    await expect(cell).toBeFocused();
  }
  expect(writes).toHaveLength(2);
  expect(writes[0].changes).toEqual({ discipline: 'Typography' });
  expect(writes[1].changes).toEqual({ discipline: original });
  expect(writes[0].identity).toEqual(writes[1].identity);
  expect(writes[0].version).not.toEqual(writes[1].version);
});

test('phone pencil handles a committed write with a lost response without reissuing it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let count = 0;
  await page.route(endpoint, async route => {
    count++;
    if (count > 1) return route.continue();
    await route.fetch();
    await route.abort();
  });
  await page.goto(people);
  const pencil = page.getByRole('button', { name: 'Edit Discipline for Ellis Park' });
  await pencil.click();
  const dialog = page.getByRole('dialog', { name: 'Edit Discipline' });
  const input = dialog.getByLabel('Discipline');
  const original = await input.inputValue();
  await input.fill('Woodcut');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('alert')).toContainText('could not be confirmed');
  await expect(input).toHaveValue('Woodcut');
  await input.press('Enter');
  await dialog.getByRole('button', { name: 'Refresh record' }).click();
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
  expect(count).toBe(1);
  const bounds = await dialog.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  await input.fill(original);
  await input.press('Enter');
  await expect(dialog).toHaveCount(0);
  expect(count).toBe(2);
});

test('read-only tables never offer cell edits', async ({ page }) => {
  await page.goto('/pages/tables?section=spending');
  await page.locator('td[data-field]').first().press('F2');
  await expect(page.locator('.edit-cell')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
