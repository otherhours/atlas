import { test, expect } from '@playwright/test';

test.use({ baseURL: 'http://127.0.0.1:48139' });

test('phone follows a transaction to its account and restores focus one level at a time', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let requests = 0;
  await page.route('**/api/views/accounts/rows*', async route => {
    requests++;
    await route.continue();
  });
  await page.goto('/pages/tables?section=spending');
  const open = page.getByRole('button', { name: 'View details for Uncoated sample sheets' });
  await open.click();
  const drawer = page.getByRole('dialog', { name: 'Uncoated sample sheets' });
  await expect(drawer.getByRole('heading', { name: 'Posting details' })).toBeVisible();
  await expect(drawer.locator('dt').first()).toHaveText('Description');
  expect(requests).toBe(0);
  await drawer.getByRole('button', { name: 'Show Account' }).click();
  const link = drawer.getByRole('button', { name: 'Print fund' });
  await expect(link).toBeFocused();
  await page.keyboard.press('Enter');
  expect(requests).toBe(1);
  const account = page.getByRole('dialog', { name: 'Print fund' });
  await expect(account).toContainText('340.5');
  await expect(account.getByText('Edit record')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(link).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('button', { name: 'Print fund' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Show Account' }).click();
  await expect(page.getByRole('button', { name: 'Materials fund' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
});

test('account links recover from a failed read and show only matching transactions', async ({ page }) => {
  await page.goto('/pages/finance?section=accounts');
  await page.getByRole('button', { name: 'View details for Print fund' }).click();
  await page.route('**/api/views/spending/rows*', route => route.abort(), { times: 1 });
  await page.getByRole('button', { name: 'Show Transactions' }).click();
  const section = page.getByRole('region', { name: 'Transactions' });
  await expect(section).toContainText('Could not load related records');
  await section.getByRole('button', { name: 'Retry' }).click();
  await expect(section.getByRole('button')).toHaveCount(2);
  await expect(section).not.toContainText('January print orders');
  await section.getByRole('button', { name: 'Uncoated sample sheets' }).click();
  const nested = page.getByRole('dialog', { name: 'Uncoated sample sheets' });
  await nested.getByRole('button', { name: 'Next record' }).click();
  await expect(page.getByRole('dialog', { name: 'Tape and envelopes' })).toBeVisible();
});

test('related reads pause after five batches and resume from the next offset', async ({ page }) => {
  await page.goto('/pages/tables?section=spending');
  const offsets = [];
  await page.route('**/api/views/accounts/rows*', async route => {
    const url = new URL(route.request().url());
    offsets.push(Number(url.searchParams.get('offset')));
    const more = offsets.length <= 5;
    await route.fulfill({ json: {
      rows: more ? [{ id: null }] : [
        { id: '86DD1F45-0C9A-5B51-8168-D8A6A83505ED', account: 'Matched account' },
      ],
      hasMore: more,
    } });
  });
  await page.getByRole('button', { name: 'View details for Uncoated sample sheets' }).click();
  await page.getByRole('button', { name: 'Show Account' }).click();
  await expect(page.getByText('0 matches in 5 rows checked')).toBeVisible();
  expect(offsets).toEqual([0, 1, 2, 3, 4]);
  await page.getByRole('button', { name: 'Check more rows' }).click();
  await expect(page.getByRole('button', { name: 'Matched account' })).toBeFocused();
  expect(offsets.at(-1)).toBe(5);
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('button', { name: 'Close record details' })).toBeFocused();
});
