import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { gzipSync, gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { loadConfig, loadCatalogSnapshot } from '../src/server/config.mjs';
import { workspacePages } from '../src/server/navigation.mjs';
import { buildProduction, packWorkspace, withWorkspace } from '../scripts/ci/pages/workspace.mjs';

async function temp(t) {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-deploy-test-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  return dir;
}

test('the release uses validated operator metadata only in the authenticated worker', async t => {
  const dir = await temp(t);
  const bundle = await packWorkspace('tests/fixtures/read-only');
  assert.match(bundle, /^[a-zA-Z0-9_-]+$/);
  await buildProduction(bundle, dir);
  const files = await readdir(dir, {recursive:true});
  assert.ok(files.includes('_worker.js') && files.includes('index.html'));
  assert.deepEqual(await readFile(join(dir,'assets/LICENSE.txt')), await readFile('LICENSE'));
  assert.deepEqual(await readFile(join(dir,'assets/THIRD-PARTY-NOTICES.txt')), await readFile('THIRD-PARTY-NOTICES.txt'));
  assert.ok(!files.some(name => /(?:atlas|catalog|seed)\.json$/.test(name)));
  for (const file of files.filter(name => /\.(js|html)$/.test(name))) {
    const code = await readFile(join(dir,file), 'utf8');
    assert.equal(code.includes('Read-only measurements'), file === '_worker.js');
  }
  const {default: worker} = await import(pathToFileURL(join(dir, '_worker.js')));
  const res = await worker.fetch(new Request('https://example.invalid/api/manifest'), {
    SUPABASE_URL:'https://testing.supabase.invalid',
    SUPABASE_PUBLISHABLE_KEY:'sb_publishable_example',
    ATLAS_OWNER_ID:'00000000-0000-4000-8000-000000000001',
  });
  assert.equal(res.status, 401);
});

test('production fails closed for missing, corrupted, demo or malformed inputs', async t => {
  const dir = await temp(t);
  await assert.rejects(packWorkspace('examples/workspace'));
  const packed = data => gzipSync(JSON.stringify(data)).toString('base64url');
  for (const value of [undefined, '', 'corrupt', packed({config:{pages:[{id:'../outside'}]}}),
    packed({config:{pages:[], version:1}})]) {
    await assert.rejects(buildProduction(value, dir));
  }
  assert.deepEqual(await readdir(dir), []);
});

test('only the protected production job with the current main SHA can upload', async t => {
  const dir = await temp(t);
  const sha = 'f'.repeat(40);
  const env = {
    PATH:dir+':'+process.env.PATH, CI_COMMIT_SHA:sha, CI_COMMIT_BRANCH:'main',
    CI_COMMIT_REF_PROTECTED:'true', CI_PIPELINE_SOURCE:'push', CI_DEFAULT_BRANCH:'main',
    CI_PROJECT_ID:'90213969', CI_PROJECT_PATH:'otherhours/atlas',
    CI_ENVIRONMENT_NAME:'production', CI_JOB_NAME:'deploy-production',
    CLOUDFLARE_ACCOUNT_ID:'fixture-account', CLOUDFLARE_API_TOKEN:'fixture-only',
    WORKSPACE_B64:await packWorkspace('tests/fixtures/read-only'),
  };
  // Fake remote and upload commands keep this release rehearsal entirely local.
  const bin = join(dir,'scripts/ci/pages/node_modules/.bin');
  await mkdir(bin,{recursive:true});
  const script = (path,body) => writeFile(path,'#!/bin/sh\nset -eu\n'+body+'\n',{mode:0o700});
  await script(join(dir,'git'),`case "$*" in
    'rev-parse --show-toplevel') echo "${dir}" ;;
    'rev-parse HEAD') echo "$CI_COMMIT_SHA" ;;
    'ls-remote --exit-code origin refs/heads/main') echo "${sha} refs/heads/main" ;;
    *) exit 2 ;;
  esac`);
  await script(join(dir,'npm'),'test -z "${CLOUDFLARE_API_TOKEN:-}${WORKSPACE_B64:-}"');
  // Run the real entry points from the checkout while stubbing the CLI.
  const project = process.cwd();
  await script(join(dir,'node'),`test -z "\${CLOUDFLARE_API_TOKEN:-}"
    file=$1
    shift
    exec "${process.execPath}" "${project}/scripts/ci/pages/$(basename "$file")" "$@"`);
  await script(join(bin,'wrangler'),`test "$CLOUDFLARE_API_TOKEN" = fixture-only
    test -z "\${WORKSPACE_B64:-}"
    test -s "$3/_worker.js"
    test "$*" = "pages deploy $3 --project-name otherhours-atlas --branch main --commit-hash ${sha} --no-bundle"
    echo '{"type":"pages-deploy-detailed","pages_project":"otherhours-atlas","environment":"production","deployment_trigger":{"metadata":{"commit_hash":"${sha}"}}}' > "$WRANGLER_OUTPUT_FILE_PATH"`);
  const deploy = ['scripts/ci/pages/deploy.sh'];
  for (const wrong of [
    {CI_PIPELINE_SOURCE:'merge_request_event'}, {CI_COMMIT_BRANCH:'feature'},
    {CI_COMMIT_REF_PROTECTED:'false'}, {CI_PROJECT_ID:'123'}, {CI_COMMIT_SHA:'a'.repeat(40)},
    {WORKSPACE_B64:''}, {CLOUDFLARE_API_TOKEN:''},
  ]) {
    const run = spawnSync('bash',deploy,{env:{...env,...wrong},encoding:'utf8'});
    assert.notEqual(run.status,0);
    assert.match(run.stderr,/Deployment requires|Only the current|Missing/);
  }
  const missing = spawnSync('bash', deploy, {env: {...env, CLOUDFLARE_ACCOUNT_ID:'',
    CLOUDFLARE_API_TOKEN:'', WORKSPACE_B64:''}, encoding:'utf8'});
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_API_TOKEN WORKSPACE_B64/);
  const output = execFileSync('bash',deploy,{env,encoding:'utf8'});
  assert.match(output,/confirmed Atlas production commit/);
  assert.ok(!output.includes(env.WORKSPACE_B64) && !output.includes(env.CLOUDFLARE_API_TOKEN));
});

test('the Weight release upgrades only the selected source and adds its form to Capture', async () => {
  const bundle = await packWorkspace('tests/fixtures/read-only');
  const data = JSON.parse(gunzipSync(Buffer.from(bundle, 'base64url')));
  const other = { ...data.config.sources[0], id: 'other', relation: 'Other' };
  data.config.sources.push(other);
  for (const id of ['tables', 'finance', 'morning-planning']) {
    data.config.pages.push({ id, title: id, blocks: [{ id, title: id, type: 'table', view: 'weights' }] });
  }
  const packed = () => gzipSync(JSON.stringify(data)).toString('base64url');
  await withWorkspace(packed(), async root => {
    const config = await loadConfig(root);
    const snapshot = await loadCatalogSnapshot(root, config);
    assert.deepEqual(snapshot.tables[0].types, ['date', 'numeric']);
    assert.deepEqual(config.sources[0].permissions, ['read', 'create']);
    assert.deepEqual(config.sources[0].writable, ['Date', 'Weight']);
    assert.deepEqual(config.sources[1], other);
    const [entry, chart, history] = config.pages[0].blocks;
    assert.equal(entry.type, 'form');
    assert.equal(chart.unit, 'lb');
    assert.equal(history.type, 'table');
    const capture = workspacePages(config.pages).find(p => p.id === 'capture');
    assert.deepEqual(capture.blocks.map(b => b.source), ['weights']);
  }, { weightLog: true });
  data.config.sources[0].relation = 'Different';
  await assert.rejects(withWorkspace(packed(), () => assert.fail(), { weightLog: true }), /legacy read-only/);
});
