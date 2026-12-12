import { resolve } from 'node:path';
import { loadConfig, loadCatalogSnapshot } from '../src/server/config.mjs';

try {
  const directory = resolve(process.argv[2] || 'examples/demo');
  const config = await loadConfig(directory);
  await loadCatalogSnapshot(directory,config);
  console.log('Valid workspace: %s (%d pages, %d views, %d sources)',config.title,config.pages.length,config.views.length,config.sources.length);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
