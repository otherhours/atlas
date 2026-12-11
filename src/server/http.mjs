import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { publicManifest } from './config.mjs';
import { requestError, validateRecord, validateMutation } from './query.mjs';

const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon'
};
const slug = '[a-z][a-z0-9_-]{0,63}';
const viewPath = new RegExp('^/api/views/(' + slug + ')/rows$');
const sourcePath = new RegExp('^/api/sources/(' + slug + ')/rows$');
const modulePath = new RegExp('^/api/modules/(' + slug + ')$');
const pagePath = new RegExp('^/(pages|modules)/(' + slug + ')/?$');

function json(res, status, payload) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(payload));
}

function method(req, ...allowed) {
  if (!allowed.includes(req.method)) throw requestError('Unsupported method.', 405);
}

async function body(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw requestError('Use application/json.', 415);
  }
  const max = 65536;
  if (Number(req.headers['content-length']) > max) throw requestError('Record is too large.', 413);
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > max) throw requestError('Record is too large.', 413);
    chunks.push(chunk);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString()); }
  catch { throw requestError('Provide valid JSON.'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw requestError('Provide a JSON object.');
  return data;
}

function paging(params) {
  const values = {};
  for (const [key, value] of params) {
    if (!['offset','limit'].includes(key) || Object.hasOwn(values,key) || !/^\d+$/.test(value)) {
      throw requestError('Invalid pagination parameters.');
    }
    values[key] = Number(value);
  }
  return values;
}

function lookup(collection, id) {
  const item = collection.find(entry => entry.id === id);
  if (!item) throw requestError('Resource not found.', 404);
  return item;
}

export function handler({config, adapter, session, modules, dist}) {
  const manifest = {...publicManifest(config,session.mode), modules: modules.list()};
  const connections = session.mode === 'supabase' ? ' ' + session.url : '';
  return async (req, res) => {
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self'" + connections +
      "; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try {
      const {pathname, searchParams} = new URL(req.url, 'http://localhost');
      if (pathname === '/healthz') {
        method(req,'GET');
        return json(res,200,{ok:true});
      }
      if (pathname.startsWith('/api/')) {
        if (pathname === '/api/session-config') {
          method(req,'GET');
          return json(res,200,session);
        }
        // A demo is unauthenticated. Only same-origin browser requests may mutate it.
        if (req.method !== 'GET' && req.headers['sec-fetch-site'] === 'cross-site') throw requestError('Cross-site write refused.',403);
        const token = session.mode === 'supabase' ? await adapter.authorize(req) : undefined;
        if (pathname === '/api/manifest') {
          method(req,'GET');
          return json(res,200,manifest);
        }
        const viewMatch = viewPath.exec(pathname);
        if (viewMatch) {
          method(req,'GET');
          const view = lookup(config.views,viewMatch[1]);
          return json(res,200,await adapter.rows(view,paging(searchParams),token));
        }
        const sourceMatch = sourcePath.exec(pathname);
        if (sourceMatch) {
          method(req,'POST','PATCH','DELETE');
          const source = lookup(config.sources,sourceMatch[1]);
          const payload = await body(req);
          if (req.method === 'POST') {
            if (Object.keys(payload).length !== 1 || !Object.hasOwn(payload,'record')) throw requestError('Provide a record.');
            const record = validateRecord(source,payload.record);
            return json(res,201,await adapter.create(source,record,token));
          }
          const editing = req.method === 'PATCH';
          const allowed = editing ? ['identity','version','changes'] : ['identity','version'];
          if (Object.keys(payload).length !== allowed.length || !allowed.every(key=>Object.hasOwn(payload,key))) throw requestError('Invalid mutation properties.');
          const {identity,version,changes} = payload;
          validateMutation(source,editing ? 'update' : 'delete',identity,version,changes);
          const result = editing ? await adapter.update(source,identity,version,changes,token) : await adapter.remove(source,identity,version,token);
          return json(res,200,result);
        }
        const moduleMatch = modulePath.exec(pathname);
        if (moduleMatch) {
          method(req,'GET');
          return json(res,200,await modules.read(moduleMatch[1]));
        }
        throw requestError('API route not found.',404);
      }
      method(req,'GET','HEAD');
      const route = pagePath.exec(pathname);
      const known = !route || (route[1] === 'pages' ? config.pages : manifest.modules).some(page => page.id === route[2]);
      const shell = pathname === '/' || Boolean(route);
      if (!shell && !/^\/assets\/[a-zA-Z0-9_.-]+$/.test(pathname) && pathname !== '/favicon.svg') {
        throw requestError('Page or asset not found.',404);
      }
      const file = join(dist, shell ? 'index.html' : pathname.slice(1));
      let bytes;
      try { bytes = await readFile(file); }
      catch { throw requestError(shell ? 'Build the client with npm run build.' : 'Asset not found.',shell ? 503 : 404); }
      res.writeHead(known ? 200 : 404, {
        'Content-Type':mime[extname(file)] ?? 'application/octet-stream',
        'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'
      });
      res.end(req.method === 'HEAD' ? undefined : bytes);
    } catch (error) {
      const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
      if (!res.headersSent && !res.destroyed) json(res,status,{error:status === 500 ? 'Unexpected server error.' : error.message,...(error.code === 'OWNER_REQUIRED' ? {code:'OWNER_REQUIRED'} : {})});
    }
  };
}
