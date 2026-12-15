import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('Views exports only matches from the chosen table', async ({ page }) => {
  await page.goto('http://127.0.0.1:48139/pages/work');
  const panel = page.locator('.table-panel').first();
  await panel.locator('input').first().fill('paper samples');
  await panel.getByRole('button', { name: 'Views', exact: true }).click();
  await expect(panel.getByText(/Matches on this page only/)).toBeVisible();
  const pending = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Export CSV (1)' }).click();
  const file = await pending;
  expect(file.suggestedFilename()).toBe('all-work.csv');
  const lines = (await readFile(await file.path(), 'utf8')).trim().split('\r\n');
  expect(lines).toHaveLength(2);
  expect(lines[0]).toBe('"task","due_at","status"');
  expect(lines[1]).toContain('Gather paper samples');
});
