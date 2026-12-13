import {fixtureToken} from './helpers/assurance.mjs';
import {after, before, test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {Script} from 'node:vm';
import {JSDOM} from 'jsdom';
import {buildLivePages} from '../scripts/build-live-pages.mjs';

const site = 'https://atlas-live.example';
const database = 'https://testing.supabase.invalid';
const ownerId = '00000000-0000-4000-8000-000000000001';
const ownerToken = fixtureToken(ownerId);
const contactId = '00000000-0000-4000-8000-000000000002';
const version = '00000000-0000-4000-8000-000000000003';
const baseEnv = {ATLAS_OWNER_ID:ownerId,SUPABASE_URL:database,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_example'};
let output;
let worker;
let assets;

before(async () => {
  output = await mkdtemp(join(tmpdir(),'atlas-edge-'));
  await buildLivePages({configDir:'examples/studio',outDir:output,logLevel:'silent'});
  const source = await readFile(join(output,'_worker.js'));
  worker = (await import('data:text/javascript;base64,' + source.toString('base64'))).default;
  assets = {async fetch(request) {
    const path = new URL(request.url).pathname;
    const html = path === '/';
    try {
      return new Response(await readFile(join(output,html ? 'index.html' : path.slice(1))), {
        headers: {'Content-Type':html ? 'text/html' : 'application/javascript'}});
    } catch { return new Response(null,{status:404}); }
  }};
});
after(async () => { if (output) await rm(output,{recursive:true,force:true}); });

function dispatch(path, options = {}, env = baseEnv) {
  return worker.fetch(new Request(new URL(path,site),options),{...env,ASSETS:assets});
}

test('built live worker fails closed and never serves its server bundle or mappings as assets',async t=>{
  t.mock.method(globalThis,'fetch',()=>assert.fail('Unexpected upstream request'));
  const unavailable = await dispatch('/api/manifest',{}, {ATLAS_MODE:'demo'});
  assert.equal(unavailable.status,503);
  const pending = {...baseEnv, ATLAS_OWNER_ID:''};
  assert.equal((await dispatch('/pages/people', {}, pending)).status, 200);
  assert.equal((await dispatch('/api/session-config', {}, pending)).status, 200);
  assert.equal((await dispatch('/api/manifest', {}, pending)).status, 401);
  const candidate = {headers:{Authorization:'Bearer unassigned'}};
  for (const path of ['/api/manifest', '/api/modules/database-map', '/api/views/weight-history/rows']) {
    assert.equal((await dispatch(path, candidate, pending)).status, 503);
  }
  assert.equal((await dispatch('/api/sources/contacts/rows', {...candidate, method:'POST'}, pending)).status, 503);
  assert.equal((await dispatch('/api/manifest')).status,401);
  assert.equal((await dispatch('/_worker.js')).status,404);
  assert.equal((await dispatch('/atlas.json')).status,404);
  const session = await dispatch('/api/session-config');
  assert.deepEqual(await session.json(),{mode:'supabase',url:database,publishableKey:baseEnv.SUPABASE_PUBLISHABLE_KEY});
  assert.equal(session.headers.get('Cache-Control'),'no-store');
  const shell = await dispatch('/pages/people');
  assert.equal(shell.status,200);
  assert.ok(shell.headers.get('Content-Security-Policy').includes("connect-src 'self' " + database + ';'));
  const src = (await shell.text()).match(/<script[^>]* src="([^"]+)"/)[1];
  assert.doesNotMatch(await (await dispatch(src)).text(),/studio_collaborators|sb_publishable_example|June Vale/);
});

test('compiled sign-in client and live worker authenticate the owner and enforce guarded CRUD',async t=>{
  let changed = false;
  const calls = [];
  const person = {id:contactId, version_id:version, contact_name:'Aster',discipline:'Design',last_contact:'2026-12-01'};
  t.mock.method(globalThis,'fetch',async (target,options={})=>{
    const url = new URL(target);
    assert.equal(url.origin,database);
    const headers = new Headers(options.headers);
    calls.push(url.pathname);
    if (url.pathname === '/auth/v1/token') {
      const params = JSON.parse(options.body);
      if (params.password !== 'fixture-pass') return Response.json({},{status:400});
      return Response.json({access_token:params.email === 'owner@example.invalid' ? ownerToken : 'other',refresh_token:'fixture-refresh',expires_in:3600});
    }
    const token = headers.get('Authorization');
    if (url.pathname === '/auth/v1/logout') return new Response(null, {status:204});
    if (url.pathname === '/auth/v1/user') return Response.json({id:token === 'Bearer ' + ownerToken ? ownerId : contactId});
    assert.equal(token,'Bearer ' + ownerToken);
    assert.equal(headers.get('apikey'),baseEnv.SUPABASE_PUBLISHABLE_KEY);
    if (url.pathname === '/rest/v1/atlas_sample_weights' && options.method === 'POST') {
      return Response.json([{...JSON.parse(options.body),id:contactId}]);
    }
    assert.equal(url.pathname,'/rest/v1/studio_collaborators');
    if (options.method === 'PATCH' || options.method === 'DELETE') {
      assert.equal(url.searchParams.get('id'),'eq.' + contactId);
      assert.equal(url.searchParams.get('version_id'),'eq.' + (changed ? ownerId : version));
      assert.match(headers.get('Prefer'),/max-affected=1/);
      changed = true;
      return Response.json(options.method === 'PATCH' ? {...person,version_id:ownerId,...JSON.parse(options.body)} : {id:contactId});
    }
    return Response.json([person],{headers:{'Content-Range':'0-0/1'}});
  });
  const browserFetch = (path,options={})=>{
    const target = new URL(path,site);
    return target.origin === site ? dispatch(target,options) : fetch(target,options);
  };
  const dom = new JSDOM(await (await dispatch('/pages/people')).text(),{
    url:site + '/pages/people',runScripts:'outside-only',pretendToBeVisual:true
  });
  t.after(()=>dom.window.close());
  const win = dom.window;
  Object.assign(win,{fetch:browserFetch,Headers,Request,Response,AbortController,AbortSignal,scrollTo(){}});
  const doc = win.document;
  const script = await dispatch(doc.querySelector('script[type="module"]').src);
  new Script(await script.text()).runInContext(dom.getInternalVMContext());
  async function until(predicate) {
    const deadline = Date.now() + 4000;
    while (!predicate()) {
      if (Date.now() > deadline) assert.fail('Unexpected client state: ' + doc.body.textContent);
      await delay(10);
    }
  }
  function login(email,password) {
    doc.querySelector('[name=email]').value = email;
    doc.querySelector('[name=password]').value = password;
    doc.querySelector('form').dispatchEvent(new win.Event('submit',{bubbles:true,cancelable:true}));
  }
  await until(()=>doc.querySelector('[name=email]'));
  login('owner@example.invalid','incorrect');
  await until(()=>doc.querySelector('[role=alert]')?.textContent.includes('Sign-in failed'));
  login('other@example.invalid','fixture-pass');
  await until(()=>doc.querySelector('[role=alert]')?.textContent.includes('does not own'));
  assert.ok(!calls.some(path=>path.startsWith('/rest/')));
  login('owner@example.invalid','fixture-pass');
  await until(()=>doc.querySelector('tbody')?.textContent.includes('Aster'));
  assert.equal(doc.querySelector('h1').textContent,'People');

  const headers = {Authorization:'Bearer ' + ownerToken,'Content-Type':'application/json'};
  async function change(source,method,payload) {
    return dispatch('/api/sources/' + source + '/rows',{method,headers,body:JSON.stringify(payload)});
  }
  assert.equal((await change('weights','POST',{record:{measured_on:'2026-12-01',weight_kg:70}})).status,201);
  const bad = await change('collaborators','PATCH',{identity:{id:contactId},version,changes:{unlisted:'invalid'}});
  assert.equal(bad.status,400);
  const edit = await change('collaborators','PATCH',{identity:{id:contactId},version,changes:{discipline:'Publishing'}});
  assert.equal((await edit.json()).row.discipline,'Publishing');
  assert.equal((await change('collaborators','DELETE',{identity:{id:contactId},version:ownerId})).status,200);
});
