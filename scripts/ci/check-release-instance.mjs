// Run over stdin inside the final runtime container, using only built-in Node modules.
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';

assert.notEqual(process.getuid(), 0, 'The production server and its probes must run as an unprivileged user.');
const base = 'http://127.0.0.1:4173';
const request = (path, init) => fetch(base + path, {...init,signal:AbortSignal.timeout(3000)});
const start = Date.now();
while (true) {
  const health = await request('/healthz').catch(()=>null);
  if (health?.ok) break;
  assert.ok(Date.now() - start < 20000, 'Image failed its health check.');
  await delay(150);
}

const profile = process.argv[2];
assert.ok(['workspace','running','revised'].includes(profile));
const manifestResponse = await request('/api/manifest');
assert.equal(manifestResponse.status,200);
const manifest = await manifestResponse.json();
const home = {workspace:'weight', running:'running', revised:'training-log'}[profile];
assert.equal(manifest.home,home);
const page = manifest.pages.find(entry=>entry.id === home);
assert.ok(page);
const isWorkspace = profile === 'workspace';
assert.equal(manifest.pages.some(page=>page.id === 'finance'),isWorkspace);
assert.equal(manifest.pages.some(page=>page.id === 'training-log'),profile === 'revised');
const history = isWorkspace ? 'weight-history' : 'run-history';
const rows = await (await request('/api/views/' + history + '/rows')).json();
assert.ok(rows.rows.length > 0);
const measure = isWorkspace ? 'weight_kg' : 'distance_km';
assert.ok(rows.rows.every(row=>typeof row[measure] === 'number'));
const otherHistory = isWorkspace ? 'run-history' : 'weight-history';
assert.equal((await request('/api/views/' + otherHistory + '/rows')).status,404);

const shell = await request('/pages/' + home);
assert.equal(shell.status,200);
const modulePath = (await shell.text()).match(/<script[^>]* src="([^"]+)"/)?.[1];
assert.ok(modulePath?.startsWith('/assets/'));
const bundle = await request(modulePath);
assert.equal(bundle.status,200);
assert.match(bundle.headers.get('Content-Type'),/javascript/);
assert.ok((await bundle.arrayBuffer()).byteLength > 1000);
if (profile === 'revised') {
  assert.equal(page.title,'Training log');
  assert.equal(page.blocks[0].view,'run-history');
}
