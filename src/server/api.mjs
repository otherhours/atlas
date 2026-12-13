import {publicManifest} from './manifest.mjs';
import {requestError, validateRecord, validateMutation} from './query.mjs';

const slug = '[a-z][a-z0-9_-]{0,63}';
const viewPath = new RegExp('^/api/views/(' + slug + ')/rows$');
const sourcePath = new RegExp('^/api/sources/(' + slug + ')/rows$');
const modulePath = new RegExp('^/api/modules/(' + slug + ')$');
export const pagePath = new RegExp('^/(pages|modules)/(' + slug + ')/?$');

export function securityHeaders(session) {
  const connections = session?.mode === 'supabase' ? ' ' + session.url : '';
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; connect-src 'self'" + connections +
      "; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
  };
}

export function errorResult(error) {
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
  return {status, payload: {error: status === 500 ? 'Unexpected server error.' : error.message,
    ...(['OWNER_REQUIRED','MFA_REQUIRED'].includes(error.code) ? {code:error.code} : {})}};
}

export function allowMethod(method, ...allowed) {
  if (!allowed.includes(method)) throw requestError('Unsupported method.', 405);
}

async function jsonBody(headers, body) {
  if (headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    throw requestError('Use application/json.', 415);
  }
  const max = 65536;
  if (Number(headers.get('content-length')) > max) throw requestError('Record is too large.', 413);
  const decoder = new TextDecoder();
  let text = '';
  let length = 0;
  for await (const chunk of body || []) {
    length += chunk.byteLength;
    if (length > max) throw requestError('Record is too large.', 413);
    text += decoder.decode(chunk, {stream:true});
  }
  let data;
  try { data = JSON.parse(text + decoder.decode()); }
  catch { throw requestError('Provide valid JSON.'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw requestError('Provide a JSON object.');
  return data;
}

function paging(params) {
  const values = {};
  for (const [key, value] of params) {
    if (!['offset','limit'].includes(key) || Object.hasOwn(values,key) || !/^\d+$/.test(value)) throw requestError('Invalid pagination parameters.');
    values[key] = Number(value);
  }
  return values;
}

function lookup(collection, id) {
  const item = collection.find(entry => entry.id === id);
  if (!item) throw requestError('Resource not found.', 404);
  return item;
}

export function createApi({config, adapter, session, modules}) {
  const manifest = {...publicManifest(config,session.mode), modules: modules.list()};
  return async function route({method, headers, body}, {pathname, searchParams}) {
    if (pathname === '/healthz') {
      allowMethod(method,'GET');
      return {status:200,payload:{ok:true}};
    }
    if (pathname === '/api/session-config') {
      allowMethod(method,'GET');
      return {status:200,payload:session};
    }
    if (method !== 'GET' && headers.get('sec-fetch-site') === 'cross-site') throw requestError('Cross-site write refused.',403);
    const token = session.mode === 'supabase' ? await adapter.authorize({headers}) : undefined;
    if (pathname === '/api/manifest') {
      allowMethod(method,'GET');
      return {status:200,payload:manifest};
    }
    const viewMatch = viewPath.exec(pathname);
    if (viewMatch) {
      allowMethod(method,'GET');
      return {status:200,payload:await adapter.rows(lookup(config.views,viewMatch[1]),paging(searchParams),token)};
    }
    const sourceMatch = sourcePath.exec(pathname);
    if (sourceMatch) {
      allowMethod(method,'POST','PATCH','DELETE');
      const source = lookup(config.sources,sourceMatch[1]);
      const payload = await jsonBody(headers,body);
      if (method === 'POST') {
        if (Object.keys(payload).length !== 1 || !Object.hasOwn(payload,'record')) throw requestError('Provide a record.');
        const record = validateRecord(source,payload.record);
        return {status:201,payload:await adapter.create(source,record,token)};
      }
      const editing = method === 'PATCH';
      const allowed = editing ? ['identity','version','changes'] : ['identity','version'];
      if (Object.keys(payload).length !== allowed.length || !allowed.every(key=>Object.hasOwn(payload,key))) throw requestError('Invalid mutation properties.');
      const {identity,version,changes} = payload;
      validateMutation(source,editing ? 'update' : 'delete',identity,version,changes);
      const result = editing ? await adapter.update(source,identity,version,changes,token) : await adapter.remove(source,identity,version,token);
      return {status:200,payload:result};
    }
    const moduleMatch = modulePath.exec(pathname);
    if (moduleMatch) {
      allowMethod(method,'GET');
      return {status:200,payload:await modules.read(moduleMatch[1])};
    }
    throw requestError('API route not found.',404);
  };
}
