import { blockTarget } from './helpers/block-target.mjs';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { JSDOM } from 'jsdom';
import { layoutOf } from '../src/server/navigation.mjs';
import { createApp } from '../src/server/main.mjs';
import { localFetch } from './helpers/local-http.mjs';
import { privateWorkspace } from './helpers/private-workspace.mjs';

const origin = 'https://atlas.test';

async function mountWorkspace(t, config, pathname = '/') {
  const app = await createApp({
    ATLAS_MODE: 'demo',
    ATLAS_CONFIG_DIR: fileURLToPath(config instanceof URL ? config : new URL('../examples/' + config, import.meta.url)),
  }, {
    fetchImpl: () => assert.fail('The demo made an external request.'),
  });

  return mountClient(t, localFetch(app, origin), pathname);
}

async function mountClient(t, request, pathname) {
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

test('private Node workspace verifies the owner before loading the mixed-date history', async t => {
  const { request, state } = await privateWorkspace(origin);
  const win = await mountClient(t, request, '/pages/weight');
  const doc = win.document;
  await until(() => doc.querySelector('[name=email]'), 'login');
  const login = email => {
    enter(win, doc.querySelector('[name=email]'), email);
    enter(win, doc.querySelector('[name=password]'), 'fixture-only');
    submit(win, doc.querySelector('form'));
  };
  login('guest@example.invalid');
  await until(() => doc.querySelector('[role=alert]')?.textContent.includes('does not own'), 'owner rejection');
  assert.equal(state.reads.length, 0);
  login('owner@example.invalid');
  await until(() => doc.querySelector('svg[role=img]') && doc.querySelector('tbody td'), 'authenticated chart and history');
  assert.equal(doc.querySelector('.chart-summary strong').textContent.trim(), '162.25');
  assert.ok(state.reads.some(read => read.offset === 100));
  assert.equal(doc.querySelectorAll('tbody tr').length, 25);
  state.expired = true;
  doc.querySelector('button.refresh').click();
  await until(() => doc.querySelector('[name=email]'), 'expired session');
  assert.equal(win.sessionStorage.length, 0);
  assert.equal(doc.querySelector('table'), null);
});

if (process.env.ATLAS_TEST_CONFIG_DIR) {
  test('local operator configuration renders each page and section without a listener', async t => {
    const { request, config } = await privateWorkspace(origin, process.env.ATLAS_TEST_CONFIG_DIR);
    const win = await mountClient(t, request, '/');
    const doc = win.document;
    await until(() => doc.querySelector('[name=email]'), 'login');
    enter(win, doc.querySelector('[name=email]'), 'owner@example.invalid');
    enter(win, doc.querySelector('[name=password]'), 'fixture-only');
    submit(win, doc.querySelector('form'));
    await until(() => doc.querySelector('nav'), 'workspace navigation');
    for (const page of config.pages) {
      const path = '/pages/' + page.id;
      doc.querySelector('nav a[href="' + path + '"]').click();
      await until(() => win.location.pathname === path && doc.querySelector('h1')?.textContent === page.title, path);
      for (const block of page.blocks) {
        if (layoutOf(page) === 'capture') {
          doc.querySelectorAll('.capture-options button')[page.blocks.indexOf(block)].click();
        } else if (layoutOf(page) !== 'dashboard') {
          const picker = doc.querySelector('.section-picker select');
          picker.value = block.id;
          picker.dispatchEvent(new win.Event('change', { bubbles: true }));
        }
        const target = blockTarget(block);
        await until(() => [...doc.querySelectorAll('.panel')].some(panel =>
          panel.querySelector('h2')?.textContent === block.title && panel.querySelector(target)
        ), path + '/' + block.id);
      }
      assert.equal(doc.querySelector('[role=alert]'), null, path);
    }
  });
}

function byButton(doc,label){
  const node=[...doc.querySelectorAll('button')].find(item=>item.textContent.trim()===label);
  assert.ok(node,'Missing button '+label);
  return node;
}
function choose(win,select,value) {
  select.value=value;
  select.dispatchEvent(new win.Event('change',{bubbles:true}));
}

test('full workspace opens Home, remembers dashboard layout and changes navigation groups',async t=>{
  const win=await mountWorkspace(t,'workspace');
  const doc=win.document;
  await until(()=>doc.querySelector('.balance strong')&&doc.querySelectorAll('.preview li').length>=8,'Home data');
  assert.equal(win.location.pathname,'/pages/home');
  assert.equal(doc.querySelector('.balance strong').textContent,'$650.92');
  assert.match(doc.querySelector('.preview-tasks').textContent,/Deliver the revised layout/);
  assert.doesNotMatch(doc.querySelector('.preview-tasks').textContent,/Confirm print dimensions/);
  byButton(doc,'Edit layout').click();
  await until(()=>doc.querySelector('.layout-tools'),'layout editor');
  doc.querySelector('[aria-label="Move Account balances earlier"]').click();
  await until(()=>doc.querySelector('.block-slot .preview-accounts')&&doc.querySelector('.block-slot').querySelector('.preview-accounts'),'moved block');
  choose(win,doc.querySelector('[aria-label="Width of Account balances"]'),'12');
  await until(()=>doc.querySelector('.block-slot').style.getPropertyValue('--span')==='12','full width');
  navigate(doc,'People');
  await until(()=>doc.querySelector('table'),'contacts');
  navigate(doc,'Home');
  await until(()=>doc.querySelector('.block-slot')?.querySelector('.preview-accounts'),'saved order');
  assert.equal(doc.querySelector('.block-slot').style.getPropertyValue('--span'),'12');
  doc.querySelector('[aria-label="Organize pages"]').click();
  await until(()=>doc.querySelector('.group-editor input'),'page organizer');
  enter(win,doc.querySelector('.group-editor input'),'Health');
  submit(win,doc.querySelector('.group-editor form'));
  await until(()=>doc.querySelector('nav[aria-label="Health"] a')?.textContent==='Weight','new group');
  doc.querySelector('[aria-label="Collapse sidebar"]').click();
  await until(()=>doc.querySelector('.shell.rail'),'collapsed sidebar');
});

test('Capture saves through the configured form and the new entry is searchable across tables',async t=>{
  const win=await mountWorkspace(t,'workspace','/pages/capture');
  const doc=win.document;
  await until(()=>doc.querySelector('.capture-options'),'capture choices');
  byButton(doc,'Write a morning note').click();
  await until(()=>doc.querySelector('[name=priority]'),'selected note');
  const message='Check the blue notebook';
  enter(win,doc.querySelector('[name=priority]'),message);
  submit(win,doc.querySelector('.entry-form'));
  await until(()=>doc.querySelector('.success-text'),'note confirmation');
  assert.match(win.location.search,/section=morning-planning.note/);
  doc.querySelector('[aria-label="Search workspace records"]').click();
  await until(()=>doc.querySelector('.workspace-search input'),'search dialog');
  enter(win,doc.querySelector('.workspace-search input'),'BLUE notebook');
  await until(()=>!doc.querySelector('.workspace-search .primary').disabled,'search enabled');
  submit(win,doc.querySelector('.workspace-search form'));
  await until(()=>doc.querySelector('.workspace-search [role=status]')?.textContent.includes('Complete'),'global search complete');
  const result=doc.querySelector('.search-results button');
  assert.match(result.textContent,/Check the blue notebook/);
  result.click();
  await until(()=>doc.querySelector('.atlas-record-details'),'read-only inspector');
  assert.ok(doc.querySelector('.atlas-record-details').textContent.includes(message));
  assert.equal(doc.querySelector('.atlas-record-details [aria-label="Edit record"]'),null);
  assert.ok(!JSON.stringify(win.localStorage).includes(message));
});

test('table finder, column controls, saved filters and loaded-row sorting work together',async t=>{
  const win=await mountWorkspace(t,'workspace','/pages/tables');
  const doc=win.document;
  await until(()=>doc.querySelector('tbody tr'),'one table');
  assert.equal(doc.querySelectorAll('.table-panel').length,1);
  const finder=doc.querySelector('[aria-label="Find a table"]');
  enter(win,finder,'peop');
  await until(()=>doc.querySelector('.finder-results button'),'filtered picker');
  doc.querySelector('.finder-results button').click();
  await until(()=>doc.querySelector('tbody')?.textContent.includes('June Vale'),'people records');
  assert.equal(win.location.search,'?section=collaborators');
  byButton(doc,'Columns').click();
  await until(()=>doc.querySelector('.toggle-column'),'column list');
  doc.querySelectorAll('.toggle-column input')[2].click();
  await until(()=>doc.querySelectorAll('thead th').length===3,'date column hidden');
  const resize=doc.querySelector('[aria-label="Resize Contact name"]');
  resize.dispatchEvent(new win.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  await until(()=>doc.querySelector('table.sized-table'),'resized table');
  byButton(doc,'Filter').click();
  await until(()=>doc.querySelector('[aria-label="Filter value"]'),'filter control');
  choose(win,doc.querySelector('.tool-panel select'),'all');
  await until(()=>doc.querySelector('[placeholder="Search loaded rows"]')&&doc.querySelector('tbody tr'),'all rows scope');
  enter(win,doc.querySelector('[aria-label="Filter value"]'),'June');
  await until(()=>doc.querySelectorAll('tbody tr').length===1,'single match');
  doc.querySelector('.record-sort').click();
  await until(()=>doc.querySelector('th[aria-sort=ascending]'),'sort by name');
  byButton(doc,'Views').click();
  await until(()=>doc.querySelector('[aria-label="View name"]'),'save view form');
  enter(win,doc.querySelector('[aria-label="View name"]'),'Designers');
  await until(()=>!doc.querySelector('.tool-panel .primary').disabled,'enabled save');
  submit(win,doc.querySelector('.tool-panel form'));
  await until(()=>doc.querySelector('.saved-view'),'stored view');
  byButton(doc,'Default view').click();
  await until(()=>doc.querySelectorAll('tbody tr').length>1,'default restored');
  byButton(doc,'Designers').click();
  await until(()=>doc.querySelectorAll('tbody tr').length===1&&doc.querySelector('th[aria-sort=ascending]'),'saved view applied');
  assert.equal(doc.querySelectorAll('thead th').length,3);
  assert.match(doc.querySelector('tbody').textContent,/June Vale/);
});

test('switching chart units and trend does not change the form or underlying values',async t=>{
  const win=await mountWorkspace(t,'workspace','/pages/weight');
  const doc=win.document;
  await until(()=>doc.querySelector('.average-line')&&doc.querySelector('tbody'),'trend');
  const chart=()=>doc.querySelector('.chart-summary strong').textContent;
  const original=doc.querySelector('tbody').textContent;
  assert.equal(chart(),'71.7kg');
  choose(win,doc.querySelector('.weight-options select'),'lb');
  await until(()=>chart()==='158.07lb','converted value');
  assert.equal(doc.querySelector('tbody').textContent,original);
  assert.ok(doc.querySelector('input[name=weight_kg]'));
  doc.querySelector('.weight-options input').click();
  await until(()=>!doc.querySelector('.average-line'),'hidden trend');
  assert.ok(doc.querySelector('.series-line'));
});

test('workspace search finds a record beyond the first batch without enabling private writes', async t => {
  const {request,state}=await privateWorkspace(origin);
  const win=await mountClient(t,request,'/pages/weight');
  const doc=win.document;
  await until(()=>doc.querySelector('[name=email]'),'login');
  enter(win,doc.querySelector('[name=email]'),'owner@example.invalid');
  enter(win,doc.querySelector('[name=password]'),'fixture-only');
  submit(win,doc.querySelector('form'));
  await until(()=>doc.querySelector('.chart-summary strong'),'private weight chart');
  assert.equal(doc.querySelector('.chart-summary strong').textContent.trim(),'162.25');
  assert.equal(doc.querySelector('.weight-options select').value,'');
  choose(win,doc.querySelector('.weight-options select'),'lb');
  await until(()=>doc.querySelector('.chart-summary strong').textContent.includes('lb'),'declared stored unit');
  assert.equal(doc.querySelector('.chart-summary strong').textContent.trim(),'162.25lb');
  state.reads.length=0;
  doc.querySelector('[aria-label="Search workspace records"]').click();
  await until(()=>doc.querySelector('.workspace-search input'),'open search');
  enter(win,doc.querySelector('.workspace-search input'),'2025-08-01');
  await until(()=>!doc.querySelector('.workspace-search .primary').disabled,'search ready');
  submit(win,doc.querySelector('.workspace-search form'));
  await until(()=>doc.querySelector('.search-results button'),'second batch result');
  assert.deepEqual(state.reads.map(r=>r.offset),[0,100]);
  assert.match(doc.querySelector('.search-results button').textContent,/2025-08-01/);
  assert.equal(doc.querySelector('.entry-form'),null);
});

test('generated Home and Capture deep links exist only in workspaces that provide them',async()=>{
  const full = localFetch(await createApp({ATLAS_MODE:'demo',ATLAS_CONFIG_DIR:'examples/workspace'}), origin);
  const running = localFetch(await createApp({ATLAS_MODE:'demo',ATLAS_CONFIG_DIR:'examples/running'}), origin);
  for (const path of ['/pages/home','/pages/capture']) {
    assert.equal((await full(path)).status,200);
    assert.equal((await running(path)).status,404);
  }
});

test('workspace search covers rows outside a filtered table without repeating shared matches', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-filtered-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = {
    id: 'books', schema: 'public', relation: 'books', fields: {title: 'text'},
    identity: [], permissions: ['read'], writable: [],
  };
  const all = {id: 'all', source: 'books', select: ['title'], order: []};
  const first = {...all, id: 'first', filters: [{field: 'title', op: 'eq', value: 'Atlas One'}]};
  const config = {
    version: 1, title: 'Books', timezone: 'UTC', home: 'tables',
    sources: [source], views: [first, all], pages: ['tables'],
  };
  await mkdir(join(dir, 'pages'));
  await writeFile(join(dir, 'atlas.json'), JSON.stringify(config));
  await writeFile(join(dir, 'pages/tables.json'), JSON.stringify({
    id: 'tables', title: 'Tables', blocks: [{id: 'books', title: 'Books', type: 'table', view: 'first'}],
  }));
  await writeFile(join(dir, 'seed.json'), JSON.stringify({books: [{title:'Atlas One'}, {title:'Atlas Two'}]}));
  const win = await mountWorkspace(t, pathToFileURL(dir));
  const doc = win.document;
  await until(() => doc.querySelector('tbody td'), 'filtered books');
  assert.equal(doc.querySelectorAll('tbody tr').length, 1);
  const manifest = await (await win.fetch('/api/manifest')).json();
  assert.ok(!Object.hasOwn(manifest.views[0], 'filters'));
  doc.querySelector('[aria-label="Search workspace records"]').click();
  await until(() => doc.querySelector('.workspace-search input'), 'search dialog');
  enter(win, doc.querySelector('.workspace-search input'), 'Atlas');
  await until(() => !doc.querySelector('.workspace-search .primary').disabled, 'search enabled');
  submit(win, doc.querySelector('.workspace-search form'));
  await until(() => doc.querySelector('.workspace-search [role=status]')?.textContent.includes('Complete'), 'results');
  const titles = [...doc.querySelectorAll('.search-results strong')].map(node => node.textContent);
  assert.deepEqual(titles.sort(), ['Atlas One', 'Atlas Two']);
});

test('table display choices persist by view, reset independently and preserve record details', async t => {
  const win = await mountWorkspace(t, 'workspace', '/pages/tables?section=work-items');
  const doc = win.document;
  const picker = () => doc.querySelector('[aria-label="Table section"]');
  await until(() => doc.querySelector('.record-status.complete'), 'work statuses');
  assert.equal(doc.querySelector('.record-status.complete').textContent, 'Done');
  assert.equal(doc.querySelector('.record-status.active').textContent, 'Open');
  assert.equal(doc.querySelector('.record-count').textContent, '5 records');
  const title = doc.querySelector('td.primary-field').textContent;
  byButton(doc, 'Columns').click();
  await until(() => doc.querySelector('.table-display'), 'display options');
  for (const setting of doc.querySelectorAll('.table-display input')) {
    setting.click();
    await until(() => setting.checked, 'display option applied');
  }
  const customized = () => doc.querySelector('.table-scroll.compact-rows.full-text');
  await until(customized, 'compact full text');
  choose(win, picker(), 'movies');
  await until(() => doc.querySelector('[aria-label="Movies"] tbody'), 'movies');
  assert.ok(!customized());
  choose(win, picker(), 'work-items');
  await until(() => customized()?.querySelector('tbody'), 'restored display');
  doc.querySelector('td.primary-field .cell-text').click();
  await until(() => doc.querySelector('.atlas-record-details[open]'), 'details open');
  assert.equal(doc.querySelector('dialog h2').textContent, title);
  doc.querySelector('[aria-label="Close record details"]').click();
  await until(() => !doc.querySelector('dialog'), 'details closed');
  byButton(doc, 'Columns').click();
  await until(() => doc.querySelector('.table-display'), 'display options reopened');
  byButton(doc, 'Reset columns').click();
  await until(() => !customized(), 'default display');
  assert.equal(doc.querySelectorAll('.table-display input:checked').length, 0);
});

test('the narrow list and full table share sort order and search results', async t => {
  const win = await mountWorkspace(t, 'workspace', '/pages/tables?section=spending');
  const doc = win.document;
  await until(() => doc.querySelector('.narrow-list tbody td'), 'transactions');
  const sort = doc.querySelector('[aria-label="Sort Transactions"]');
  const option = [...sort.options].find(item => item.textContent === 'Amount (USD) ↓');
  choose(win, sort, option.value);
  const first = () => doc.querySelector('td.primary-field').textContent;
  await until(() => first() === 'January print orders', 'highest amount first');
  assert.equal(doc.querySelector('td.summary-field').dataset.unit, 'USD');
  doc.querySelector('[aria-label="Show table"]').click();
  await until(() => !doc.querySelector('.narrow-list'), 'grid mode');
  assert.match(doc.querySelector('th[aria-sort="descending"]').textContent, /Amount/);
  assert.equal(first(), 'January print orders');
  enter(win, doc.querySelector('.atlas-record-search input'), 'workshop');
  await until(() => doc.querySelectorAll('tbody tr').length === 1, 'filtered grid');
  doc.querySelector('[aria-label="Show list"]').click();
  await until(() => doc.querySelector('.narrow-list'), 'list mode');
  assert.equal(first(), 'Workshop ticket');
  assert.equal(doc.querySelector('[aria-label="Sort Transactions"]').value, option.value);
});

test('a committed create with a truncated response keeps the draft and never retries', async t => {
  const app = await createApp({ ATLAS_MODE: 'demo', ATLAS_CONFIG_DIR: 'examples/demo' });
  const request = localFetch(app, origin);
  let creates = 0;
  const win = await mountClient(t, async (path, options) => {
    const response = await request(path, options);
    if (options?.method !== 'POST') return response;
    assert.equal(response.status, 201);
    creates++;
    return new Response('{', { status: 201 });
  }, '/pages/morning-planning');
  const doc = win.document;
  await until(() => doc.querySelector('input[name=priority]'), 'draft form');
  const input = doc.querySelector('input[name=priority]');
  const draft = 'Review the fixture';
  enter(win, input, draft);
  submit(win, input.form);
  await until(() => doc.body.textContent.includes('Save could not be confirmed'), 'uncertain create');
  assert.equal(input.value, draft);
  assert.equal(input.disabled, true);
  submit(win, input.form);
  assert.doesNotMatch(doc.body.textContent, /Record saved/);
  navigate(doc, 'Records');
  await until(() => [...doc.querySelectorAll('td')].some(cell => cell.textContent === draft), 'committed draft');
  assert.equal(creates, 1);
});

test('the dashboard stops when the first five qualifying tasks are available', async t => {
  const request = localFetch(await createApp({ ATLAS_MODE: 'demo', ATLAS_CONFIG_DIR: 'examples/workspace' }), origin);
  let reads = 0;
  const win = await mountClient(t, (input, options) => {
    const url = new URL(input, origin);
    if (url.pathname !== '/api/views/all-work/rows') return request(input, options);
    reads++;
    assert.equal(url.searchParams.get('upcoming'), '1');
    assert.equal(url.searchParams.get('offset'), '0');
    const rows = Array.from({ length: 7 }, (_, i) => ({
      task: 'Preview ' + i, due_at: '2099-01-15T12:00:00Z', status: i === 0 ? ' Complete ' : 'Open',
    }));
    return Response.json({ rows, hasMore: true });
  }, '/pages/home');
  const items = () => [...win.document.querySelectorAll('.preview-tasks li .preview-name')].map(el => el.textContent);
  await until(() => items().length === 5, 'five preview tasks');
  assert.deepEqual(items(), ['Preview 1', 'Preview 2', 'Preview 3', 'Preview 4', 'Preview 5']);
  assert.equal(reads, 1);
});

test('the preview counts only displayable open tasks and keeps the raw page offset', async t => {
  const request = localFetch(await createApp({ ATLAS_MODE: 'demo', ATLAS_CONFIG_DIR: 'examples/workspace' }), origin);
  const offsets = [];
  const win = await mountClient(t, (input, options) => {
    const url = new URL(input, origin);
    if (url.pathname !== '/api/views/all-work/rows') return request(input, options);
    const offset = Number(url.searchParams.get('offset'));
    offsets.push(offset);
    const rows = Array.from({ length: 5 }, (_, i) => ({
      task: 'Task ' + (offset + i), due_at: offset + i === 0 ? null : '2099-01-15T12:00:00Z',
    }));
    return Response.json({ rows, hasMore: true });
  }, '/pages/home');
  const items = () => [...win.document.querySelectorAll('.preview-tasks .preview-name')].map(el => el.textContent);
  await until(() => items().length > 0, 'preview tasks');
  assert.deepEqual(items(), ['Task 1', 'Task 2', 'Task 3', 'Task 4', 'Task 5']);
  assert.deepEqual(offsets, [0, 5]);
});

test('a capped preview with only closed tasks does not claim there are no upcoming tasks', async t => {
  const request = localFetch(await createApp({ ATLAS_MODE: 'demo', ATLAS_CONFIG_DIR: 'examples/workspace' }), origin);
  let reads = 0;
  const win = await mountClient(t, (input, options) => {
    if (new URL(input, origin).pathname !== '/api/views/all-work/rows') return request(input, options);
    reads++;
    const rows = Array(100).fill({ due_at: '2099-01-15T12:00:00Z', status: 'Done' });
    return Response.json({ rows, hasMore: true });
  }, '/pages/home');
  const panel = () => win.document.querySelector('.preview-tasks')?.textContent;
  await until(() => panel()?.includes('Task list incomplete'), 'incomplete task warning');
  assert.doesNotMatch(panel(), /No upcoming tasks/);
  assert.equal(reads, 50);
});

test('fresh login verifies the manifest once and delayed sign-out errors stay with the correct login', async t => {
  const { request } = await privateWorkspace(origin);
  let manifests = 0;
  let rejectLogout;
  const win = await mountClient(t, async (input, options) => {
    const url = new URL(input, origin);
    if (url.pathname === '/api/manifest') {
      manifests++;
      if (manifests === 1) return Response.json({});
    }
    if (url.pathname === '/auth/v1/logout' && manifests > 1) {
      return new Promise(resolve => {
        rejectLogout = () => resolve(new Response(null, { status: 503 }));
      });
    }
    return request(input, options);
  }, '/pages/weight');
  const doc = win.document;
  const login = async (password = 'fixture-only') => {
    await until(() => doc.querySelector('[name=email]'), 'signed-out screen');
    enter(win, doc.querySelector('[name=email]'), 'owner@example.invalid');
    enter(win, doc.querySelector('[name=password]'), password);
    submit(win, doc.querySelector('form'));
  };
  await login();
  await until(() => doc.querySelector('[role=alert]')?.textContent.includes('incomplete manifest'), 'invalid manifest');
  assert.equal(win.sessionStorage.length, 0);
  await login();
  await until(() => doc.querySelector('tbody td'), 'authorized workspace');
  assert.equal(manifests, 2);
  doc.querySelector('[aria-label="Sign out"]').click();
  await until(() => doc.querySelector('[name=email]') && rejectLogout, 'immediate local logout');
  assert.equal(win.sessionStorage.length, 0);
  await login('incorrect');
  await until(() => doc.body.textContent.includes('Sign-in failed'), 'failed sign-in');
  rejectLogout();
  await until(() => doc.body.textContent.includes('could not confirm'), 'logout warning');
  byButton(doc, 'Dismiss').click();
  await until(() => !doc.body.textContent.includes('could not confirm'), 'dismissed warning');
  await login();
  await until(() => doc.querySelector('tbody td'), 'next session');
  assert.equal(manifests, 3);
  rejectLogout = null;
  doc.querySelector('[aria-label="Sign out"]').click();
  await until(() => doc.querySelector('[name=email]') && rejectLogout, 'second local logout');
  await login();
  await until(() => doc.querySelector('tbody td'), 'another session');
  rejectLogout();
  await delay(20);
  assert.ok(doc.querySelector('tbody td'));
  assert.equal(doc.querySelector('[role=alert]'), null);
  assert.equal(manifests, 4);
});
