import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { JSDOM } from 'jsdom';
import { createApp } from '../src/server/main.mjs';

const origin = 'http://atlas.test';

async function mountWorkspace(t, config, pathname = '/') {
  const app = await createApp({
    ATLAS_MODE: 'demo',
    ATLAS_CONFIG_DIR: fileURLToPath(config instanceof URL ? config : new URL('../examples/' + config, import.meta.url)),
  }, {
    fetchImpl: () => assert.fail('The demo made an external request.'),
  });

  // Exercise Atlas' actual HTTP handler, including static asset and API routes,
  // without requiring a local TCP listener or a database.
  async function request(input, options = {}) {
    const url = new URL(input, origin);
    assert.equal(url.origin, origin);
    const req = Readable.from(options.body ? [Buffer.from(options.body)] : []);
    Object.assign(req, {
      method: options.method ?? 'GET',
      url: url.pathname + url.search,
      headers: Object.fromEntries(new Headers(options.headers)),
    });
    const headers = new Headers();
    let status;
    let body;
    const res = {
      setHeader: (name, value) => headers.set(name, value),
      writeHead(code, values) {
        status = code;
        for (const [name, value] of Object.entries(values)) headers.set(name, value);
      },
      end(bytes) { body = bytes; },
    };
    await app(req, res);
    return new Response(body, { headers, status });
  }

  const html = await request(pathname);
  assert.equal(html.status, 200, 'Build the production client before running the DOM smoke test.');
  const dom = new JSDOM(await html.text(), {
    url: origin + pathname, runScripts: 'outside-only', pretendToBeVisual: true,
  });
  t.after(() => dom.window.close());
  const win = dom.window;
  Object.assign(win, { fetch: request, Headers, Response, Request, AbortController, AbortSignal, scrollTo() {} });
  const script = win.document.querySelector('script[type="module"][src]');
  assert.ok(script, 'Expected a bundled module entry in the production HTML.');
  const bundle = await request(script.src);
  assert.equal(bundle.status, 200);
  new Script(await bundle.text(), { filename: 'atlas-production-bundle.js' })
    .runInContext(dom.getInternalVMContext());
  return win;
}

async function until(condition, description) {
  const deadline = Date.now() + 5_000;
  while (!condition()) {
    if (Date.now() >= deadline) assert.fail('Timed out waiting for ' + description);
    await delay(10);
  }
}

function navigate(document, title) {
  const link = Array.from(document.querySelectorAll('nav a')).find(a => a.textContent === title);
  assert.ok(link, 'Missing navigation link for ' + title);
  link.click();
}

function enter(win, input, value) {
  // Set the value as a native keyboard edit would, bypassing React's value tracker.
  const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set;
  setter.call(input, value);
  input.dispatchEvent(new win.Event('input', { bubbles: true }));
}

function submit(win, form) {
  form.dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
}

test('compiled client displays the chart, composes views and saves a morning note', async t => {
  const win = await mountWorkspace(t, 'demo');
  const doc = win.document;
  await until(() => doc.querySelector('table td') && doc.querySelector('svg[role="img"]'), 'chart and history');
  assert.equal(doc.querySelector('h1').textContent, 'Weight');
  assert.match(doc.querySelector('svg[role="img"]').getAttribute('aria-label'), /Weight over time/);
  navigate(doc, 'Morning planning');
  await until(() => doc.body.textContent.includes('Review the cover proof') && doc.body.textContent.includes('Use recycled stock'), 'work and decisions');
  assert.doesNotMatch(doc.body.textContent, /Confirm print dimensions|Test the binding/);
  const priority = 'Reserve a quiet hour for the index.';
  const input = doc.querySelector('input[name="priority"]');
  enter(win, input, priority);
  submit(win, input.form);
  await until(() => doc.body.textContent.includes('Record saved.'), 'successful create');
  navigate(doc, 'Records');
  await until(() => [...doc.querySelectorAll('td')].some(cell => cell.textContent === priority), 'saved record in another view');
});

test('an independent runtime configuration renders Running with the same client', async t => {
  const win = await mountWorkspace(t, 'running', '/pages/running');
  const doc = win.document;
  await until(() => doc.querySelector('table td') && doc.querySelector('svg[role="img"]'), 'running history and chart');
  assert.equal(doc.querySelector('h1').textContent, 'Running');
  assert.match(doc.querySelector('svg[role="img"]').getAttribute('aria-label'), /Distance by run/);
  assert.doesNotMatch(doc.querySelector('nav').textContent, /Morning planning/);
});

test('People cancels edits, detects a stale version, refreshes and saves the reviewed draft', async t => {
  const win = await mountWorkspace(t, 'studio', '/pages/people');
  const doc = win.document;
  const contact = 'June Vale';
  const findRow = () => [...doc.querySelectorAll('tbody tr')].find(row => row.textContent.includes(contact));
  await until(() => findRow()?.querySelector('[aria-label="Edit record"]'), 'editable contact');

  async function startEdit() {
    findRow().querySelector('[aria-label="Edit record"]').click();
    await until(() => doc.querySelector('dialog input[name="discipline"]'), 'contact editor');
    return doc.querySelector('dialog input[name="discipline"]');
  }
  const dialogButton = label => [...doc.querySelectorAll('dialog button')].find(button => button.textContent.trim() === label);
  const draft = 'Independent publishing';
  let field = await startEdit();
  enter(win, field, draft);
  dialogButton('Cancel').click();
  await until(() => !doc.querySelector('dialog'), 'cancelled edit to close');
  assert.match(findRow().textContent, /Book design/);
  assert.ok(!findRow().textContent.includes(draft));

  field = await startEdit();
  enter(win, field, draft);
  // A second session changes the same row after the editor has read its version.
  const {rows} = await (await win.fetch('/api/views/collaborators/rows')).json();
  const original = rows.find(row => row.contact_name === contact);
  const concurrent = await win.fetch('/api/sources/collaborators/rows', {
    method: 'PATCH',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({identity: {id: original.id}, version: original.version_id, changes: {discipline: 'Letterpress'}}),
  });
  assert.equal(concurrent.status, 200);
  submit(win, field.form);
  await until(() => dialogButton('Refresh record'), 'stale write rejection');
  assert.equal(field.value, draft);
  assert.ok(!dialogButton('Save changes'));
  dialogButton('Refresh record').click();
  await until(() => doc.querySelector('dialog')?.textContent.includes('Letterpress'), 'latest saved value');
  assert.equal(field.value, draft);
  submit(win, field.form);
  await until(() => !doc.querySelector('dialog') && findRow()?.textContent.includes(draft), 'reviewed confirmation and row refresh');

  findRow().querySelector('[aria-label="Delete record"]').click();
  await until(() => dialogButton('Cancel'), 'delete confirmation');
  dialogButton('Cancel').click();
  await until(() => !doc.querySelector('dialog'), 'cancelled deletion');
  assert.ok(findRow()?.textContent.includes(draft));
});

test('duplicate rows in an unkeyed read-only source have independent detail positions and no write actions', async t => {
  const dir = await mkdtemp(join(tmpdir(),'atlas-archive-'));
  t.after(() => rm(dir,{recursive:true, force:true}));
  const source = {id:'imports', schema:'public', relation:'imports', fields:{'Legacy-Name':'text'}, identity:[], permissions:['read'], writable:[]};
  const view = {id:'items',source:'imports',select:['Legacy-Name'],order:[]};
  const config = {version:1, title:'Archive', timezone:'UTC', home:'archive', sources:[source],views:[view],pages:['archive']};
  await mkdir(join(dir,'pages'));
  await writeFile(join(dir,'atlas.json'),JSON.stringify(config));
  await writeFile(join(dir,'pages/archive.json'),JSON.stringify({id:'archive',title:'Archive',blocks:[{id:'items',title:'Archive items',type:'table',view:'items'}]}));
  await writeFile(join(dir,'seed.json'),JSON.stringify({imports:['Zed','Ada','Ada'].map(name=>({'Legacy-Name':name}))}));
  const {document: doc} = await mountWorkspace(t,pathToFileURL(dir));
  await until(() => doc.querySelectorAll('tbody tr').length === 3,'duplicate rows');
  assert.deepEqual([...doc.querySelectorAll('tbody tr td:first-child')].map(td=>td.textContent), ['Ada','Ada','Zed']);
  assert.match(doc.body.textContent,/without a unique key/);
  doc.querySelectorAll('button[aria-label="View details for Ada"]')[1].click();
  await until(() => doc.querySelector('dialog')?.textContent.includes('2 of 3'), 'correct occurrence of duplicate row');
  assert.equal(doc.querySelector('dialog dd').textContent,'Ada');
  assert.equal(doc.querySelector('[aria-label="Edit record"],[aria-label="Delete record"]'),null);
});
