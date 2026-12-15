# Private Atlas on Cloudflare Pages

Choose a separate Pages project for a private installation if the public demo should stay available. The worker serves one operator and forwards their signed-in Supabase access token to PostgREST. Cloudflare keeps the compiled source-to-table mapping on the server. The publishable key is intentionally available to the sign-in client.

1. Prepare an external workspace directory with atlas.json and pages/*.json. Start from [the full workspace](workspace.md), or map existing tables and begin read-only. App startup never runs SQL or creates an account. The supplied example SQL is an explicit, transactional setup for a fresh project.
2. Use an existing permanent Supabase email/password user, their UUID, a project URL and a publishable key. Confirm authenticator enrollment and verification are enabled. Verify row policies and grants in Supabase. Before enabling edits or deletes, configure a unique identity and a database-managed UUID revision column on the relation.
3. Install and build. Config is read during this build. Never store a secret or personal seed data in the public asset directory.

```sh
npm ci
ATLAS_CONFIG_DIR=/absolute/path/to/my-workspace npm run build:live-pages
```

4. In the private Pages project's **Settings → Variables and Secrets**, set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `ATLAS_OWNER_ID` for Production. Configure Preview separately if needed. Omit `ATLAS_MODE` or set it to `supabase`. Enabling the optional [Database Map and GitLab jobs modules](modules.md) requires their dedicated runtime settings. The project URL and publishable key enable the sign-in screen. Until you set a valid owner UUID, Atlas refuses every request for workspace data, including requests from signed-in accounts.
5. Deploy **dist-live-pages** (including the generated `_worker.js`) to that project. Use a Pages-compatible Wrangler CLI, select the production branch, and redeploy after changing runtime bindings. For example, from the repository root:

```sh
npx wrangler pages deploy dist-live-pages --project-name YOUR_PRIVATE_PAGES_PROJECT --branch main
```

6. Open a fresh signed-out browser. Confirm the sign-in screen and that /api/manifest requires authentication. Sign in as the owner and verify a read and permitted write on disposable data, then reload. A second account should be rejected. The operator can deploy a different page config against the same data without migrating the database.

## Owner sign-in and MFA rollout

The live client uses a six-digit authenticator code. Every protected route requires both the configured permanent owner and a Supabase-validated session at assurance level `aal2`. This includes the manifest, the optional modules and all data operations. The public demo remains independent.

1. Confirm you control the owner email account and have independent administrator access to the Supabase project for recovery. Enable TOTP enrollment and verification. If the plan supports it, enable [leaked password protection](https://supabase.com/docs/guides/auth/password-security). Use a unique generated password. Review other apps before changing shared Auth settings.
2. For the existing 16-table installation, the [writer retirement](../supabase/migrations/20261213125531_retire_atlas_legacy_writer.sql) is already recorded as version `20261213125531`. Do not run it twice. It retains only the permanent reader and removes excess API grants. It makes no changes to Auth users, application rows or other schemas. Older clients depending on the retired account can no longer read or write these tables.
3. Deploy the MFA-capable client and server together. Sign in on a trusted device promptly. On first use add the displayed setup key to your authenticator and keep a secure recovery copy. Never send the key or an authenticator code in a support request. Verify a code, then sign out and test a second login. An optional checkbox closes the owner's other sessions across the shared project. It is off by default.
4. The original installation recorded MFA enforcement as version `20261213135101`. Do not reapply it. For a matching legacy installation, verify a second sign-in before applying the [separate MFA policy](../supabase/migrations/20261213135101_require_atlas_owner_mfa.sql) in the intended project. The guard checks all 16 tables and the reader's verified factor. Merging or deploying Atlas does not run database migrations. The files here represent only Atlas changes to a shared database. Do not push a replacement history to the project.
5. Confirm all 16 tables still have the original owner SELECT policy plus the restrictive MFA policy. Test ordinary reads with the owner. Check that password-only sessions cannot read rows and that writes are denied using disposable data. A different installation must add its own restrictive [MFA policy](https://supabase.com/docs/guides/auth/auth-mfa) alongside its owner rules. The Worker alone cannot protect direct Data API calls.

**Recovery.** If the authenticator is lost, use the backup first. Otherwise verify the account through a trusted administrative channel, retire the lost factor and revoke affected sessions via Supabase Auth. Enroll again through the MFA-capable client. The restrictive policy can stay enabled during re-enrollment. Keep the owner and MFA policies in place and avoid rolling back to an older client that cannot challenge for MFA.

**Session limits.** Provisional credentials and authenticator setup material remain in memory for up to five minutes. By default, Atlas clears local access after 30 minutes of inactivity or 12 hours total, including on return from a suspended tab. On a personal device, you can opt in during MFA verification to stay signed in for up to 24 hours, even while idle. The longer session starts only after successful verification. Refreshes never restart the clock.

**Sign out when finished.** Atlas stores verified credentials in the tab’s `sessionStorage`. Browsers can copy this storage when duplicating a tab or restore it after a restart. Closing the browser can leave you signed in. Use **Sign out** in each open Atlas tab. Atlas warns you if it cannot confirm remote sign-out. Previously issued access tokens may remain valid until expiry.

These limits operate in the browser and do not replace Auth or database authorization. Configure server-side limits separately where supported. See the [session roadmap](session-roadmap.md) for a server-managed persistent session design.

Private saved views stay in memory until reload or sign-out. At startup, Atlas removes earlier private view entries with saved search and filter values. Presentation settings and demo views are preserved.

## Logging weight in the Otherhours workspace

The protected Otherhours deployment uses `--weight-log` to add a **Log weight (lb)** form to Weight and Capture. The date defaults to today in the workspace timezone. Each date accepts one positive measurement. Changing the chart to kilograms leaves the input and stored values in pounds.

Apply the [Weight migration](../supabase/migrations/20261214022728_allow_owner_weight_entries.sql) once after MFA enforcement and before deploying the form. It converts the imported dates to calendar dates, accepts decimal measurements and grants the verified owner insert access to the two Weight columns. An invalid date or two rows for the same day aborts the transaction. The existing owner and MFA policies stay in place. Edits, deletes and writes to other tables remain disabled.

The deployment flag upgrades the private packed configuration during the build. Ordinary configurations and builds keep their declared permissions. When replacing the packed configuration with one that defines its own Weight form, remove the flag from the deployment command in the same release. To suspend logging at the database, revoke `INSERT ("Date", "Weight")` on `public."Weight"` from `authenticated` and drop only `atlas_owner_log_weight` on that table. Keep the date and numeric columns to preserve existing measurements.

## Building pages

Keep the default dashboard layout to mix charts, forms and tables on one screen. Give a page `"layout": "sections"` for a selector that loads one block at a time and keeps the selection in the URL. Add a **breakdown** block to total a numeric field by a text category. The view should select an amount in a single unit. For example:

```json
{"id":"categories","type":"breakdown","title":"Spending by category","view":"purchases","group":"category","value":"amount_usd","unit":"USD"}
```

Validate the configuration with `npm run config:check -- /absolute/path/to/my-workspace`. Ordinary pages reuse the table, form, line and breakdown blocks. Database Map and CI/CD are compiled modules for data that needs a specialized view.

## Automatic production deployment

After verification passes on a protected push to `main` in `otherhours/atlas`, GitLab runs `deploy-production`. The job builds the private site in a temporary directory and uploads it to `otherhours-atlas` with the Git commit SHA. It checks the current branch head before building and uploading, serializes releases, and verifies the project, environment and commit in Wrangler’s response. Merge request pipelines run the tests without publishing. A failed deployment can be retried from the current main pipeline. If configuration is incomplete, the job lists every missing variable by name and stops before upload. Never substitute a demo bundle for the private workspace.

Keep these GitLab CI/CD variables protected and scoped to the `production` environment. Turn off expansion and mask their values.

- `CLOUDFLARE_ACCOUNT_ID` identifies the account containing the Pages project.
- `CLOUDFLARE_API_TOKEN` is a dedicated token with Cloudflare Pages Edit for that account.
- `WORKSPACE_B64` contains compressed workspace definitions and optional catalog metadata. To refresh it on macOS, run the following command locally and replace the GitLab variable with the clipboard contents.

```sh
node scripts/ci/pages/workspace.mjs pack /absolute/path/to/my-workspace | pbcopy
```

The packer reads only the validated configuration, referenced pages, and optional catalog. It excludes seeds and credentials. Treat the result as private because encoding does not encrypt it. Keep the Supabase and owner bindings on Cloudflare. No build of the private Worker is saved as a GitLab job artifact. The public demo artifact in the verify job is separate.
