import {fileURLToPath, pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {copyFile} from 'node:fs/promises';
import {build} from 'vite';
import {loadConfig, loadCatalogSnapshot} from '../src/server/config.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

export async function buildLivePages({configDir, outDir = resolve(root,'dist-live-pages'), logLevel = 'info'} = {}) {
  const directory = resolve(configDir || resolve(root,'examples/workspace'));
  const config = await loadConfig(directory);
  const catalogSnapshot = await loadCatalogSnapshot(directory,config);
  // Do not load VITE_* or runtime credentials from project .env files.
  const common = {root, configFile:false, envDir:false, publicDir:false, logLevel};
  await build({...common, build:{outDir,emptyOutDir:true}});
  // The Worker serves public files only from the client assets directory.
  await copyFile(resolve(root,'LICENSE'), resolve(outDir,'assets/LICENSE.txt'));
  await copyFile(resolve(root,'THIRD-PARTY-NOTICES.txt'), resolve(outDir,'assets/THIRD-PARTY-NOTICES.txt'));
  const virtual = 'virtual:atlas-live-workspace';
  await build({
    ...common,
    plugins:[{
      name:'atlas-live-workspace',
      resolveId(id) { if (id === virtual) return '\0' + id; },
      load(id) { if (id === '\0' + virtual) return 'export default ' + JSON.stringify({config,catalogSnapshot}); }
    }],
    build:{
      outDir,emptyOutDir:false,target:'es2022',
      lib:{entry:resolve(root,'src/edge/entry.mjs'),formats:['es'],fileName:()=>'_worker.js'}
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  buildLivePages({configDir:process.env.ATLAS_CONFIG_DIR}).catch(error=>{
    console.error('Could not build live Pages workspace:',error.message);
    process.exitCode = 1;
  });
}
