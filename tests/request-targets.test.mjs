import test from 'node:test';
import assert from 'node:assert/strict';
import { authTarget, workspaceTarget, workspaceRequest, requestAuth } from '../src/client/request-targets.js';
import { dateValue } from '../src/client/format.js';

test('credential requests stay within the configured Supabase Auth endpoints', () => {
  const origin = 'https://auth.example.invalid';
  const id = '00000000-0000-4000-8000-000000000001';
  for (const route of ['user', 'token?grant_type=password', 'token?grant_type=refresh_token',
    'logout?scope=others', 'logout?scope=local', 'factors', 'factors/' + id + '/challenge', 'factors/' + id + '/verify']) {
    assert.equal(authTarget(origin, route).href, origin + '/auth/v1/' + route);
  }
  assert.equal(authTarget('http://127.0.0.1:9999', 'user').protocol, 'http:');
  for (const invalid of ['http://auth.example.invalid', origin + '/path', origin + '?q=1', origin + '#id',
    'https://fixture@auth.example.invalid', 'file:///tmp/example']) {
    assert.throws(() => authTarget(invalid, 'user'));
  }
  for (const route of ['logout?scope=global', 'user?extra=1', 'factors/invalid/verify', '/user', '../rest/v1']) {
    assert.throws(() => authTarget(origin, route));
  }
});

test('workspace tokens are restricted to canonical Atlas paths and pagination', () => {
  const rows = '/api/views/entries/rows';
  assert.throws(() => workspaceRequest(rows, 'POST'));
  assert.throws(() => workspaceRequest('/api/sources/notes/rows', 'GET'));
  assert.throws(() => workspaceRequest('/api/manifest', 'DELETE'));
  for (const path of ['/api/manifest', '/api/modules/ci-cd', '/api/sources/notes/rows', rows]) {
    assert.equal(workspaceTarget(path), path);
  }
  for (const path of ['//example.invalid/api/manifest', '/api/unknown', '/api/views/../manifest', '/api/manifest#id',
    rows + '?limit=5&offset=0', rows + '?offset=0&offset=2', rows + '?next=1', rows + '#id', '/api/modules/ci-cd?limit=1']) {
    assert.throws(() => workspaceTarget(path));
  }
});

test('only view reads accept numeric pages within server bounds', () => {
  const rows = '/api/views/entries/rows';
  const page = {limit: 100, offset: 0};
  assert.equal(workspaceTarget(rows, page), rows + '?offset=0&limit=100');
  const tasks = '/api/views/all-work/rows';
  assert.equal(workspaceTarget(tasks, {...page, upcoming: true}), tasks + '?offset=0&limit=100&upcoming=1');
  assert.throws(() => workspaceTarget(rows, {...page, upcoming: true}));
  assert.throws(() => workspaceTarget(tasks, {...page, upcoming: '1'}));
  assert.throws(() => workspaceTarget(tasks, {...page, upcoming: true, extra: 1}));
  assert.equal(workspaceTarget(rows, {offset: 1000000, limit: 1}), rows + '?offset=1000000&limit=1');
  for (const path of ['/api/manifest', '/api/modules/ci-cd', '/api/sources/notes/rows']) {
    assert.throws(() => workspaceTarget(path, page));
  }
  for (const invalid of [null, {}, {offset: 0}, {limit: 5}, {...page, offset: undefined}, {...page, limit: undefined}, {...page, next: 1}, {...page, limit: 0},
    {...page, limit: 101}, {...page, limit: '5'}, {...page, offset: -1}, {...page, offset: '0'},
    {...page, offset: 1000001}, {...page, offset: 1.5}, {...page, offset: NaN}]) {
    assert.throws(() => workspaceTarget(rows, invalid));
  }
});

test('the date display accepts real calendar dates without rollover or coercion', () => {
  assert.equal(dateValue('2024-02-29', 'date'), Date.UTC(2024, 1, 29));
  for (const invalid of ['2025-02-29', '2026-04-31', '2024-01-01T00:00:00Z', '2'.repeat(50000), ['2026-01-01']]) {
    assert.ok(Number.isNaN(dateValue(invalid, 'date')));
  }
});

test('auth transport rejects unknown operations before sending and fixes credential handling', async t => {
  const config = {url: 'https://auth.example.invalid', publishableKey:'test'};
  const stub = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.href, config.url + '/auth/v1/logout?scope=local');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    return new Response(null, {status:204});
  });
  await assert.rejects(requestAuth(config, 'logout?scope=global', {token:'fixture'}));
  await assert.rejects(requestAuth({...config,url:'http://external.invalid'}, 'user', {token:'fixture'}));
  assert.equal(stub.mock.callCount(), 0);
  await requestAuth(config, 'logout?scope=local', {token:'fixture'});
  assert.equal(stub.mock.callCount(), 1);
});
