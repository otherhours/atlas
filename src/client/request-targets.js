import { normalizePage } from '../server/query.mjs';

// Only the configured Auth service receives sign-in credentials. Keep the
// destination, allowed operations and fetch options together for every caller.
const authRoutes = new Set([
  'token?grant_type=password', 'token?grant_type=refresh_token',
  'logout?scope=local', 'logout?scope=others', 'user', 'factors',
]);
const factorRoute = /^factors\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/(challenge|verify)$/i;
const privateRequest = {credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer'};

export function authTarget(origin, route) {
  const url = new URL(origin);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (origin !== url.origin || !(url.protocol === 'https:' || (local && url.protocol === 'http:'))) {
    throw new Error('Invalid sign-in origin.');
  }
  if (typeof route !== 'string' || (!authRoutes.has(route) && !factorRoute.test(route))) {
    throw new Error('Invalid sign-in operation.');
  }
  return new URL('/auth/v1/' + route, url.origin);
}

export async function requestAuth(config, route, {token, body} = {}) {
  const url = authTarget(config.url, route);
  const headers = {apikey: config.publishableKey};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return fetch(url, {
    ...privateRequest, method: route === 'user' ? 'GET' : 'POST', headers,
    signal: AbortSignal.timeout(route.startsWith('logout?') ? 8000 : 15000),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function validId(id) {
  if (!id || id.length > 64 || id[0] < 'a' || id[0] > 'z') return false;
  return [...id].every(c => (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c === '_' || c === '-');
}

// No caller supplies a query string. Only view reads accept a page, using
// the same bounds as the server and fixed parameter names.
export function workspaceTarget(path, page) {
  const invalid = () => new Error('Workspace requests must target a local API route.');
  if (typeof path !== 'string' || !path.startsWith('/api/') || path.length > 256) throw invalid();
  if (path === '/api/manifest' && page === undefined) return '/api/manifest';
  const parts = path.split('/');
  const [, , kind, id, resource] = parts;
  if (!validId(id)) throw invalid();
  if (kind === 'modules' && parts.length === 4 && page === undefined) return '/api/modules/' + id;
  if (parts.length !== 5 || resource !== 'rows') throw invalid();
  if (kind === 'sources' && page === undefined) return '/api/sources/' + id + '/rows';
  if (kind !== 'views') throw invalid();
  const target = '/api/views/' + id + '/rows';
  if (page === undefined) return target;
  if (!page || !Object.hasOwn(page, 'offset') || !Object.hasOwn(page, 'limit')) throw invalid();
  const upcoming = Object.hasOwn(page, 'upcoming');
  if (Object.keys(page).length !== (upcoming ? 3 : 2) ||
      (upcoming && (id !== 'all-work' || page.upcoming !== true))) throw invalid();
  const {offset, limit} = page;
  if (offset === undefined || limit === undefined) throw invalid();
  normalizePage({}, {offset, limit});
  return target + '?offset=' + offset + '&limit=' + limit + (upcoming ? '&upcoming=1' : '');
}

export function workspaceRequest(path, method = 'GET', page) {
  const target = workspaceTarget(path, page);
  const writes = target.startsWith('/api/sources/');
  if (writes ? !['POST','PATCH','DELETE'].includes(method) : method !== 'GET') {
    throw new Error('Unsupported workspace operation.');
  }
  return ({headers, body, signal}) => {
    const deadline = AbortSignal.timeout(20000);
    return fetch(target, {
      ...privateRequest, mode: 'same-origin', method, headers, body,
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    });
  };
}
