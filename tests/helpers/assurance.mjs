// No signing keys. Fixtures accept these exact opaque strings at the mock /user route.
export function fixtureToken(sub, aal = 'aal2') {
  const body = JSON.stringify({ sub, role: 'authenticated', aal, is_anonymous: false });
  return 'fixture.' + btoa(body).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '') + '.test';
}
