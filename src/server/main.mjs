import {createServer} from 'node:http';
import {open,realpath} from 'node:fs/promises';
import {dirname, relative, resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {loadConfig} from './config.mjs';
import {createDemoAdapter} from './demo.mjs';
import {createLiveAdapter, liveSettings} from './live.mjs';
import {createModules} from '../modules/index.mjs';
import {todayBounds} from './query.mjs';
import {handler} from './http.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

async function optionalFixture(directory, file, maxSize) {
  const root = await realpath(directory);
  let path;
  try { path = await realpath(resolve(root,file)); }
  catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
  const rel = relative(root,path);
  if (rel === '..' || rel.startsWith('..' + sep)) throw new Error(file + ' must reside in the configuration directory.');
  const handle = await open(path);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > maxSize) throw new Error('Invalid fixture file: ' + file);
    return JSON.parse(await handle.readFile('utf8'));
  } finally {
    await handle.close();
  }
}

async function readSeed(directory, config, now) {
  const seed = await optionalFixture(directory,'seed.json',4*1024*1024) ?? {};
  const anchor = await optionalFixture(directory,'seed-anchor.json',128);
  if (anchor === undefined) return seed;
  if (typeof anchor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(anchor) ||
      !Number.isFinite(Date.parse(anchor)) || new Date(anchor).toISOString().slice(0,10) !== anchor) {
    throw new Error('seed-anchor.json must contain a valid ISO calendar date.');
  }
  const dayShift = Date.parse(todayBounds(config.timezone,now).date) - Date.parse(anchor);
  for (const source of config.sources) {
    for (const row of seed[source.id] ?? []) {
      for (const [field,type] of Object.entries(source.fields)) {
        if (!['date','timestamp'].includes(type) || typeof row[field] !== 'string') continue;
        const shifted = new Date(Date.parse(row[field]) + dayShift).toISOString();
        row[field] = type === 'date' ? shifted.slice(0,10) : shifted;
      }
    }
  }
  return seed;
}

export async function createApp(env, {fetchImpl=fetch, now=()=>new Date()} = {}) {
  const mode = env.ATLAS_MODE;
  if (!['demo','supabase'].includes(mode)) throw new Error('Set ATLAS_MODE to demo or supabase.');
  if (mode === 'supabase' && !env.ATLAS_CONFIG_DIR) throw new Error('Set ATLAS_CONFIG_DIR for your real workspace.');
  const dir = resolve(env.ATLAS_CONFIG_DIR || resolve(root,'examples/demo'));
  const config = await loadConfig(dir);
  const session = mode === 'supabase' ? {mode,...liveSettings(env)} : {mode};
  const adapter = mode === 'supabase' ? createLiveAdapter(config,env,fetchImpl) :
    createDemoAdapter(config,await readSeed(dir,config,now()),{now});
  return handler({config,adapter,session,modules:createModules(env,fetchImpl),dist:resolve(root,'dist')});
}

async function start() {
  const env = {...process.env};
  if (process.argv.slice(2).some(arg=>arg !== '--demo')) throw new Error('Unknown startup argument.');
  if (process.argv.includes('--demo')) env.ATLAS_MODE = 'demo';
  const port = Number(env.ATLAS_PORT ?? 4173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('ATLAS_PORT must be 1–65535.');
  const host = env.ATLAS_HOST || '127.0.0.1';
  const app = await createApp(env);
  const server = createServer({requestTimeout:20000,headersTimeout:15000},app);
  server.on('error',error=>{console.error('Atlas could not listen:',error.code);process.exitCode=1;});
  server.listen(port,host,()=>console.log('Atlas (' + env.ATLAS_MODE + ') listening at http://' + host + ':' + port));
  for (const signal of ['SIGTERM','SIGINT']) process.once(signal,()=>server.close());
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  start().catch(error=>{console.error('Atlas startup failed:',error.message);process.exitCode=1;});
}
