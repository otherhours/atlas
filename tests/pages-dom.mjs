import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { Script } from 'node:vm';
import { JSDOM } from 'jsdom';

const output = new URL('../dist-pages/', import.meta.url);
const origin = 'https://atlas.example';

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

test('Pages demo opens Weight and includes a visible measurement history and chart', async t => {
  const {document: doc} = await mount(t, '/');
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
  navigate(doc, 'Records');
  await until(() => hasCell(doc, note), 'saved note on Records');

  const storage = Object.entries(win.sessionStorage);
  const reloaded = await mount(t, '/pages/records', storage);
  await until(() => hasCell(reloaded.document, note), 'note after reloading the same tab');
  const visitor = await mount(t, '/pages/records');
  await until(() => hasCell(visitor.document, 'Review the print samples in daylight.'), 'independent visitor records');
  assert.ok(!hasCell(visitor.document, note), 'A fresh visitor must not see another tab’s note');
});
