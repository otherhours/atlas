import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const configs = [
  { name: 'demo', port: 48137 },
  { name: 'running', port: 48138 },
  { name: 'workspace', port: 48139 },
  { name: 'studio', port: 48140 },
];

export default defineConfig({
  testDir: './browser',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:48137',
    browserName: 'chromium',
    launchOptions: { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined },
    viewport: { width: 1440, height: 1000 },
  },
  webServer: configs.map(({ name, port }) => ({
    command: 'npm run start:demo',
    cwd: root,
    url: `http://127.0.0.1:${port}/healthz`,
    env: {
      ATLAS_CONFIG_DIR: path.join(root, 'examples', name),
      ATLAS_HOST: '127.0.0.1',
      ATLAS_PORT: String(port),
      ATLAS_MODE: 'demo',
    },
    reuseExistingServer: false,
    timeout: 30_000,
  })),
});
