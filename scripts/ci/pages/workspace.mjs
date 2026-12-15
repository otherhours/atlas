import { gzipSync, gunzipSync } from 'node:zlib';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadConfig, loadCatalogSnapshot } from '../../../src/server/config.mjs';
import { enableWeightLog } from './weight-log.mjs';
import { buildLivePages } from '../../build-live-pages.mjs';

const examples = fileURLToPath(new URL('../../../examples', import.meta.url));
const maxChars = 10000;

// Only the validated page definitions and catalog are needed. Never archive
// the directory, which may also contain seeds, credentials or backups.
export async function packWorkspace(directory) {
  const root = await realpath(directory);
  if (root.startsWith(examples + sep)) throw new Error('Use your private workspace, not an example.');
  const config = await loadConfig(root);
  const snapshot = await loadCatalogSnapshot(root, config);
  if (snapshot) delete snapshot.source; // Added by the loader, absent from catalog.json.
  const bytes = JSON.stringify({ config, snapshot });
  const value = gzipSync(bytes, { level: 9 }).toString('base64url');
  if (value.length > maxChars) throw new Error('Workspace exceeds the GitLab variable limit.');
  return value;
}

export async function withWorkspace(value, run, { weightLog = false } = {}) {
  if (!value || value.length > maxChars || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error('Missing or invalid WORKSPACE_B64.');
  }
  const bytes = gunzipSync(Buffer.from(value, 'base64url'), { maxOutputLength: 4 * 1024 * 1024 });
  const { config, snapshot } = JSON.parse(bytes.toString('utf8'));
  if (weightLog) enableWeightLog(config, snapshot);
  const pages = config.pages;
  const root = await mkdtemp(join(tmpdir(), 'atlas-config-'));
  try {
    await mkdir(join(root, 'pages'));
    for (const page of pages) {
      if (typeof page.id !== 'string' || !/^[a-z][a-z0-9_-]{0,63}$/.test(page.id)) {
        throw new Error('Invalid page ID.');
      }
      await writeFile(join(root, 'pages', page.id + '.json'), JSON.stringify(page), {flag:'wx'});
    }
    await writeFile(join(root, 'atlas.json'), JSON.stringify({...config, pages:pages.map(p => p.id)}));
    if (snapshot != null) await writeFile(join(root, 'catalog.json'), JSON.stringify(snapshot));
    return await run(root);
  } finally {
    await rm(root, {recursive:true, force:true});
  }
}

export function buildProduction(value, outDir, options) {
  // The same loader validates all fields again before the Worker is built.
  return withWorkspace(value, configDir => buildLivePages({configDir, outDir, logLevel:'silent'}), options);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , action, path] = process.argv;
  if (action === 'pack' && path) {
    process.stdout.write(await packWorkspace(path));
  } else if (action === 'build' && path) {
    try {
      await buildProduction(process.env.WORKSPACE_B64, resolve(path), {
        weightLog: process.argv[4] === '--weight-log',
      });
    } catch {
      // A validator error can include private field names or values.
      console.error('Production build failed. Validate and repack WORKSPACE_B64.');
      process.exitCode = 1;
    }
  } else {
    throw new Error('Expected pack CONFIG_DIR or build OUTPUT_DIR.');
  }
}
