import { test, expect } from '@playwright/test';

test('arrow navigation follows displayed order and returns to the same cell after inspection', async ({ page }) => {
  await page.goto('http://127.0.0.1:48139/pages/tables?section=spending');
  const region = page.getByRole('region', { name: 'Transactions', exact: true });
  const cells = region.locator('tbody td[data-field]');
  await region.focus();
  const press = key => page.keyboard.press(key);
  await press('ArrowDown');
  await expect(cells.first()).toBeFocused();
  await press('ArrowRight');
  await press('ArrowDown');
  const orders = region.getByRole('cell', { name: 'January print orders', exact: true });
  await expect(orders).toBeFocused();
  await press('Enter');
  await expect(page.getByRole('dialog', { name: 'January print orders', exact: true })).toBeVisible();
  await press('Escape');
  await expect(orders).toBeFocused();
  await press('End');
  await expect(cells.nth(7)).toBeFocused();
  await press('ArrowRight');
  await expect(cells.nth(7)).toBeFocused();
  await press('Control+End');
  await expect(cells.last()).toBeFocused();
  await press('Control+Home');
  await expect(cells.first()).toBeFocused();
  await press('Escape');
  await expect(region).toBeFocused();
});
