import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
import {loadConfig, publicManifest} from './src/server/config.mjs';
import {createDemoAdapter} from './src/server/demo.mjs';
import {createModules} from './src/modules/index.mjs';

// Only this checked-in synthetic installation can enter the hosted demo.
const directory = new URL('./examples/workspace/', import.meta.url);
async function readExample(name) {
  return JSON.parse(await readFile(new URL(name, directory), 'utf8'));
}

export default defineConfig(async () => {
  const config = await loadConfig(fileURLToPath(directory));
  const seed = await readExample('seed.json');
  const anchor = await readExample('seed-anchor.json');
  createDemoAdapter(config, seed); // Validate the included fixtures at build time.
  const demoModules = createModules({ATLAS_MODE:'demo', ATLAS_DEMO_MODULES:'1'}, () => {
    throw new Error('The hosted build must use offline fixtures.');
  }, {workspaceConfig: config});
  const navigation = demoModules.list();
  const modules = Object.fromEntries(await Promise.all(navigation.map(async item => [item.id, await demoModules.read(item.id)])));
  const manifest = {...publicManifest(config, 'demo'), demoNotice: 'Changes stay in this tab', modules: navigation};
  const virtual = 'virtual:atlas-pages-example';
  return {
    publicDir: false,
    build: {outDir: 'dist-pages'},
    resolve: {alias: [
      {find: /^\.\/session\.js$/, replacement: fileURLToPath(new URL('./src/client/pages-demo.js', import.meta.url))}
    ]},
    plugins: [{
      name: 'atlas-public-example',
      resolveId(id) { if (id === virtual) return '\0' + virtual; },
      load(id) {
        if (id === '\0' + virtual) return 'export default ' + JSON.stringify({config, manifest, modules, seed, anchor});
      },
      async generateBundle() {
        this.emitFile({type: 'asset', fileName: '_redirects', source: '/pages/records /pages/logs 301\n'});
        for (const name of ['LICENSE', 'THIRD-PARTY-NOTICES.txt']) {
          const fileName = name === 'LICENSE' ? 'LICENSE.txt' : name;
          this.emitFile({type: 'asset', fileName, source: await readFile(new URL(name, import.meta.url))});
        }
        this.emitFile({
          type: 'asset', fileName: '_headers', source: [
            '/*',
            "  Content-Security-Policy: default-src 'self'; connect-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
            '  Referrer-Policy: no-referrer', '  X-Content-Type-Options: nosniff', ''
          ].join('\n')
        });
      }
    }]
  };
});
