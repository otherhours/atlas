import { test, expect } from '@playwright/test';

test.use({ baseURL: 'http://127.0.0.1:48139', locale: 'en-US' });

test('a measurement updates the chart and history once and survives reload', async ({ page }) => {
  await page.goto('/pages/weight');
  const latest = page.locator('.chart-summary strong');
  const history = page.getByRole('table', { name: 'Measurement history' });
  const reading = history.getByRole('cell', { name: '76.58', exact: true });
  await expect(latest).toBeVisible();
  await expect(history).toBeVisible();
  await expect(reading).toHaveCount(0);
  await page.getByLabel('Measured on', { exact: true }).fill('2099-12-11');
  await page.getByLabel('Weight (kg)', { exact: true }).fill('76.58');
  await page.getByRole('button', { name: 'Save record' }).click();
  await expect(page.getByText('Record saved.', { exact: true })).toBeVisible();
  await expect(latest).toContainText('76.58');
  await expect(reading).toHaveCount(1);
  await page.reload();
  await expect(latest).toContainText('76.58');
  await expect(reading).toHaveCount(1);
});

test('all eight pages, every table section and both modules load locally', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url());
  });
  const pages = [
    ['weight', 'Measurement history'],
    ['morning-planning', 'Due today'],
    ['people', 'Studio contacts'],
    ['finance', 'Account balances'],
    ['work', 'Work items'],
    ['movies', 'Film list'],
    ['logs', 'Decision log'],
    ['tables', 'Weight measurements'],
  ];
  for (const [slug, table] of pages) {
    await test.step(slug, async () => {
      await page.goto('/pages/' + slug);
      await expect(page.getByRole('table', { name: table, exact: true }).getByRole('cell').first()).toBeVisible();
      await expect(page.getByText('Loading records…', { exact: true })).toHaveCount(0);
      await expect(page.getByRole('alert')).toHaveCount(0);
    });
  }
  const section = page.getByRole('combobox', { name: 'Table section' });
  const names = await section.locator('option').allTextContents();
  expect(names).toHaveLength(10);
  for (const name of names) {
    await section.selectOption({ label: name });
    const table = page.getByRole('table', { name, exact: true });
    await expect(table.getByRole('cell').first()).toBeVisible();
  }
  await page.getByRole('link', { name: 'Database Map' }).click();
  await expect(page.getByRole('heading', { name: 'public.atlas_workspace_weights' })).toBeVisible();
  await page.getByRole('link', { name: 'CI/CD' }).click();
  await expect(page.getByRole('heading', { name: /Pipeline #108 · success/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('phone navigation opens Weight and a record returns focus to its trigger', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/pages/people');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'Weight', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Open navigation' })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Weight over time/ })).toBeVisible();
  const open = page.getByRole('button', { name: /^View details for/ }).first();
  await open.click();
  const detail = page.getByRole('dialog');
  await expect(detail.getByRole('button', { name: 'Close record details' })).toBeFocused();
  await expect(detail).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(detail).toHaveCount(0);
  await expect(open).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('Home keeps a personalized layout and an expandable sidebar after reload', async ({page}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', {level:1, name:'Home'})).toBeVisible();
  await expect(page.getByText('Combined balance')).toBeVisible();
  await page.getByRole('button', {name:'Edit layout'}).click();
  await page.getByRole('button', {name:'Move Account balances earlier'}).click();
  await page.getByLabel('Width of Account balances').selectOption('12');
  await page.getByRole('button', {name:'Done', exact:true}).click();
  await page.getByRole('button', {name:'Collapse sidebar'}).click();
  await page.reload();
  await expect(page.locator('main .block-slot').first()).toContainText('Account balances');
  await page.getByRole('button', {name:'Expand sidebar'}).click();
  await page.getByRole('button', {name:'Edit layout'}).click();
  await expect(page.getByLabel('Width of Account balances')).toHaveValue('12');
  await page.getByRole('button',{name:'Reset layout'}).click();
  await expect(page.locator('main .block-slot').first()).toContainText('Weight over time');
});

test('Capture creates a searchable note and opens it in the record inspector', async ({page})=>{
  await page.goto('/pages/capture');
  await page.getByRole('button', {name:'Write a morning note'}).click();
  const note='Atlas browser test priority';
  await page.getByLabel('Priority', {exact:true}).fill(note);
  await page.getByRole('button', {name:'Save record'}).click();
  await expect(page.getByText('Record saved.',{exact:true})).toBeVisible();
  await page.getByRole('button', {name:'Search workspace records'}).click();
  await page.getByRole('searchbox', {name:'Search records'}).fill(note);
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await page.locator('.search-results button').filter({hasText:note}).first().click();
  const inspector=page.getByRole('dialog',{name:note,exact:true});
  await expect(inspector).toBeVisible();
  await expect(inspector).toHaveCSS('position','fixed');
  // Let the entry animation settle before measuring the drawer's right edge.
  await expect.poll(async () => {
    const bounds = await inspector.boundingBox();
    return bounds && Math.round(bounds.x + bounds.width);
  }).toBe(page.viewportSize().width);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('searchbox',{name:'Search records'})).toBeVisible();
});

test('table finder isolates a source and column settings survive navigation', async ({page})=>{
  await page.goto('/pages/tables');
  const finder=page.getByRole('searchbox',{name:'Find a table'});
  await finder.fill('people');
  await finder.press('Enter');
  await expect(page.getByRole('table', {name:'People'})).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(1);
  await page.getByRole('button',{name:'Columns',exact:true}).click();
  await page.getByRole('checkbox',{name:'Last contact'}).uncheck();
  const grip=page.getByRole('button',{name:'Resize Contact name'});
  await grip.press('ArrowRight');
  await expect(page.locator('table.sized-table')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('table',{name:'People'})).toBeVisible();
  await expect(page.getByRole('columnheader',{name:/Last contact/i})).toHaveCount(0);
  await expect(page.locator('table.sized-table')).toBeVisible();
});

test('phone transactions show amounts without sideways scrolling and keep sort across layouts', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/pages/tables?section=spending');
  const region = page.getByRole('region', { name: 'Transactions', exact: true });
  const first = region.locator('tbody tr').first();
  await expect(first.locator('.summary-field')).toBeInViewport();
  expect(await region.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.getByRole('combobox', { name: 'Sort Transactions' }).selectOption({ label: 'Amount (USD) ↓' });
  await expect(first).toContainText('January print orders');
  await page.getByRole('button', { name: 'Show table', exact: true }).click();
  await expect(region.locator('th[aria-sort=descending]')).toContainText('Amount (USD)');
  await page.getByRole('button', { name: 'Show list', exact: true }).click();
  await expect(first).toContainText('January print orders');
  await first.getByRole('button', { name: 'View details for January print orders' }).click();
  await expect(page.getByRole('dialog', { name: 'January print orders' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(first.getByRole('button')).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('compact rows reduce height and display choices survive a reload', async ({ page }) => {
  await page.goto('/pages/tables?section=work-items');
  const table = page.getByRole('table', { name: 'Work items' });
  const row = table.locator('tbody tr').first();
  await expect(row).toBeVisible();
  const normalHeight = await row.evaluate(el => el.offsetHeight);
  const columns = page.getByRole('button', { name: 'Columns', exact: true });
  await columns.click();
  await page.getByRole('checkbox', { name: 'Compact rows' }).check();
  await page.getByRole('checkbox', { name: 'Show full text' }).check();
  await expect.poll(() => row.evaluate(el => el.offsetHeight)).toBeLessThan(normalHeight);
  await page.reload();
  await columns.click();
  await expect(page.getByRole('checkbox', { name: 'Compact rows' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Show full text' })).toBeChecked();
  await page.getByRole('button', { name: 'Reset columns' }).click();
  await expect.poll(() => row.evaluate(el => el.offsetHeight)).toBe(normalHeight);
});
