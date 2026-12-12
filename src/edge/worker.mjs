import {allowMethod, createApi, errorResult, pagePath, securityHeaders} from '../server/api.mjs';
import {createLiveAdapter, liveSettings} from '../server/live.mjs';
import {requestError} from '../server/query.mjs';
import {createModules} from '../modules/index.mjs';

function json(status, payload, security) {
  return Response.json(payload, {status, headers: {...security, 'Cache-Control':'no-store'}});
}

export function createPagesWorker(config, fetchUpstream) {
  return {
    async fetch(request, env) {
      let security = securityHeaders();
      try {
        let session;
        try {
          session = {mode:'supabase', ...liveSettings(env)};
          if (new URL(session.url).protocol !== 'https:' || (env.ATLAS_MODE && env.ATLAS_MODE !== 'supabase')) throw new Error();
        } catch {
          throw requestError('Live workspace configuration is incomplete. Review the Pages runtime bindings.', 503);
        }
        security = securityHeaders(session);
        const url = new URL(request.url);
        if (url.pathname.startsWith('/api/') || url.pathname === '/healthz') {
          const upstream = fetchUpstream ?? fetch;
          const adapter = createLiveAdapter(config,env,upstream);
          // Keep upstream requests scoped to this event. Pages isolates serve different visitors.
          const modules = createModules({...env,ATLAS_MODE:'supabase'},upstream);
          const route = createApi({config,adapter,session,modules});
          const {status,payload} = await route(request,url);
          return json(status,payload,security);
        }
        allowMethod(request.method,'GET','HEAD');
        const shell = url.pathname === '/' || pagePath.test(url.pathname);
        if (!shell && !/^\/assets\/[a-zA-Z0-9_.-]+$/.test(url.pathname) && url.pathname !== '/favicon.svg') {
          throw requestError('Page or asset not found.',404);
        }
        // ASSETS owns only the public client. Never request config, the Worker or user-provided paths from it.
        const target = new URL(shell ? '/' : url.pathname,url.origin);
        const asset = await env.ASSETS.fetch(new Request(target, {method:request.method}));
        if (!asset.ok || (!shell && asset.headers.get('Content-Type')?.includes('text/html'))) {
          throw requestError('Asset not found.',404);
        }
        const headers = new Headers(asset.headers);
        for (const [name,value] of Object.entries(security)) headers.set(name,value);
        headers.set('Cache-Control',shell ? 'no-cache' : 'public, max-age=31536000, immutable');
        return new Response(request.method === 'HEAD' ? null : asset.body, {status:asset.status, headers});
      } catch (error) {
        const {status,payload} = errorResult(error);
        return json(status,payload,security);
      }
    }
  };
}
