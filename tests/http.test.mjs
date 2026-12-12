import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createApp} from '../src/server/main.mjs';

async function send(app, url, {method='GET', value, headers={}}={}) {
  const req = Readable.from(value === undefined ? [] : [Buffer.from(JSON.stringify(value))]);
  Object.assign(req,{url,method,headers:{'content-type':'application/json',...headers}});
  const result = {headers:{},setHeader(k,v){this.headers[k]=v;},writeHead(status,h){this.status=status;Object.assign(this.headers,h);},end(body){this.body=body;}};
  await app(req,result);
  if (result.headers['Content-Type']?.startsWith('application/json')) result.json=JSON.parse(result.body);
  return result;
}
const demo = {ATLAS_MODE:'demo',ATLAS_DEMO_MODULES:'1',ATLAS_CONFIG_DIR:'examples/demo'};

test('route through a composite page, submit a morning note, and read it from another page',async()=>{
  const app=await createApp(demo,{fetchImpl:()=>assert.fail('demo made an upstream call')});
  const {json:manifest,status}=await send(app,'/api/manifest');
  assert.equal(status,200);
  assert.equal(manifest.home,'weight');
  const page=manifest.pages.find(p=>p.id==='morning-planning');
  const [tasks,decisions]=page.blocks.filter(b=>b.type==='table');
  assert.ok((await send(app,'/api/views/'+tasks.view+'/rows')).json.rows.length);
  const recent=await send(app,'/api/views/'+decisions.view+'/rows?limit=50');
  assert.ok(recent.json.rows.length>0 && recent.json.rows.length<=3);
  assert.deepEqual((await send(app,'/api/views/'+decisions.view+'/rows?offset=3')).json.rows,[]);
  const record={written_on:'2099-01-05',priority:'Review the proof'};
  const saved=await send(app,'/api/sources/morning-notes/rows',{method:'POST',value:{record}});
  assert.equal(saved.status,201);
  const notes=manifest.views.find(v=>v.source==='morning-notes');
  assert.ok((await send(app,'/api/views/'+notes.id+'/rows')).json.rows.some(r=>r.priority===record.priority));
  assert.ok((await send(app,'/api/modules/database-map')).json.tables.length);
});

test('API rejects invalid targets, unknown columns, cross-site writes and raw query operations',async()=>{
  const app=await createApp(demo);
  assert.equal((await send(app,'/api/views/no-such-view/rows')).status,404);
  assert.equal((await send(app,'/api/sources/work-items/rows',{method:'POST',value:{record:{task:'Unexpected'}}})).status,403);
  assert.equal((await send(app,'/api/sources/weights/rows',{method:'POST',value:{record:{admin:true}}})).status,400);
  assert.equal((await send(app,'/api/sources/weights/rows',{method:'POST',headers:{'sec-fetch-site':'cross-site'}})).status,403);
  assert.equal((await send(app,'/api/views/weight-history/rows?select=*')).status,400);
  assert.equal((await send(app,'/assets/missing.js')).status,404);
  assert.equal((await send(app,'/src/server/live.mjs')).status,404);
});

test('same server boots the separately mounted Running installation',async()=>{
  const app=await createApp({...demo,ATLAS_CONFIG_DIR:'examples/running'});
  const {json}=await send(app,'/api/manifest');
  assert.equal(json.home,'running');
  assert.equal(json.pages.length,1);
  assert.ok((await send(app,'/api/views/'+json.views[0].id+'/rows')).json.rows.length);
  assert.equal((await send(app,'/api/views/weight-history/rows')).status,404);
});

test('live HTTP requires verified owner before serving even metadata or optional connectors',async()=>{
  const env={ATLAS_MODE:'supabase',ATLAS_CONFIG_DIR:'examples/demo',ATLAS_OWNER_ID:'00000000-0000-4000-8000-000000000001',SUPABASE_URL:'https://example.invalid',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',ATLAS_DATABASE_MAP:'1'};
  let calls=0;
  const app=await createApp(env,{fetchImpl:async(url)=>{
    calls++; assert.equal(new URL(url).pathname,'/auth/v1/user'); return Response.json({id:'00000000-0000-4000-8000-000000000002'});
  }});
  assert.equal((await send(app,'/api/manifest')).status,401);
  for(const path of ['/api/manifest','/api/views/weight-history/rows','/api/modules/database-map']) {
    assert.equal((await send(app,path,{headers:{authorization:'Bearer test-token'}})).status,403);
  }
  assert.equal(calls,3);
  const {json}=await send(app,'/api/session-config');
  assert.deepEqual(Object.keys(json).sort(),['mode','publishableKey','url']);
  assert.equal((await send(app,'/healthz')).status,200);
});
