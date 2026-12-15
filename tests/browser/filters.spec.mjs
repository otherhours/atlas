import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

for (const width of [390, 1440]) {
  test('nested filters survive reload and govern CSV at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('http://127.0.0.1:48139/pages/work');
    const panel = page.locator('.table-panel').first();
    const button = name => panel.getByRole('button', { name, exact: true });
    await button('Filter').click();
    await panel.getByRole('combobox', { name: 'Column', exact: true }).selectOption('status');
    const values = panel.getByLabel('Filter value');
    await values.first().fill('Open');
    await button('Add group').click();
    await values.nth(1).fill('paper samples');
    const records = panel.locator('.record-open');
    await expect(records).toHaveCount(1);
    await values.nth(2).fill('cover proof');
    await expect(records).toHaveCount(2);
    const mode = panel.getByRole('combobox', { name: 'Match' });
    await mode.last().selectOption('all');
    await expect(records).toHaveCount(0);
    await mode.last().selectOption('any');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await button('Views').click();
    await panel.getByLabel('View name').fill('Open proofs');
    await button('Save view').click();
    await page.reload();
    await button('Views').click();
    await button('Open proofs').click();
    await expect(records).toHaveCount(2);
    await button('Views').click();
    const download = page.waitForEvent('download');
    await button('Export CSV (2)').click();
    const csv = await readFile(await (await download).path(), 'utf8');
    expect(csv).toContain('Gather paper samples');
    expect(csv).toContain('Review the cover proof');
    expect(csv.trim().split('\r\n')).toHaveLength(3);
    await button('Filter').click();
    await button('Remove group').click();
    await expect(values).toHaveCount(1);
    await button('Clear filter').click();
    await expect(panel.locator('.filter-chip')).toHaveCount(0);
  });
}
