import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {createHmac} from 'node:crypto';
import {prepareFactor, verifyFactor} from '../../src/client/factors.js';
import {createApp} from '../../src/server/main.mjs';

const auth = 'http://127.0.0.1:9999';
const rest = 'http://127.0.0.1:3000';
const password = process.env.FIXTURE_PASSWORD;
assert.ok(password?.length >= 24, 'Run via scripts/ci/test-supabase-http.sh.');
const account = role => ({email: role + '@example.com', password});
const jsonBody = body => ({method: 'POST', headers: {'content-type':'application/json'}, body: JSON.stringify(body)});

async function ready(url) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const response = await fetch(url, {signal: AbortSignal.timeout(1500)}).catch(() => null);
    if (response?.ok) return;
    await delay(1000);
  }
  throw new Error('Disposable service failed readiness on ' + new URL(url).port);
}

async function register() {
  await ready(auth + '/health');
  const owner = await fetch(auth + '/signup', jsonBody(account('owner')));
  assert.ok(owner.ok, 'Synthetic owner registration failed with HTTP ' + owner.status);
  const ownerId = (await owner.json()).user.id;
  const other = await fetch(auth + '/signup', jsonBody(account('other')));
  assert.ok(other.ok, 'Synthetic second registration failed with HTTP ' + other.status);
  assert.notEqual((await other.json()).user.id, ownerId);
  console.log(ownerId);
}

async function listen(handler) {
  const server = createServer(handler);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    close: () => new Promise(resolve => {server.close(resolve);server.closeAllConnections();}),
  };
}

// The only test double is the gateway. Forward to the two real, fixed loopback services.
// No project API keys are used on the fixture's isolated network.
function gateway(request, response) {
  const [prefix, target] = request.url.startsWith('/auth/v1/') ? ['/auth/v1',auth] : ['/rest/v1',rest];
  if (!request.url.startsWith(prefix + '/')) {response.writeHead(404).end();return;}
  const headers = new Headers();
  for (const name of ['authorization','content-type','accept','prefer','accept-profile','content-profile','range','range-unit']) {
    if (request.headers[name]) headers.set(name,request.headers[name]);
  }
  (async () => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const upstream = await fetch(target + request.url.slice(prefix.length), {
      method: request.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined,
      redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    for (const name of ['content-type','content-range','preference-applied']) {
      if (upstream.headers.has(name)) response.setHeader(name,upstream.headers.get(name));
    }
    response.writeHead(upstream.status).end(Buffer.from(await upstream.arrayBuffer()));
  })().catch(() => response.writeHead(502).end());
}

// Exercise enrollment against the isolated GoTrue container. No external account
// or operator secret is accepted. The test factor exists for this job only.
async function enrollFixture(origin, first) {
  assert.equal(new URL(origin).hostname, '127.0.0.1');
  const config = {url: origin, publishableKey: 'sb_publishable_disposable'};
  const factor = await prepareFactor(config, first);
  assert.ok(factor.secret, 'Disposable owner should start without a factor');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...factor.secret.replaceAll('=', '')].map(c => alphabet.indexOf(c).toString(2).padStart(5,'0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map(octet => parseInt(octet, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac('sha1', key).update(counter).digest();
  const code = String((mac.readUInt32BE(mac.at(-1) & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
  const verified = await verifyFactor(config, first, factor.choices[0].id, code);
  assert.ok(verified.access_token);
  return {authorization: 'Bearer ' + verified.access_token};
}

async function verify() {
  await ready(rest + '/');
  const router = await listen(gateway);
  let atlas;
  try {
    const settings = {
      ATLAS_MODE:'supabase', ATLAS_CONFIG_DIR:'examples/workspace', ATLAS_OWNER_ID:process.env.ATLAS_OWNER_ID,
      SUPABASE_URL:router.origin, SUPABASE_PUBLISHABLE_KEY:'sb_publishable_disposable',
    };
    async function login(role) {
      const result = await fetch(auth + '/token?grant_type=password',jsonBody(account(role)));
      assert.equal(result.status,200, 'Actual password sign-in failed for ' + role);
      const session = await result.json();
      assert.ok(session.access_token);
      return {authorization:'Bearer ' + session.access_token};
    }
    const passwordOnly = await login('owner');
    const other = await login('other');
    atlas = await listen(await createApp(settings));
    const blocked = await fetch(atlas.origin + '/api/manifest',{headers:passwordOnly});
    assert.equal(blocked.status, 403);
    assert.equal((await blocked.json()).code, 'MFA_REQUIRED');
    const owner = await enrollFixture(router.origin, passwordOnly.authorization.slice(7));
    const returning = await login('owner');
    const choices = await prepareFactor({url:router.origin, publishableKey:settings.SUPABASE_PUBLISHABLE_KEY},
      returning.authorization.slice(7));
    assert.equal(choices.choices.length, 1);
    assert.ok(!choices.secret, 'Existing owners must be challenged instead of enrolling a new factor');
    const manifest = await fetch(atlas.origin + '/api/manifest',{headers:owner});
    assert.equal(manifest.status,200);
    for (const view of (await manifest.json()).views) {
      const result = await fetch(atlas.origin + '/api/views/' + view.id + '/rows?limit=1',{headers:owner});
      assert.equal(result.status,200,'Configured view failed: ' + view.id);
      assert.ok(Array.isArray((await result.json()).rows));
    }
    const insert = jsonBody({record:insertRecord()});
    const created = await fetch(atlas.origin + '/api/sources/morning-notes/rows', {...insert, headers:{...insert.headers,...owner}});
    assert.equal(created.status,201,'Owner must create through Atlas and PostgREST.');
    const noteId = (await created.json()).row.id;
    assert.ok(noteId);
    await atlas.close();
    atlas = await listen(await createApp(settings));
    const readUrl = atlas.origin + '/api/views/saved-notes/rows';
    const read = await fetch(readUrl,{headers:owner});
    assert.equal(read.status,200);
    assert.ok((await read.json()).rows.some(row => row.priority === insertRecord().priority));
    assert.equal((await fetch(readUrl,{headers:other})).status,403);
    assert.equal((await fetch(readUrl)).status,401);
    const direct = rest + '/atlas_workspace_morning_notes?select=id,priority&id=eq.' + noteId;
    const directOwner = await fetch(direct,{headers:owner});
    assert.equal(directOwner.status,200);
    assert.equal((await directOwner.json())[0].id,noteId);
    const directOther = await fetch(direct,{headers:other});
    assert.equal(directOther.status,200);
    assert.deepEqual(await directOther.json(),[]);
    const denied = jsonBody(insertRecord());
    const otherWrite = await fetch(rest + '/atlas_workspace_morning_notes',{...denied,headers:{...denied.headers,...other}});
    assert.equal(otherWrite.status,403);
    assert.ok([401,403].includes((await fetch(direct)).status));
    console.log('Actual Auth sign-in and TOTP, Atlas record creation/read after restart, PostgREST projection, and owner-only RLS passed.');
  } finally {
    await atlas?.close();
    await router.close();
  }
}

function insertRecord() {return {written_on:'2026-01-15',priority:'Disposable integration note'};}

if (process.argv[2] === 'register') await register();
else if (process.argv[2] === 'verify') await verify();
else throw new Error('Unknown integration test step.');
