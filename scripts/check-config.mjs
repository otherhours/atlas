import { resolve } from 'node:path';
import { loadConfig } from '../src/server/config.mjs';

try {
  const config = await loadConfig(resolve(process.argv[2] || 'examples/demo'));
  console.log('Valid workspace: %s (%d pages, %d views, %d sources)',config.title,config.pages.length,config.views.length,config.sources.length);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
