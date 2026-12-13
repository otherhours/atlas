// Supabase Auth TOTP operations. The provisional session stays in memory.
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

async function auth(config, token, path, method = 'GET', body) {
  const response = await fetch(config.url + '/auth/v1/' + path, {
    method, cache: 'no-store', credentials: 'omit', redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: { apikey: config.publishableKey, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
  if (!response?.ok) {
    if (response?.status === 429) throw new Error('Too many attempts. Wait before trying again.');
    if (path.endsWith('/verify') && [400, 403, 422].includes(response?.status)) {
      throw new Error('Code not accepted. Try a fresh code.');
    }
    throw new Error('Could not complete authenticator verification. Sign in again.');
  }
  return response.status === 204 ? null : response.json();
}

export async function prepareFactor(config, token) {
  const user = await auth(config, token, 'user');
  const verified = (user.factors ?? []).filter(f => f.status === 'verified');
  const choices = verified.filter(f => f.factor_type === 'totp' && uuid.test(f.id))
    .map((f, index) => ({ id: f.id, label: f.friendly_name || 'Authenticator ' + (index + 1) }));
  if (choices.length) return { choices };
  if (verified.length) throw new Error('This account needs an existing authenticator app. Contact the operator for recovery.');
  const factor = await auth(config, token, 'factors', 'POST', { factor_type: 'totp', issuer: 'Atlas' });
  if (!uuid.test(factor.id) || typeof factor.totp?.secret !== 'string' || !factor.totp.secret) {
    throw new Error('No authenticator setup key was returned. Check TOTP enrollment in Supabase.');
  }
  return { choices: [{ id: factor.id, label: 'Atlas' }], secret: factor.totp.secret };
}

export async function verifyFactor(config, token, id, code) {
  if (!uuid.test(id) || !/^[0-9]{6}$/.test(code)) throw new Error('Enter a six-digit code.');
  const path = 'factors/' + id;
  const challenge = await auth(config, token, path + '/challenge', 'POST', {});
  if (!uuid.test(challenge.id)) throw new Error('Could not start verification.');
  return auth(config, token, path + '/verify', 'POST', { challenge_id: challenge.id, code });
}
