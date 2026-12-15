import { test, expect } from '@playwright/test';

test.use({ baseURL: 'http://127.0.0.1:48139', locale: 'en-US', timezoneId: 'Asia/Tokyo' });

const records = [
  { task: 'Evening proofs', due_at: '2024-03-01T03:45:00Z', status: 'Open' },
  { task: 'Morning proofs', due_at: '2024-02-29T14:00:00Z', status: 'Done' },
  { task: 'Deliver', due_at: '2024-03-01T05:00:00Z', status: 'Open' },
  { task: 'Unscheduled', due_at: null, status: 'Open' },
];

async function openLayout(page, layout, rows = records) {
  await page.route('**/api/views/all-work/rows*', route => {
    const params = new URL(route.request().url()).searchParams;
    const offset = Number(params.get('offset'));
    const end = offset + Number(params.get('limit'));
    return route.fulfill({ json: { rows: rows.slice(offset, end), hasMore: end < rows.length } });
  });
  await page.goto('/pages/work');
  const panel = page.locator('.table-panel').first();
  const button = name => panel.getByRole('button', { name, exact: true });
  await button('Views').click();
  await panel.getByRole('combobox', { name: 'Layout', exact: true }).selectOption(layout);
  await button('Views').click();
  return { panel, button, view: panel.locator('.date-view') };
}

test('phone calendar drills into a workspace day, handles missing dates and jumps between months', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { view, button } = await openLayout(page, 'calendar');
  await expect(view.getByRole('heading')).toContainText('February 2024');
  const day = button('Feb 29, 2024 · 2 records');
  await day.focus();
  await day.press('ArrowLeft');
  await expect(button('Feb 28, 2024 · 0 records')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(day).toHaveAttribute('aria-pressed', 'true');
  await expect(view.locator('.record-open').first()).toContainText('Morning proofs');
  await view.getByRole('button', { name: /^View details for Evening proofs .*Feb 29, 2024/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Feb 29, 2024');
  await page.keyboard.press('Escape');
  await expect(view.getByRole('button', { name: /^View details for Evening proofs .*Feb 29, 2024/ })).toBeFocused();
  await button('Missing or invalid dates (1)').click();
  await expect(view.locator('.record-open')).toHaveCount(1);
  await expect(view).toContainText('Unscheduled');
  await button('Show month').click();
  await button('Next month').click();
  await expect(view.locator('.record-open')).toHaveCount(1);
  await expect(view).toContainText('Deliver');
  await view.getByRole('combobox').selectOption('2024-02');
  await expect(day).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('timeline survives reload and an empty month offers a route back to records', async ({ page }) => {
  const { view, button } = await openLayout(page, 'timeline');
  await page.reload();
  await expect(view.locator('.timeline-track')).toHaveCount(2);
  await button('Previous month').click();
  await expect(view).toContainText('0 records this month');
  await button('Jump to records').click();
  await expect(view.locator('.timeline-track')).toHaveCount(2);
  await button('Show table').click();
  await expect(view).toHaveCount(0);
});

test('heatmap counts all loaded matches and discloses the cap', async ({ page }) => {
  const { panel, view, button } = await openLayout(page, 'heatmap', Array(5001).fill(records[0]));
  await button('Filter').click();
  await panel.getByRole('combobox', { name: 'Scope' }).selectOption('all');
  await expect(button('Feb 29, 2024 · 5000 records')).toBeVisible();
  await expect(view).toContainText('Partial results · loaded matches only');
  await expect(view.locator('.record-open')).toHaveCount(50);
  await button('Show more records (4950)').click();
  await expect(view.locator('.record-open')).toHaveCount(100);
  await expect(panel.getByRole('button', { name: /Next page/ })).toHaveCount(0);
});

test('undated views omit date layout options', async ({ page }) => {
  await page.goto('/pages/movies');
  await page.getByRole('button', { name: 'Views', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Layout' }).locator('option')).toHaveText(['Table','Board','Gallery']);
});

test('an operator-defined timeline clips spans at month boundaries and preserves unscheduled records', async ({ page }) => {
  await page.route('**/api/manifest', async route => {
    const response = await route.fetch();
    const json = await response.json();
    const view = json.views.find(item => item.id === 'all-work');
    view.select.push('ends_on');
    json.sources.find(item => item.id === view.source).fields.ends_on = 'date';
    json.pages.find(item => item.id === 'work').blocks[0].display = {
      layout: 'timeline', start: 'due_at', end: 'ends_on', cardTitle: 'task',
    };
    await route.fulfill({ response, json });
  });
  await page.route('**/api/views/all-work/rows*', route => route.fulfill({ json: {
    rows: [{ ...records[0], ends_on: '2024-03-02' }, { ...records[1], ends_on: '2024-02-28' }],
    hasMore: false,
  } }));
  await page.goto('/pages/work');
  const view = page.getByRole('region', { name: 'Work items timeline' });
  const bar = view.locator('.timeline-track span');
  await expect(bar).toHaveCSS('grid-column', '29 / 30');
  await view.getByRole('button', { name: 'Next month' }).click();
  await expect(bar).toHaveCSS('grid-column', '1 / 3');
  await view.getByRole('button', { name: 'Missing or invalid dates (1)' }).click();
  await expect(view).toContainText('Morning proofs');
});
