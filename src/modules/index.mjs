import {catalogReader} from './catalog.mjs';
import {ciReader} from './gitlab.mjs';

const definitions = [
  {id:'database-map', title:'Database Map', flag:'ATLAS_DATABASE_MAP', build:catalogReader},
  {id:'ci-cd', title:'CI/CD', flag:'ATLAS_GITLAB_CI', build:ciReader}
];

const demoCatalog = {
  schema:'public', truncated:false, tables:[
    {name:'sessions', kind:'Table', rls:true, columns:['day','sequence','duration'], types:['date','integer','interval'], primary:['day','sequence'], relationships:[]},
    {name:'segments', kind:'Table', rls:true, columns:['id','day','session_number','distance'],types:['uuid','date','integer','numeric'], primary:['id'],
      relationships:[{name:'segments_session', columns:['day','session_number'], target:'sessions', targetColumns:['day','sequence']}]}
  ]
};
const demoCI = {projects:[{id:'42', title:'example/trail-log', branch:'main', pipeline:{id:108,status:'success'},
  jobs:[{id:203,name:'Verify',stage:'test',status:'success'}],
  deployments:[{id:89,environment:'Preview',ref:'main',status:'success'}], issues:[]}]};

async function boundedJSON(fetchImpl, url, options) {
  const response = await fetchImpl(url, {...options, signal:AbortSignal.timeout(8_000), redirect:'error'});
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error('Connector request failed.');
  }
  let size = 0;
  const chunks = [];
  for await (const bytes of response.body) {
    size += bytes.length;
    if (size > 2_097_152) throw new Error('Connector response exceeded limit.');
    chunks.push(Buffer.from(bytes));
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function createModules(env = {}, fetchImpl = fetch) {
  const demo = env.ATLAS_MODE === 'demo' || !env.ATLAS_MODE;
  const enabled = definitions.filter(item => demo ? env.ATLAS_DEMO_MODULES === '1' : env.ATLAS_MODE === 'supabase' && env[item.flag] === '1');
  const cache = new Map();
  const inflight = new Map();
  async function read(id) {
    const definition = enabled.find(item => item.id === id);
    if (!definition) throw Object.assign(new Error('Module unavailable.'), {status:404});
    if (demo) return structuredClone(id === 'database-map' ? demoCatalog : demoCI);
    if (cache.get(id)?.until > Date.now()) return cache.get(id).value;
    if (inflight.has(id)) return inflight.get(id);
    let reader;
    try {
      reader = definition.build(env, (url, options) => boundedJSON(fetchImpl, url, options));
    } catch {
      throw Object.assign(new Error('Module configuration is incomplete. Review the operator settings.'), {status:503});
    }
    const task = reader().then(value => {
      cache.set(id, {until:Date.now() + 20_000, value});
      return value;
    }).catch(() => {
      throw Object.assign(new Error('Module data is temporarily unavailable.'), {status:502});
    }).finally(() => inflight.delete(id));
    inflight.set(id, task);
    return task;
  }
  return {list:() => enabled.map(({id,title}) => ({id,title})), read};
}
