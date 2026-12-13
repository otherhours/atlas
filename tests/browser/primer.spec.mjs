import { expect, test } from '@playwright/test';

test.use({
  baseURL: 'http://127.0.0.1:48139',
  locale: 'en-US',
  viewport: { width: 390, height: 844 },
  hasTouch: true,
});

test('a saved expense view restores search, filter and phone sort after reload', async ({
  page,
}) => {
  await page.goto('/pages/tables?section=spending');
  const filter = page.getByRole('button', { name: 'Filter', exact: true });
  await filter.click();
  await page.getByRole('combobox', { name: 'Column' }).selectOption({ label: 'Amount (USD)' });
  await page.getByRole('combobox', { name: 'Condition' }).selectOption({ label: 'Less than' });
  const amount = page.getByLabel('Filter value');
  await amount.fill('0');
  await amount.press('Escape');
  await expect(filter).toBeFocused();

  const search = page.getByRole('searchbox', { name: /Search Transactions/ });
  await search.fill('sample');
  await page
    .getByRole('combobox', { name: 'Sort Transactions' })
    .selectOption({ label: 'Amount (USD) ↓' });
  const views = page.getByRole('button', { name: 'Views', exact: true });
  await views.click();
  await page.getByLabel('View name').fill('Sample expenses');
  await page.getByRole('button', { name: 'Save view' }).click();
  const saved = page.getByRole('button', { name: 'Sample expenses', exact: true });
  await expect(saved).toBeVisible();

  await page.reload();
  await views.click();
  await saved.press('Enter');
  await expect(views).toBeFocused();
  await expect(search).toHaveValue('sample');
  const transactions = page.getByRole('table', { name: 'Transactions' });
  const records = transactions.getByRole('button', { name: /^View details for/ });
  await expect(records).toHaveCount(2);
  await expect(records.first()).toHaveAccessibleName('View details for Postage for sample packs');

  // A credit matches this search but remains excluded by the saved amount filter.
  await search.fill('January print orders');
  await expect(page.getByText(/No matching records/)).toBeVisible();
  await page.getByRole('button', { name: /Clear search/ }).click();
  await expect(search).toHaveValue('');
  await expect(transactions.getByText('January print orders')).toBeVisible();
});

test('a phone edit keeps the draft after a failed save and returns to the filtered list', async ({
  page,
}) => {
  // Transactions are read-only. People has a versioned, editable data source.
  await page.goto('/pages/tables?section=collaborators');
  const search = page.getByRole('searchbox', { name: /Search People/ });
  await search.fill('Ari Marsh');
  await page.getByRole('button', { name: 'View details for Ari Marsh' }).press('Enter');
  const details = page.getByRole('dialog', { name: 'Ari Marsh' });
  await details.getByRole('button', { name: 'Edit record' }).click();
  const editor = page.getByRole('dialog', { name: 'Edit record' });
  const draft = 'Letterpress printing and bookbinding for limited editions';
  const field = editor.getByLabel('Discipline');
  await field.fill(draft);
  await page.route(
    '**/api/sources/collaborators/rows',
    (route) => route.fulfill({ status: 503, json: { error: 'Save could not be confirmed.' } }),
    { times: 1 },
  );
  const save = editor.getByRole('button', { name: 'Save changes' });
  await save.click();
  await expect(editor.getByRole('alert')).toContainText('Save could not be confirmed.');
  await editor.getByRole('button', { name: 'Refresh record' }).click();
  await expect(save).toBeEnabled();
  await expect(field).toHaveValue(draft);
  await save.click();
  await expect(editor).toHaveCount(0);
  await expect(search).toHaveValue('Ari Marsh');
  const contacts = page.getByRole('table', { name: 'People' });
  await expect(contacts.getByText(draft)).toBeVisible();
  await page.reload();
  await expect(contacts.getByText(draft)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('the phone drawer and group editor dismiss one layer at a time', async ({ page }) => {
  await page.goto('/pages/tables?section=spending');
  const picker = page.locator('.section-label');
  const lines = await picker.evaluate((label) => {
    const range = document.createRange();
    range.selectNodeContents(label.firstChild);
    return range.getClientRects().length;
  });
  expect(lines).toBe(1);
  const toggle = page.getByRole('button', { name: 'Open navigation' });
  await toggle.click();
  const organize = page.getByRole('button', { name: 'Organize pages' });
  await organize.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Organize pages' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(organize).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('searchbox', { name: 'Find a page' })).toBeFocused();
  await expect(page.locator('nav [aria-current="page"]')).toHaveText('All tables');
});

test('appearance follows the system until a saved preference overrides it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const appearance = page.getByRole('combobox', { name: 'Appearance' });
  const paper = page.locator('.primer-main');
  await expect(appearance).toHaveValue('system');
  const light = await paper.evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(paper).not.toHaveCSS('background-color', light);
  await appearance.selectOption('light');
  await page.reload();
  await expect(appearance).toHaveValue('light');
  await expect(paper).toHaveCSS('background-color', light);
  await expect(page.getByText('Combined balance')).toBeVisible();
  expect(
    await page.evaluate(async () => (await document.fonts.load('15px Geist')).length),
  ).toBeGreaterThan(0);
});

test('Capture offers every form on a narrow phone and preserves the selected section', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/pages/capture');
  const picker = page.getByRole('combobox', { name: 'New entry' });
  await picker.selectOption({ label: 'Record a decision' });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Record a decision' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
