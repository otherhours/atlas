// These are local UI limits, not authorization or Supabase session limits.
export const standardIdleMs = 30 * 60_000;
export const standardLifetimeMs = 12 * 60 * 60_000;
export const trustedTabLifetimeMs = 24 * 60 * 60_000;

export function isSessionStale(session, now = Date.now()) {
  if (!Number.isFinite(session?.started) || !Number.isFinite(session?.active) ||
      session.started > now || session.active > now || session.active < session.started) return true;
  const trusted = session.trustedTab === true;
  return now - session.active >= (trusted ? trustedTabLifetimeMs : standardIdleMs) ||
    now - session.started >= (trusted ? trustedTabLifetimeMs : standardLifetimeMs);
}
