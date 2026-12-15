import test from 'node:test';
import assert from 'node:assert/strict';
import {createModules} from '../src/modules/index.mjs';

test('opt-in demo modules perform no outbound requests', async () => {
  let calls = 0;
  const network = () => {calls++; throw new Error('unexpected network');};
  for (const env of [{},{ATLAS_MODE:'demo', ATLAS_GITLAB_CI:'1'},{ATLAS_MODE:'supabase', ATLAS_DEMO_MODULES:'1'},{ATLAS_MODE:'invalid'}]) {
    const modules = createModules(env, network);
    assert.equal(modules.list().length, 0);
    await assert.rejects(modules.read('database-map'), {status:404});
  }
  const modules = createModules({ATLAS_MODE:'demo', ATLAS_DEMO_MODULES:'1'}, network);
  assert.equal(modules.list().length, 2);
  const data = await modules.read('database-map');
  assert.equal(data.tables[1].relationships[0].targetColumns.length, 2);
  assert.equal((await modules.read('ci-cd')).projects[0].pipeline.status, 'success');
  assert.equal(calls, 0);
});

const liveMap = {ATLAS_MODE:'supabase', ATLAS_DATABASE_MAP:'1', ATLAS_MAP_PROJECT_REF:'abcdef1234567890abcd', ATLAS_MAP_ACCESS_TOKEN:'synthetic'};
test('map uses one fixed read-only metadata query and projects trusted fields', async () => {
  let calls = 0;
  const modules = createModules(liveMap, async (url, options) => {
    calls++;
    assert.equal(url, 'https://api.supabase.com/v1/projects/abcdef1234567890abcd/database/query/read-only');
    assert.equal(options.redirect, 'manual');
    const {query, parameters} = JSON.parse(options.body);
    assert.match(query, /n\.nspname = \$1/);
    assert.deepEqual(parameters, ['public']);
    return Response.json([{name:'segments', kind:'r', rls:true, columns:['id','a','b'], types:['uuid','integer','integer'], primary_columns:['id'], privateValue:'excluded',
      relationships:[{name:'ref', target:'targets',columns:['a','b'],targetColumns:['x','y'],details:'excluded'}]}]);
  });
  const [first, second] = await Promise.all([modules.read('database-map'), modules.read('database-map')]);
  assert.deepEqual(first, second);
  assert.deepEqual(first.tables[0].relationships[0].targetColumns,['x','y']);
  assert.ok(!JSON.stringify(first).includes('excluded'));
  await modules.read('database-map');
  assert.equal(calls,1);
});

test('missing map config, invalid upstream and missing module yield bounded errors', async () => {
  const missing = createModules({...liveMap, ATLAS_MAP_ACCESS_TOKEN:''}, () => assert.fail());
  await assert.rejects(missing.read('database-map'),{status:503});
  const broken = createModules(liveMap, () => Response.json({detail:'internal value'}, {status:400}));
  await assert.rejects(broken.read('database-map'),{status:502, message:'Module data is temporarily unavailable.'});
  await assert.rejects(broken.read('anything'),{status:404});
});

test('CI only queries configured project IDs and projects whitelisted fields',async () => {
  const urls = [];
  const modules = createModules({ATLAS_MODE:'supabase',ATLAS_GITLAB_CI:'1',ATLAS_CI_ACCESS_TOKEN:'fiction',ATLAS_CI_PROJECT_IDS:'101,102'}, url => {
    urls.push(url);
    if (url.endsWith('/102')) return Response.json({}, {status:404});
    if (url.endsWith('/101')) return Response.json({path_with_namespace:'example/app',default_branch:'main'});
    if (url.includes('/pipelines?')) return Response.json([{id:9,status:'success',private:'excluded'}]);
    if (url.includes('/jobs?')) return Response.json([{id:17,stage:'test',name:'smoke',status:'success',log:'excluded'}]);
    if (url.includes('/deployments?')) return Response.json([{id:30,ref:'main',status:'success',environment:{name:'demo',url:'excluded'}}]);
    throw new Error('Unexpected call');
  });
  const {projects} = await modules.read('ci-cd');
  assert.equal(urls.length,5);
  assert.ok(urls.every(url => url.startsWith('https://gitlab.com/api/v4/projects/10')));
  assert.equal(projects[0].jobs[0].name,'smoke');
  assert.equal(projects[1].unavailable,true);
  assert.ok(!JSON.stringify(projects).includes('excluded'));
});

test('CI refuses redirects/embedded credentials or unrecognized group paths before fetching', async () => {
  const embedded = new URL('https://example.invalid');
  embedded.username = 'fixture';
  embedded.password = 'fixture';
  for (const options of [{ATLAS_CI_PROJECT_IDS:'../../users'}, {ATLAS_CI_ORIGIN:embedded.href}]) {
    const modules = createModules({ATLAS_MODE:'supabase',ATLAS_GITLAB_CI:'1',ATLAS_CI_ACCESS_TOKEN:'fiction',ATLAS_CI_PROJECT_IDS:'101',...options}, () => assert.fail());
    await assert.rejects(modules.read('ci-cd'),{status:503});
  }
});
