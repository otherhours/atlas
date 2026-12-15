import {fixtureToken} from './helpers/assurance.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cp,mkdtemp,readFile,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {loadConfig,loadCatalogSnapshot} from '../src/server/config.mjs';
import {validateCatalogSnapshot} from '../src/server/catalog-snapshot.mjs';
import {createApp} from '../src/server/main.mjs';
import {buildLivePages} from '../scripts/build-live-pages.mjs';

const owner = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const env = {ATLAS_MODE:'supabase',ATLAS_DATABASE_MAP:'1',SUPABASE_URL:'https://unit.invalid',
  SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',ATLAS_OWNER_ID:owner};
const table = {name:'atlas_sample_runs',kind:'Table',rls:null,columns:['id','distance_km'],
  types:['uuid',null],primary:null,relationships:null};
const capture = {schema:'public',capturedAt:'2026-12-12T15:00:00Z',tables:[table]};

test('snapshot validator rejects unrelated relations, unexposed fields, unexpected metadata and broken references',async()=>{
  const config = await loadConfig('examples/running');
  assert.deepEqual(validateCatalogSnapshot(capture,config).tables[0],table);
  const withTable = changed=>({...capture,tables:[{...table,...changed}]});
  const external = {name:'fk_example',columns:['id'],target:'external',targetColumns:['id']};
  for (const invalid of [
    {...capture,schema:'auth'}, {...capture,rows:[]}, {...capture,capturedAt:'2026-02-30T00:00:00Z'},
    withTable({name:'another_relation'}), withTable({description:'arbitrary payload'}),
    withTable({columns:['unexposed'],types:['text']}), withTable({columns:['id','id']}),
    withTable({types:['uuid','not a schema type']}),withTable({primary:['unexposed']}),
    withTable({relationships:[external]}),withTable({relationships:[{...external,target:table.name,targetColumns:['unexposed']}]}),
    withTable({rls:'probably'}),withTable({kind:'secret'}),withTable({primary:'id'})
  ]) assert.throws(()=>validateCatalogSnapshot(invalid,config),/catalog.json/);
  const link = {name:'self_reference',columns:['distance_km','id'],target:table.name,targetColumns:['id','distance_km']};
  assert.deepEqual(validateCatalogSnapshot(withTable({primary:['id','distance_km'],relationships:[link]}),config).tables[0].relationships,[link]);
});

test('Node and built Pages Worker return the capture only after owner auth with no metadata credential',async t=>{
  const root = await mkdtemp(join(tmpdir(),'atlas-catalog-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const directory = join(root,'config'), output = join(root,'dist');
  await cp('examples/running',directory,{recursive:true});
  const config = await loadConfig(directory);
  assert.equal(await loadCatalogSnapshot(directory,config),null);
  await writeFile(join(root,'outside.json'),JSON.stringify(capture));
  await symlink(join(root,'outside.json'),join(directory,'catalog.json'));
  await assert.rejects(loadCatalogSnapshot(directory,config),/inside the configuration directory/);
  await rm(join(directory,'catalog.json'));
  await writeFile(join(directory,'catalog.json'),JSON.stringify(capture));
  function auth(url,options) {
    assert.equal(new URL(url).pathname,'/auth/v1/user','unexpected upstream: snapshot must be offline');
    return Response.json({id:new Headers(options.headers).get('Authorization') === 'Bearer ' + fixtureToken(owner) ? owner : other});
  }
  const live = await createApp({...env,ATLAS_CONFIG_DIR:directory},{fetchImpl:auth});
  async function nodeRequest(route, token) {
    const req = Object.assign(Readable.from([]),{url:route,method:'GET',headers:token ? {authorization:'Bearer ' + token} : {}});
    let status,payload;
    await live(req,{setHeader(){},writeHead(code){status=code;},end(text){payload=text;}});
    return new Response(payload,{status});
  }
  await buildLivePages({configDir:directory,outDir:output,logLevel:'silent'});
  const built = await readFile(join(output,'_worker.js'));
  const worker = (await import('data:text/javascript;base64,' + built.toString('base64'))).default;
  t.mock.method(globalThis,'fetch',auth);
  const site = 'https://atlas.invalid';
  const edgeRequest = (route,token)=>worker.fetch(new Request(site+route,{headers:token ? {authorization:'Bearer ' + token} : {}}),env);
  for (const request of [nodeRequest,edgeRequest]) {
    const path = '/api/modules/database-map';
    assert.equal((await request(path)).status,401);
    assert.equal((await request(path,'other')).status,403);
    const response = await request(path,fixtureToken(owner));
    assert.equal(response.status,200);
    const data = await response.json();
    assert.equal(data.source,'snapshot');
    assert.equal(data.capturedAt,capture.capturedAt);
    assert.deepEqual(data.tables,capture.tables);
    const manifest = await (await request('/api/manifest',fixtureToken(owner))).json();
    assert.ok(manifest.modules.some(m=>m.id==='database-map'));
    assert.ok(!JSON.stringify(manifest).includes(capture.capturedAt));
  }
  assert.equal((await edgeRequest('/catalog.json')).status,404);
  const assetPath = (await readFile(join(output,'index.html'),'utf8')).match(/<script[^>]* src="([^"]+)"/)[1];
  const bundle = await readFile(join(output,assetPath),'utf8');
  assert.ok(!bundle.includes(capture.capturedAt));
  assert.ok(!bundle.includes(table.name));
});
