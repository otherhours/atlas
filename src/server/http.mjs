import {readFile} from 'node:fs/promises';
import {extname, join} from 'node:path';
import {allowMethod, createApi, errorResult, pagePath, securityHeaders} from './api.mjs';
import {workspacePages} from './navigation.mjs';
import {requestError} from './query.mjs';

const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon'
};
function json(res, status, payload) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(payload));
}

export function handler({config, adapter, session, modules, dist}) {
  const pages = workspacePages(config.pages);
  const routeApi = createApi({config,adapter,session,modules});
  return async (req, res) => {
    for (const [key,value] of Object.entries(securityHeaders(session))) res.setHeader(key,value);
    try {
      const url = new URL(req.url,'http://localhost');
      const {pathname} = url;
      if (pathname === '/healthz' || pathname.startsWith('/api/')) {
        const {status,payload} = await routeApi({method:req.method,headers:new Headers(req.headers),body:req},url);
        return json(res,status,payload);
      }
      allowMethod(req.method,'GET','HEAD');
      const route = pagePath.exec(pathname);
      const known = !route || (route[1] === 'pages' ? pages : modules.list()).some(page => page.id === route[2]);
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
      const {status,payload} = errorResult(error);
      if (!res.headersSent && !res.destroyed) json(res,status,payload);
    }
  };
}
