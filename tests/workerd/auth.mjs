import atlas from './atlas.mjs';

const ownerId = '00000000-0000-4000-8000-000000000001';
const ownerToken = 'fixture.' + btoa(JSON.stringify({sub: ownerId, role: 'authenticated', aal: 'aal2'})).replaceAll('=', '') + '.test';
const env = {
  SUPABASE_URL: 'https://supabase.example',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_native_fixture',
  ATLAS_OWNER_ID: ownerId
};

export default {
  // The runtime delivers the built Worker's actual outbound fetches here.
  fetch(request) {
    if (request.headers.get('apikey') !== env.SUPABASE_PUBLISHABLE_KEY) {
      return new Response(null, {status: 401});
    }
    const {pathname} = new URL(request.url);
    const token = request.headers.get('authorization');
    if (pathname === '/auth/v1/user') {
      if (token === 'Bearer redirected') return Response.redirect(env.SUPABASE_URL + '/unexpected', 302);
      if (token === 'Bearer expired') return new Response(null, {status: 401});
      return Response.json({id: token === 'Bearer ' + ownerToken ? ownerId : '00000000-0000-4000-8000-000000000002'});
    }
    if (pathname === '/unexpected') return Response.json({id: ownerId});
    if (pathname.startsWith('/rest/v1/') && token === 'Bearer ' + ownerToken) {
      return Response.json([], {headers: {'Content-Range': '*/0'}});
    }
    return new Response(null, {status: 404});
  },

  async test() {
    async function expect(path, token, status) {
      const request = new Request('https://atlas.example' + path, {
        headers: token ? {Authorization: 'Bearer ' + token} : {}
      });
      const response = await atlas.fetch(request, env);
      if (response.status !== status) {
        throw new Error(path + ' expected ' + status + ', received ' + response.status + ': ' + await response.text());
      }
      return response.json();
    }

    await expect('/api/manifest', '', 401);
    const manifest = await expect('/api/manifest', ownerToken, 200);
    await expect('/api/views/' + manifest.views[0].id + '/rows', ownerToken, 200);
    await expect('/api/manifest', 'other', 403);
    await expect('/api/manifest', 'expired', 401);
    await expect('/api/manifest', 'redirected', 502);
  }
};
