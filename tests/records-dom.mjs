import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { Script } from 'node:vm';
import { JSDOM } from 'jsdom';

const fields = {
  id: 'uuid',
  label: 'text',
  amount_usd: 'number',
  at: 'timestamp',
  enabled: 'boolean',
};
const rows = Array.from({ length: 26 }, (_, i) => ({
  id: '00000000-0000-4000-8000-' + String(i + 1).padStart(12, '0'),
  label: i === 0 ? 'Édition' : 'Item ' + String(i).padStart(2, '0'),
  amount_usd: i === 0 ? 0.123456789 : i * 11,
  at: '2026-11-20T03:05:00Z',
  enabled: i % 2 === 0,
}));
const manifest = {
  mode: 'demo',
  home: 'records',
  timezone: 'America/New_York',
  pages: [
    {
      id: 'records',
      title: 'Records',
      blocks: [{ id: 'all', type: 'table', view: 'catalog', title: 'Catalog' }],
    },
  ],
  sources: [
    {
      id: 'catalog',
      fields,
      identity: ['id'],
      permissions: ['read'],
      writable: [],
    },
  ],
  views: [{ id: 'catalog', source: 'catalog', select: Object.keys(fields) }],
};
async function mount(
  t,
  { workspace = manifest, fixtures = rows, savedPins = [] } = {},
) {
  const dist = new URL('../dist/', import.meta.url);
  const dom = new JSDOM(await readFile(new URL('index.html', dist), 'utf8'), {
    url: 'http://atlas.test/pages/records',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  t.after(() => dom.window.close());
  const win = dom.window;
  Object.assign(win, {
    Headers,
    Request,
    Response,
    AbortController,
    AbortSignal,
    scrollTo() {},
  });
  for (const [key, value] of savedPins) win.localStorage.setItem(key, value);
  const offsets = [];
  win.fetch = async (input) => {
    const url = new URL(input, win.location.origin);
    assert.equal(url.origin, win.location.origin);
    if (url.pathname === '/api/session-config')
      return Response.json({ mode: 'demo' });
    if (url.pathname === '/api/manifest') return Response.json(workspace);
    assert.equal(url.pathname, '/api/views/catalog/rows');
    const offset = Number(url.searchParams.get('offset'));
    offsets.push(offset);
    return Response.json({
      rows: fixtures.slice(offset, offset + 25),
      hasMore: offset + 25 < fixtures.length,
    });
  };
  const script = win.document.querySelector('script[type="module"][src]');
  const code = await readFile(
    new URL(new URL(script.src).pathname.slice(1), dist),
    'utf8',
  );
  new Script(code).runInContext(dom.getInternalVMContext());
  await until(() => win.document.querySelector('tbody tr'));
  return { win, doc: win.document, offsets };
}
async function until(check) {
  const limit = Date.now() + 4000;
  while (!check()) {
    if (Date.now() >= limit) assert.fail('DOM did not reach expected state');
    await delay(10);
  }
}
function enter(win, input, value) {
  Object.getOwnPropertyDescriptor(
    win.HTMLInputElement.prototype,
    'value',
  ).set.call(input, value);
  input.dispatchEvent(new win.Event('input', { bubbles: true }));
}
test('record search, typed sorting, empty states and paging operate within the loaded rows', async (t) => {
  const { doc, win, offsets } = await mount(t);
  const search = doc.querySelector(
    '[aria-label="Search Catalog on this page"]',
  );
  const rowCount = () => doc.querySelectorAll('tbody tr').length;
  const firstAmount = () =>
    doc.querySelectorAll('tbody tr:first-child td')[1]?.textContent;
  assert.equal(rowCount(), 25);
  enter(win, search, 'EDITION');
  await until(() => rowCount() === 1);
  assert.equal(firstAmount(), '0.123456789');
  enter(win, search, 'Item 25');
  await until(() =>
    doc.body.textContent.includes('No matching records on this page.'),
  );
  assert.deepEqual(offsets, [0]);
  doc.querySelector('.atlas-no-matches button').click();
  await until(() => rowCount() === 25);
  const amountHeader = [...doc.querySelectorAll('th')].find((th) =>
    th.textContent.includes('Amount (USD)'),
  );
  amountHeader.querySelector('button').click();
  await until(() => amountHeader.getAttribute('aria-sort') === 'ascending');
  assert.equal(firstAmount(), '0.123456789');
  amountHeader.querySelector('button').click();
  await until(() => amountHeader.getAttribute('aria-sort') === 'descending');
  assert.equal(firstAmount(), '264');
  amountHeader.querySelector('button').click();
  await until(() => !amountHeader.hasAttribute('aria-sort'));
  assert.equal(firstAmount(), '0.123456789');
  doc.querySelector('[aria-label="Next page of Catalog"]').click();
  await until(() =>
    doc.querySelector('tbody')?.textContent.includes('Item 25'),
  );
  assert.deepEqual(offsets, [0, 25]);
  assert.equal(rowCount(), 1);
});
test('record inspector reads projected values, groups identifiers, respects permission and restores keyboard focus', async (t) => {
  const { doc, win, offsets } = await mount(t);
  const opener = doc.querySelector('[aria-label="View details for Édition"]');
  assert.ok(opener);
  opener.focus();
  opener.click();
  await until(() => doc.querySelector('dialog[open]'));
  const dlg = doc.querySelector('dialog');
  assert.equal(
    doc.getElementById(dlg.getAttribute('aria-labelledby')).textContent,
    'Édition',
  );
  assert.equal(
    doc.activeElement.getAttribute('aria-label'),
    'Close record details',
  );
  assert.equal(dlg.querySelector('details').open, false);
  assert.match(dlg.querySelector('details').textContent, /Record identifiers/);
  assert.match(dlg.querySelector('details').textContent, /00000000/);
  assert.doesNotMatch(doc.querySelector('tbody').textContent, /00000000/);
  assert.match(dlg.querySelector('dl').textContent, /Yes/);
  assert.match(dlg.querySelector('dl').textContent, /Nov 19/);
  assert.equal(doc.querySelector('[aria-label="Edit record"]'), null);
  dlg.querySelector('[aria-label="Next record"]').click();
  await until(() => dlg.querySelector('h2').textContent === 'Item 01');
  dlg.dispatchEvent(
    new win.KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    }),
  );
  await until(() => !doc.querySelector('dialog'));
  assert.equal(doc.activeElement, opener);
  assert.deepEqual(offsets, [0]);
});

test('section changes chart signed totals around zero and browser Back restores the table', async (t) => {
  const workspace = structuredClone(manifest);
  Object.assign(workspace.pages[0], { layout: 'sections' });
  workspace.pages[0].blocks.push({
    id: 'totals',
    type: 'breakdown',
    title: 'Totals by label',
    view: 'catalog',
    group: 'label',
    value: 'amount_usd',
    unit: 'USD',
  });
  const fixtures = [
    ['Sales', 16],
    ['Sales', 4],
    ['Returns', -10],
    ['Empty', 0],
    ['No amount', null],
  ].map(([label, amount_usd], i) => ({ ...rows[i], label, amount_usd }));
  const { win, doc } = await mount(t, { workspace, fixtures });
  const picker = doc.querySelector('.section-picker select');
  picker.value = 'totals';
  picker.dispatchEvent(new win.Event('change', { bubbles: true }));
  await until(() => doc.querySelector('.breakdown dl'));
  assert.equal(win.location.search, '?section=totals');
  const groups = [...doc.querySelectorAll('.breakdown-row')].map((group) => ({
    category: group.querySelector('dt').textContent,
    total: group.querySelector('dd').textContent.trim(),
    left: group.querySelector('i').style.left,
    width: group.querySelector('i').style.width,
  }));
  assert.deepEqual(groups, [
    { category: 'Sales', total: '20 USD', left: '50%', width: '50%' },
    { category: 'Returns', total: '-10 USD', left: '25%', width: '25%' },
    { category: 'Empty', total: '0 USD', left: '50%', width: '0%' },
  ]);
  assert.match(
    doc.querySelector('.breakdown').textContent,
    /1 records without a numeric amount/,
  );
  win.history.back();
  await until(() => doc.querySelector('tbody tr'));
  assert.equal(picker.value, 'all');
  assert.equal(win.location.search, '');
});
test('pins persist, the page finder handles keyboard selection and unpinning removes a saved entry', async (t) => {
  const workspace = structuredClone(manifest);
  workspace.title = 'Test workspace';
  workspace.pages.push({
    id: 'planner',
    title: 'Morning planning',
    blocks: workspace.pages[0].blocks,
  });
  const { win, doc } = await mount(t, { workspace });
  doc.querySelector('[aria-label="Pin page"]').click();
  await until(
    () =>
      doc.querySelector('nav[aria-label="Pinned pages"] a')?.textContent ===
      'Records',
  );
  const savedPins = Object.entries(win.localStorage);
  const finder = doc.querySelector('[aria-label="Find a page"]');
  win.dispatchEvent(
    new win.KeyboardEvent('keydown', {
      key: 'k',
      ctrlKey: true,
      cancelable: true,
    }),
  );
  assert.equal(doc.activeElement, finder);
  enter(win, finder, 'MORNING');
  await until(() => doc.querySelectorAll('nav a').length === 1);
  finder.dispatchEvent(
    new win.KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    }),
  );
  await until(() => doc.querySelector('h1').textContent === 'Morning planning');
  assert.equal(win.location.pathname, '/pages/planner');
  assert.equal(finder.value, '');
  const { doc: reloaded } = await mount(t, { workspace, savedPins });
  assert.equal(
    reloaded.querySelector('nav[aria-label="Pinned pages"] a').textContent,
    'Records',
  );
  reloaded.querySelector('[aria-label="Unpin page"]').click();
  await until(() => !reloaded.querySelector('nav[aria-label="Pinned pages"]'));
});

test('mixed-format date text is sorted by parsed chronology, with exclusions and unknown units visible', async (t) => {
  const workspace = structuredClone(manifest);
  workspace.pages[0].blocks.push({
    id: 'history',
    type: 'line',
    title: 'Measurements over time',
    view: 'catalog',
    x: 'label',
    y: 'amount_usd',
    dateFormat: 'iso-or-english-month',
  });
  const fixtures = [
    ['October 1, 2026', 1],
    ['2026-12-10', 7],
    ['2026-11-01', 4],
    ['06/04/2027', 99],
    ['February 29, 2025', 999],
  ].map(([label, amount_usd], i) => ({ ...rows[i], label, amount_usd }));
  const { doc } = await mount(t, { workspace, fixtures });
  await until(() => doc.querySelector('.chart-summary strong'));
  assert.equal(
    doc.querySelector('.chart-summary strong').textContent.trim(),
    '7',
  );
  assert.equal(doc.querySelector('.change-stat b').textContent.trim(), '+6');
  assert.match(
    doc.querySelector('.chart-panel').textContent,
    /2 records omitted/,
  );
  assert.match(
    doc.querySelector('.chart-panel').textContent,
    /Unit unspecified/,
  );
  assert.match(
    doc.querySelector('.plot svg').getAttribute('aria-label'),
    /Oct 1, 2026 to Dec 10, 2026/,
  );
});

test('a capped mixed-text series never labels a raw-order subset as the latest reading', async (t) => {
  const workspace = structuredClone(manifest);
  workspace.pages[0].blocks.push({
    id: 'history',
    type: 'line',
    title: 'Measurements over time',
    view: 'catalog',
    x: 'label',
    y: 'amount_usd',
    dateFormat: 'iso-or-english-month',
  });
  const fixtures = Array.from({ length: 5001 }, () => ({
    ...rows[0],
    label: 'October 1, 2026',
    amount_usd: 5,
  }));
  const { doc } = await mount(t, { workspace, fixtures });
  await until(() =>
    doc
      .querySelector('.chart-panel')
      .textContent.includes('complete text-date series'),
  );
  assert.equal(doc.querySelector('.chart-summary strong'), null);
  assert.equal(doc.querySelector('.plot svg'), null);
});
