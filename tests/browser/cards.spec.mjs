import { test, expect } from '@playwright/test';

test.use({ baseURL: 'http://127.0.0.1:48139' });

async function layout(page, slug, mode) {
  await page.goto('/pages/' + slug);
  const panel = page.locator('.table-panel').first();
  const button = name => panel.getByRole('button', { name, exact: true });
  await button('Views').click();
  await panel.getByRole('combobox', { name: 'Layout', exact: true }).selectOption(mode);
  return { panel, button };
}

test('board groups the loaded page and restores saved grouping and search', async ({ page }) => {
  const { panel, button } = await layout(page, 'work', 'board');
  const board = panel.getByRole('region', { name: 'Work items board' });
  await expect(board.getByRole('region', { name: 'Open' }).getByRole('article')).toHaveCount(4);
  await expect(board.getByRole('region', { name: 'Done' }).getByRole('article')).toHaveCount(1);
  await expect(board.locator('[draggable="true"]')).toHaveCount(0);
  await panel.getByRole('searchbox').fill('paper');
  await panel.getByLabel('View name').fill('Paper board');
  await button('Save view').click();
  await button('Show table').click();
  await expect(panel.getByRole('table')).toBeVisible();
  await page.reload();
  await button('Views').click();
  await button('Paper board').click();
  await expect(board.getByRole('article')).toHaveCount(1);
  await board.getByRole('button', { name: 'View details for Gather paper samples' }).click();
  await expect(page.getByRole('dialog')).toContainText('Gather paper samples');
  await page.keyboard.press('Escape');
  await expect(board.getByRole('button').first()).toBeFocused();
});

test('gallery titles and properties follow display choices on phones', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { panel, button } = await layout(page, 'movies', 'gallery');
  const gallery = panel.getByRole('region', { name: 'Film list gallery' });
  await expect(gallery.getByRole('article')).toHaveCount(5);
  await panel.getByRole('combobox', { name: 'Card title' }).selectOption('state');
  await expect(gallery.locator('strong').first()).toHaveText('To watch');
  await button('Columns').click();
  await panel.getByRole('checkbox', { name: 'Viewing note' }).uncheck();
  await expect(gallery).not.toContainText('Recommended for');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await button('Show table').click();
  await expect(panel.getByRole('table')).toBeVisible();
});

test('dragging a writable card opens a guarded proposal and keyboard editing is available', async ({ page }) => {
  const writes = [];
  await page.route('**/api/sources/collaborators/rows', route => {
    const body = route.request().postDataJSON();
    writes.push(body);
    return route.fulfill({ json: { row: { ...body.identity, ...body.changes, version_id: '25a04081-f6d9-4f70-9c95-22c33c1b49ac' } } });
  });
  const { panel, button } = await layout(page, 'tables?section=collaborators', 'board');
  await button('Views').click();
  const card = panel.getByRole('article').filter({ hasText: 'Ari Marsh' });
  const target = panel.getByRole('region', { name: 'Photography', exact: true });
  await card.getByRole('button', { name: 'Change Discipline' }).press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await card.dragTo(target);
  await expect(dialog.getByLabel('Discipline')).toHaveValue('Photography');
  expect(writes).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(writes[0].changes).toEqual({ discipline: 'Photography' });
  expect(writes[0].identity.id).toBe('f1a38557-04f5-5c78-9356-9116dc4c5300');
});

test('saved views survive operator layout and summary changes for the same projection', async ({ page }) => {
  const url = 'http://127.0.0.1:48140/pages/movies';
  await page.route('**/api/manifest', async route => {
    const response = await route.fetch();
    const json = await response.json();
    const block = json.pages.find(item => item.id === 'movies').blocks[0];
    delete block.display;
    await route.fulfill({ response, json });
  }, { times: 1 });
  const button = name => page.getByRole('button', { name, exact: true });
  await page.goto(url);
  const search = page.getByRole('searchbox', { name: /Search Film list/ });
  await search.fill('watch');
  await button('Views').click();
  await page.getByLabel('View name').fill('My watchlist');
  await button('Save view').click();
  await page.reload();
  await expect(page.locator('.record-gallery')).toBeVisible();
  await button('Views').click();
  await button('My watchlist').click();
  await expect(search).toHaveValue('watch');
  await expect(page.getByRole('table', { name: 'Film list' })).toBeVisible();

  await page.route('**/api/manifest', async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.pages.find(item => item.id === 'movies').blocks[0].summary = { calculation: 'Count' };
    await route.fulfill({ response, json });
  });
  await page.reload();
  await button('Views').click();
  await expect(button('My watchlist')).toBeVisible();
  await button('Default view').click();
  await expect(page.locator('.record-gallery')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Calculation results' })).toContainText('Record count');
});

test('existing demo views saved under layout defaults are recovered once without overwriting names', async ({ page }) => {
  await page.goto('http://127.0.0.1:48140/pages/movies');
  const button = name => page.getByRole('button', { name, exact: true });
  await button('Views').click();
  await page.getByLabel('View name').fill('Watchlist');
  await button('Save view').click();
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find(key => key.includes(':table:screenings:') && key.endsWith(':views'));
    const legacy = key.slice(0, -6) + ':{"layout":"board","lane":"state"}:views';
    localStorage.setItem(legacy, JSON.stringify([{ name: 'Watchlist', query: 'watch', config: { layout: 'board' } }]));
  });
  await page.reload();
  await button('Views').click();
  await expect(button('Watchlist')).toBeVisible();
  await button('Watchlist (2)').click();
  await expect(page.locator('.record-board')).toBeVisible();
  await expect(page.getByRole('searchbox', { name: /Search Film list/ })).toHaveValue('watch');
  await button('Views').click();
  await button('Remove view Watchlist (2)').click();
  await page.reload();
  await button('Views').click();
  await expect(button('Watchlist')).toBeVisible();
  await expect(button('Watchlist (2)')).toHaveCount(0);
});

test('side-by-side gallery and table share named views without overwriting each other', async ({ page }) => {
  await page.route('**/api/manifest', async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.pages.find(item => item.id === 'movies').blocks.push({
      id: 'list', title: 'Film table', type: 'table', view: 'screenings',
    });
    await route.fulfill({ response, json });
  });
  await page.goto('http://127.0.0.1:48140/pages/movies');
  const panels = page.locator('.table-panel');
  const gallery = panels.first();
  const table = panels.last();
  const button = (panel, name) => panel.getByRole('button', { name, exact: true });
  for (const [panel, name] of [[gallery, 'Gallery view'], [table, 'Table view']]) {
    await button(panel, 'Views').click();
    await panel.getByLabel('View name').fill(name);
    await button(panel, 'Save view').click();
  }
  await expect(button(table, 'Gallery view')).toBeVisible();
  await expect(button(gallery, 'Table view')).toBeVisible();
  await button(table, 'Remove view Table view').click();
  await expect(button(gallery, 'Table view')).toHaveCount(0);
  await page.reload();
  await button(table, 'Views').click();
  await expect(button(table, 'Gallery view')).toBeVisible();
  await expect(button(table, 'Table view')).toHaveCount(0);
});
