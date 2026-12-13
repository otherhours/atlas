import { test } from 'node:test';
import assert from 'node:assert/strict';
import { privateWorkspace } from './helpers/private-workspace.mjs';
import { createLiveAdapter } from '../src/server/live.mjs';
import { fixtureToken } from './helpers/assurance.mjs';

test('every workspace route checks ownership and current MFA before data access', async () => {
  const ws = await privateWorkspace('https://atlas.test');
  const routes = [
    ['GET', 'manifest'], ['GET', 'modules/database-map'], ['GET','views/weights/rows'],
    ['POST','sources/weights/rows'], ['PATCH','sources/weights/rows'], ['DELETE','sources/weights/rows'],
  ];
  for (const [token, status, code] of [
    ['', 401], ['expired', 401], ['guest', 403, 'OWNER_REQUIRED'], [ws.single, 403, 'MFA_REQUIRED'],
  ]) {
    for (const [method, path] of routes) {
      const res = await ws.request('/api/' + path, { method, headers:token ? {Authorization:'Bearer ' + token} : {} });
      assert.equal(res.status, status);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      const body = await res.json();
      assert.equal(body.code, code);
      assert.ok(!body.pages && !body.rows && !body.tables);
    }
  }
  assert.deepEqual(ws.state.reads, []);
});

test('even a successful Auth lookup must match the bearer subject and account type', async () => {
  const owner = '00000000-0000-4000-8000-000000000001';
  const user = {id:owner};
  const adapter = createLiveAdapter({sources:[]}, {
    SUPABASE_URL:'https://fixture.invalid', SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture', ATLAS_OWNER_ID:owner
  }, async () => Response.json(user));
  const check = token => adapter.authorize({headers:new Headers({Authorization:'Bearer ' + token})});
  await assert.rejects(check('opaque'), {status:401});
  await assert.rejects(check(fixtureToken('other')), {status:401});
  await assert.rejects(check(fixtureToken(owner,'aal1')), {code:'MFA_REQUIRED'});
  await assert.rejects(check(fixtureToken(owner,null)), {code:'MFA_REQUIRED'});
  assert.equal(await check(fixtureToken(owner)), fixtureToken(owner));
  user.is_anonymous = true;
  await assert.rejects(check(fixtureToken(owner)), {code:'OWNER_REQUIRED'});
});
