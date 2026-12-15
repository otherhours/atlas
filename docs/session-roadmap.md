# Session roadmap

## Objective
Reduce repeated authentication while keeping owner-only access and MFA enforcement on every protected route and database policy. No public data access, anonymous writes, or service-role credentials in the client.

## Phase 1 — bounded trusted tab
Keep the default 30-minute idle and 12-hour lifetime. Offer an explicit personal-device option only at MFA verification. Keep the verified session in the existing tab storage for at most 24 hours. Do not persist refresh tokens in localStorage. No changes to the database, shared Auth settings, or privilege boundaries. The browser enforces these timeouts locally. Warn users that duplicated or restored tabs may retain access and advise them to sign out explicitly.

**Restore check.** Use a disposable browser profile with session restore enabled and synthetic data. Opt in, restart the browser and verify that a restored session at 23 hours still uses its original start time. At 24 hours, restoring the tab must require sign-in before any refresh or private read. Repeat after explicit sign-out and confirm the restored tab stays signed out.

## Phase 2 — server-managed browser sessions
Atlas already proxies workspace data via its Node server or Pages Worker. Move the login/challenge/verification/refresh/logout exchange behind the same origin. Design an opaque, high-entropy session identifier delivered via a host-only Secure, HttpOnly, SameSite cookie; use a session cookie by default and persistent cookie only on opt-in. Store refresh credentials encrypted at rest in an isolated, server-only session store with atomic rotation per session. Select and exercise a compatible store for Pages and Node before implementation (a globally coordinated Cloudflare store for Pages, an equivalent transactional store for Node). Do not store raw refresh tokens in a browser-accessible store or use service-role authorization for workspace reads. Check the real Supabase owner and aal2 on every protected route; forward only the verified user's token to PostgREST. Existing RLS and write grants remain unchanged.

Enforce same-origin POSTs (including sign-in and logout), exact Origin validation, anti-CSRF protections, rate limits, no-store responses, redacted logs, and safe cookie/handle rotation on sign-in. Never send token values to the browser in JSON, URLs, or HTML. Revalidate refresh results; prevent late writes after revocation; make parallel refreshes single-flight across workers and tabs. Reject a revoked or expired session without showing cached private records. Audit session creation, revocation, expiry and suspicious events without capturing credentials. Use an authenticated device-session list and individual revoke plus sign-out-all; honor upstream revocation. Existing direct Data API tokens remain subject to Supabase's own expiry and RLS.

Starting policy to validate: untrusted browser 30-minute idle/12-hour absolute; explicitly trusted personal browser 24-hour idle/7-day absolute, with sensitive changes requiring recent MFA (e.g. within 10 minutes) and recovery independent of the browser. Consider a 24-hour absolute limit first for installations containing finance or health data. Use IP changes only as a potential risk signal, never as proof of identity; mobile networks and VPNs change IP routinely. Prefer revocable device handles to fingerprinting. Normal reads and ordinary permitted logging should not demand fresh MFA during a valid verified session. Do not change shared project-wide Supabase configuration without reviewing other apps and available plan features.

## Phase 3 — passkeys
Evaluate native Supabase WebAuthn once production-ready for the pinned client and hosted project. Verify the exact AAL claim and compatibility with all existing RLS checks before enabling it; do not relax aal2 just to allow a passkey. Keep TOTP and independent recovery until validated. Ente Auth already works with standard TOTP enrollment; Atlas need not integrate directly with Ente.

## Release gates
- Unauthenticated, wrong-owner, and aal1 requests remain denied at worker and database layers, including direct API calls.
- Verified owner can read and perform only the already permitted writes.
- Test reload, tab close/reopen, separate tabs, browser restart, idle/absolute expiry, failed refresh, concurrent refresh, duplicate/replayed cookie, session revocation, late responses after logout, CSRF, and different network conditions.
- Cookie mode must support logout and revoke, not leak data into caches or logs, handle multiple browsers independently, and fail closed with store/Auth outages. Test Node, Pages and disposable database fixtures.
- Keep existing production protections during rollout; test against a disposable environment first. An operator must review persistent-session policy and shared Auth impact before deploying. Roll back to the current tab-only verified flow and revoke persistent sessions if needed.
