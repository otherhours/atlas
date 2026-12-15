import { test, expect } from '@playwright/test';

test.use({ baseURL: 'http://127.0.0.1:48139' });
const endpoint = '**/api/sources/collaborators/rows';
const button = (page, name) => page.getByRole('button', { name, exact: true });
async function openImport(page) {
  await page.goto('/pages/tables?section=collaborators');
  await button(page, 'Views').click();
  await button(page, 'Import CSV').click();
  return page.getByRole('dialog');
}
function upload(dialog, text) {
  return dialog.getByLabel('CSV file').setInputFiles({
    name: 'people.csv', mimeType: 'text/csv', buffer: Buffer.from(text),
  });
}

test('phone validates before writing, maps fields and creates only previewed records', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const writes = [];
  await page.route(endpoint, route => {
    writes.push(route.request().postDataJSON().record);
    return route.continue();
  });
  const dialog = await openImport(page);
  const header = 'Name,last_contact,discipline,ignore\r\n';
  await upload(dialog, header + 'Bad,2026-02-30,Text,skip');
  await button(page, 'Preview import').click();
  await expect(dialog.getByRole('alert')).toContainText('Map or skip');
  await dialog.getByRole('combobox').first().selectOption('contact_name');
  await dialog.getByRole('combobox').last().selectOption('');
  await button(page, 'Preview import').click();
  await expect(dialog.getByRole('alert')).toContainText('Row 2 · Invalid date');
  await upload(dialog, header + '"CSV, Test",2026-02-28,"Woodcut\nand print",ignored');
  await dialog.getByRole('combobox').first().selectOption('contact_name');
  await dialog.getByRole('combobox').last().selectOption('');
  await button(page, 'Preview import').click();
  await expect(dialog.getByRole('table')).toContainText('CSV, Test');
  await expect(dialog.getByRole('table')).not.toContainText('ignored');
  expect(writes).toHaveLength(0);
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await button(page, 'Back').click();
  await button(page, 'Preview import').click();
  await button(page, 'Create 1 record').click();
  await expect(dialog).toContainText('1 of 1 created');
  expect(writes).toEqual([{ contact_name: 'CSV, Test', last_contact: '2026-02-28', discipline: 'Woodcut\nand print' }]);
  await button(page, 'Done').click();
  await expect(button(page, 'Import CSV')).toBeFocused();
  await expect(page.getByText('CSV, Test', { exact: true })).toBeVisible();
});

test('unconfirmed create halts remaining rows and cannot be submitted again', async ({ page }) => {
  let calls = 0;
  await page.route(endpoint, route => {
    calls++;
    return route.fulfill({ json: {} });
  });
  const dialog = await openImport(page);
  await upload(dialog, 'contact_name,discipline,last_contact\nA,Print,2025-01-01\nB,Ink,2025-02-02');
  await button(page, 'Preview import').click();
  await button(page, 'Create 2 records').click();
  await expect(dialog.getByRole('table')).toContainText('Unconfirmed');
  await expect(dialog.getByRole('table')).toContainText('Not attempted');
  await expect(button(page, 'Create 2 records')).toHaveCount(0);
  expect(calls).toBe(1);
});

test('read-only Transactions offers export without import', async ({ page }) => {
  await page.goto('/pages/tables?section=spending');
  await button(page, 'Views').click();
  await expect(page.getByRole('button', { name: /Export CSV/ })).toBeVisible();
  await expect(button(page, 'Import CSV')).toHaveCount(0);
});
