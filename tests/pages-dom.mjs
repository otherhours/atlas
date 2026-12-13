import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { Script } from 'node:vm';
import { JSDOM } from 'jsdom';

const output = new URL('../dist-pages/', import.meta.url);
const origin = 'https://atlas.example';

test('the static demo ships the Atlas license and third-party notices', async () => {
  assert.deepEqual(await readFile(new URL('LICENSE.txt', output)), await readFile('LICENSE'));
  assert.deepEqual(await readFile(new URL('THIRD-PARTY-NOTICES.txt', output)), await readFile('THIRD-PARTY-NOTICES.txt'));
});

async function mount(t, pathname, saved = []) {
  const html = await readFile(new URL('index.html', output), 'utf8');
  const dom = new JSDOM(html, {url: origin + pathname, pretendToBeVisual: true, runScripts: 'outside-only'});
  const win = dom.window;
  const requests = [];
  function rejectNetwork(input) {
    requests.push(String(input?.url ?? input));
    throw new Error('The static demo attempted a network request');
  }
  t.after(() => {
    win.close();
    assert.deepEqual(requests, [], 'The static demo must run without an API or an external service');
  });
  Object.assign(win, {
    fetch: rejectNetwork, Headers, Request, Response, AbortSignal, AbortController,
    structuredClone, scrollTo() {}
  });
  win.XMLHttpRequest.prototype.open = function (_method, url) { rejectNetwork(url); };
  for (const [key, value] of saved) win.sessionStorage.setItem(key, value);
  const script = win.document.querySelector('script[type="module"][src]');
  assert.ok(script, 'Expected a built module entry');
  const url = new URL(script.src);
  assert.equal(url.origin, origin);
  assert.match(url.pathname, /^\/assets\/[\w.-]+\.js$/);
  const bundle = await readFile(new URL(url.pathname.slice(1), output), 'utf8');
  new Script(bundle, {filename: url.pathname}).runInContext(dom.getInternalVMContext());
  return win;
}

async function until(check, message) {
  const deadline = Date.now() + 5000;
  while (!check()) {
    if (Date.now() > deadline) assert.fail('Timed out waiting for ' + message);
    await delay(10);
  }
}

function navigate(doc, title) {
  const link = [...doc.querySelectorAll('nav a')].find(a => a.textContent.trim() === title);
  assert.ok(link, 'Expected link to ' + title);
  link.click();
}

function hasCell(doc, text) {
  return [...doc.querySelectorAll('tbody td')].some(cell => cell.textContent === text);
}

test('Home summarizes the workspace and links to the Weight chart and history', async t => {
  const {document: doc} = await mount(t, '/');
  await until(() => doc.querySelector('.preview-accounts li') && doc.querySelector('.preview-tasks li') && doc.querySelector('.preview-decisions li') && doc.querySelector('svg[role="img"]'), 'Home summary');
  assert.equal(doc.querySelector('h1').textContent, 'Home');
  navigate(doc, 'Weight');
  await until(() => doc.querySelector('tbody td') && doc.querySelector('svg[role="img"]'), 'Weight chart and history');
  assert.equal(doc.querySelector('h1').textContent, 'Weight');
  assert.match(doc.querySelector('svg[role="img"]').getAttribute('aria-label'), /Weight over time/);
});

test('direct planning link works, edits persist within the tab and stay isolated from other visitors', async t => {
  const win = await mount(t, '/pages/morning-planning');
  const doc = win.document;
  await until(() => hasCell(doc, 'Review the cover proof') && hasCell(doc, 'Use recycled stock'), 'current planning records');
  assert.equal(doc.querySelector('h1').textContent, 'Morning planning');
  assert.ok(!hasCell(doc, 'Confirm print dimensions'), 'Completed work must be filtered out');
  const note = 'Visit the letterpress workshop after lunch.';
  const input = doc.querySelector('input[name="priority"]');
  Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(input, note);
  input.dispatchEvent(new win.Event('input', {bubbles: true}));
  input.form.dispatchEvent(new win.Event('submit', {bubbles: true, cancelable: true}));
  await until(() => doc.body.textContent.includes('Record saved.'), 'saved morning note');
  navigate(doc, 'Logs');
  await until(() => hasCell(doc, note), 'saved note on Logs');

  const storage = Object.entries(win.sessionStorage);
  const reloaded = await mount(t, '/pages/logs', storage);
  await until(() => hasCell(reloaded.document, note), 'note after reloading the same tab');
  const visitor = await mount(t, '/pages/logs');
  await until(() => hasCell(visitor.document, 'Review the print samples in daylight.'), 'independent visitor records');
  assert.ok(!hasCell(visitor.document, note), 'A fresh visitor must not see another tab’s note');
});

test('a contact edit survives reload and a confirmed delete affects only this tab', async t => {
  let win = await mount(t, '/pages/people');
  const row = () => [...win.document.querySelectorAll('tbody tr')].find(item => item.textContent.includes('June Vale'));
  await until(() => row()?.querySelector('[aria-label="Edit record"]'), 'editable contact');
  row().querySelector('[aria-label="Edit record"]').click();
  await until(() => win.document.querySelector('dialog input[name="discipline"]'), 'contact editor');
  const input = win.document.querySelector('dialog input[name="discipline"]');
  Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(input, 'Restoration');
  input.dispatchEvent(new win.Event('input', {bubbles: true}));
  input.form.dispatchEvent(new win.Event('submit', {bubbles: true, cancelable: true}));
  await until(() => row()?.textContent.includes('Restoration'), 'updated contact');
  win = await mount(t, '/pages/people', Object.entries(win.sessionStorage));
  await until(() => row()?.textContent.includes('Restoration'), 'saved update after reload');
  row().querySelector('[aria-label="Delete record"]').click();
  await until(() => win.document.querySelector('dialog form'), 'delete confirmation');
  win.document.querySelector('dialog form').dispatchEvent(new win.Event('submit', {bubbles: true, cancelable: true}));
  await until(() => !win.document.querySelector('dialog') && !row(), 'deleted contact');
  win = await mount(t, '/pages/people', Object.entries(win.sessionStorage));
  await until(() => win.document.querySelector('tbody td'), 'remaining people');
  assert.ok(!row());
  win = await mount(t, '/pages/people');
  await until(() => row()?.textContent.includes('Book design'), 'original fixture in another session');
});

test('Database Map and CI/CD direct routes expose interactive fixture data while offline', async t => {
  const {document: doc} = await mount(t, '/modules/database-map');
  await until(() => doc.querySelector('main select option'), 'available relations');
  const picker = doc.querySelector('main select');
  assert.ok(picker.options.length >= 8);
  const relation = [...picker.options].find(o => o.value.includes('collaborators'));
  assert.ok(relation);
  picker.value = relation.value;
  picker.dispatchEvent(new doc.defaultView.Event('change', {bubbles: true}));
  await until(() => hasCell(doc, 'contact_name'), 'selected relation columns');
  picker.value = [...picker.options].find(o => o.value.endsWith('_spending')).value;
  picker.dispatchEvent(new doc.defaultView.Event('change', {bubbles: true}));
  await until(() => doc.querySelector('[aria-label="Outgoing references"] button'), 'account reference');
  doc.querySelector('[aria-label="Outgoing references"] button').click();
  await until(() => hasCell(doc, 'balance_usd'), 'related account columns');
  navigate(doc, 'CI/CD');
  await until(() => hasCell(doc, 'Verify') && hasCell(doc, 'Preview'), 'synthetic jobs and deployments');
});

test('unreadable or obsolete saved workspace data does not block a deep link', async t => {
  for (const value of ['[', '{"collaborators":[["unknown", {}]]}']) {
    const {document: doc} = await mount(t, '/pages/people', [['atlas.pages.workspace.v1', value]]);
    await until(() => hasCell(doc, 'June Vale'), 'undamaged fixture');
  }
});

test('records entered in the original Pages preview remain available in the same tab', async t => {
  const note = 'Fold the last set of proofs before noon.';
  const data = {'morning-notes': [{id: '96e3a84e-b76a-43e6-8455-d8f12e645269', written_on: '2026-12-10', priority: note}]};
  const {document: doc} = await mount(t, '/pages/logs', [['atlas.pages.demo.v1', JSON.stringify(data)]]);
  await until(() => hasCell(doc, note), 'entry restored from the previous demo version');
});

test('Finance selects a new section, renders grouped spending and preserves the deep link', async t => {
  const {document: doc} = await mount(t, '/pages/finance');
  await until(() => hasCell(doc, 'Print fund'), 'account balances');
  const picker = doc.querySelector('main select');
  assert.equal(picker.value, 'accounts');
  picker.value = 'categories';
  picker.dispatchEvent(new doc.defaultView.Event('change', {bubbles: true}));
  await until(() => doc.querySelector('dl[aria-label="Spending by category"]')?.textContent.includes('Materials'), 'expense category totals');
  assert.equal(new URL(doc.location.href).searchParams.get('section'), 'categories');
  const {document: renewed} = await mount(t, '/pages/finance?section=categories');
  await until(() => renewed.querySelector('dl')?.textContent.includes('Postage'), 'grouped expenses after direct navigation');
  assert.doesNotMatch(renewed.querySelector('dl').textContent, /Sales/);
});
