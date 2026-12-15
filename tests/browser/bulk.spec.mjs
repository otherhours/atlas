import { test, expect } from '@playwright/test';

test.use({ baseURL: 'http://127.0.0.1:48139' });
const people = '/pages/tables?section=collaborators';
const endpoint = '**/api/sources/collaborators/rows';

test('review freezes visible selected records and reports partial success on conflict', async ({ page }) => {
  const requests = [];
  await page.route(endpoint, route => {
    const payload = route.request().postDataJSON();
    requests.push(payload);
    return requests.length === 1
      ? route.fulfill({ json: { row: { ...payload.identity, ...payload.changes, version_id: '25a04081-f6d9-4f70-9c95-22c33c1b49ac' } } })
      : route.fulfill({ status: 409, json: { error: 'Record changed' } });
  });
  await page.goto(people);
  const button = name => page.getByRole('button', { name, exact: true });
  await button('Select rows').click();
  await page.getByLabel('Select page').check();
  await page.getByLabel('Select Ellis Park').uncheck();
  await page.getByLabel('Select June Vale').uncheck();
  await button('Bulk actions').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox').selectOption('discipline');
  await dialog.getByLabel('New value').fill('Printmaking');
  await button('Review changes').click();
  await expect(dialog.getByRole('listitem')).toHaveCount(3);
  await expect(dialog).not.toContainText('Ellis Park');
  expect(requests).toHaveLength(0);
  await button('Update 3 records').click();
  await expect(dialog).toContainText('1 of 3 saved');
  await expect(dialog).toContainText('Conflict');
  await expect(dialog).toContainText('Not attempted');
  expect(requests).toHaveLength(2);
  expect(requests[0].identity).not.toEqual(requests[1].identity);
  expect(requests[0].changes).toEqual({ discipline: 'Printmaking' });
  await button('Done').click();
  await expect(button('Select rows')).toBeFocused();
});

test('phone delete preview excludes hidden rows and cancel makes no writes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let writes = 0;
  await page.route(endpoint, route => { writes++; return route.abort(); });
  await page.goto(people);
  const button = name => page.getByRole('button', { name, exact: true });
  await button('Select rows').click();
  await page.getByLabel('Select page').check();
  await page.getByRole('searchbox', { name: /Search People/ }).fill('June Vale');
  await expect(page.getByText('1 selected on this page')).toBeVisible();
  await button('Bulk actions').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox').selectOption({ label: 'Delete records' });
  await button('Review changes').click();
  await expect(dialog).toContainText('Deletion cannot be undone');
  await expect(dialog.getByRole('listitem')).toHaveCount(1);
  await expect(dialog).toContainText('June Vale');
  await expect(button('Delete 1 record')).toBeVisible();
  await button('Cancel').click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('demo updates and deletes only the two newly created test records', async ({ page }) => {
  for (const contact_name of ['Batch fixture A', 'Batch fixture B']) {
    const response = await page.request.post('/api/sources/collaborators/rows', {
      data: { record: { contact_name, discipline: 'Original', last_contact: '2026-01-01' } },
    });
    expect(response.status()).toBe(201);
  }
  await page.goto(people);
  const button = name => page.getByRole('button', { name, exact: true });
  const search = page.getByRole('searchbox', { name: /Search People/ });
  await search.fill('Batch fixture');
  const dialog = page.getByRole('dialog');
  for (const operation of ['Update', 'Delete']) {
    await button('Select rows').click();
    await page.getByLabel('Select page').check();
    await button('Bulk actions').click();
    if (operation === 'Update') {
      await dialog.getByRole('combobox').selectOption('discipline');
      await dialog.getByLabel('New value').fill('Published');
    } else {
      await dialog.getByRole('combobox').selectOption({ label: 'Delete records' });
    }
    await button('Review changes').click();
    await expect(dialog.getByRole('listitem')).toHaveCount(2);
    await button(operation + ' 2 records').click();
    await expect(dialog).toContainText(operation === 'Update' ? '2 of 2 saved' : '2 of 2 deleted');
    await button('Done').click();
    if (operation === 'Update') await expect(page.getByText('Published', { exact: true })).toHaveCount(2);
  }
  await expect(page.getByText(/No matching records/)).toBeVisible();
  await search.clear();
  await expect(page.locator('tbody tr')).toHaveCount(5);
});

test('Stop allows only the already issued write to finish', async ({ page }) => {
  let requests = 0;
  let release;
  const paused = new Promise(resolve => { release = resolve; });
  await page.route(endpoint, async route => {
    requests++;
    const { identity, changes } = route.request().postDataJSON();
    await paused;
    await route.fulfill({ json: { row: { ...identity, ...changes, version_id: '25a04081-f6d9-4f70-9c95-22c33c1b49ac' } } });
  });
  await page.goto(people);
  const button = name => page.getByRole('button', { name, exact: true });
  await button('Select rows').click();
  await page.getByLabel('Select page').check();
  await button('Bulk actions').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('New value').fill('Draft');
  await button('Review changes').click();
  await button('Update 5 records').click();
  try {
    await expect.poll(() => requests).toBe(1);
    await button('Stop after current record').click();
    await page.keyboard.press('Escape');
    await expect(dialog).toContainText('Stopping after the current request');
  } finally {
    release();
  }
  await expect(dialog).toContainText('1 of 5 saved');
  await expect(dialog.getByText('Not attempted', { exact: true })).toHaveCount(4);
  expect(requests).toBe(1);
});

test('unconfirmed update stops the batch when the returned value differs', async ({ page }) => {
  let requests = 0;
  await page.route(endpoint, route => {
    requests++;
    const { identity } = route.request().postDataJSON();
    return route.fulfill({ json: { row: { ...identity, discipline: 'Different', version_id: '25a04081-f6d9-4f70-9c95-22c33c1b49ac' } } });
  });
  await page.goto(people);
  const button = name => page.getByRole('button', { name, exact: true });
  await button('Select rows').click();
  await page.getByLabel('Select page').check();
  await button('Bulk actions').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox').selectOption('discipline');
  await dialog.getByLabel('New value').fill('Draft');
  await button('Review changes').click();
  await button('Update 5 records').click();
  await expect(dialog).toContainText('Unconfirmed');
  await expect(dialog).toContainText('0 of 5 saved');
  await expect(dialog.getByText('Not attempted', { exact: true })).toHaveCount(4);
  expect(requests).toBe(1);
});
