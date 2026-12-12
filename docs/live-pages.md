# Private Atlas on Cloudflare Pages

Choose a separate Pages project for a private installation if the public demo should stay available. The worker serves one operator and forwards their signed-in Supabase access token to PostgREST. Cloudflare keeps the compiled source-to-table mapping on the server. The publishable key is intentionally available to the sign-in client.

1. Prepare an external workspace directory with atlas.json and pages/*.json. Start from [the full workspace](workspace.md), or map existing tables and begin read-only. App startup never runs SQL or creates an account. The supplied example SQL is an explicit, transactional setup for a fresh project.
2. Use an existing Supabase email/password user, their UUID, a project URL and a publishable key. Verify row policies and grants in Supabase. Before enabling edits or deletes, configure a unique identity and a database-managed UUID revision column on the relation.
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

## Building pages

Keep the default dashboard layout to mix charts, forms and tables on one screen. Give a page `"layout": "sections"` for a selector that loads one block at a time and keeps the selection in the URL. Add a **breakdown** block to total a numeric field by a text category. The view should select an amount in a single unit. For example:

```json
{"id":"categories","type":"breakdown","title":"Spending by category","view":"purchases","group":"category","value":"amount_usd","unit":"USD"}
```

Validate the configuration with `npm run config:check -- /absolute/path/to/my-workspace`. Ordinary pages reuse the table, form, line and breakdown blocks. Database Map and CI/CD are compiled modules for data that needs a specialized view.

## Automatic production deployment

After verification passes on a protected push to `main` in `otherhours/atlas`, GitLab runs `deploy-production`. The job builds the private site in a temporary directory and uploads it to `otherhours-atlas` with the Git commit SHA. It checks the current branch head before building and uploading, serializes releases, and verifies the project, environment and commit in Wrangler’s response. Merge request pipelines run the tests without publishing. A failed deployment can be retried from the current main pipeline.

Keep these GitLab CI/CD variables protected and scoped to the `production` environment. Turn off expansion and mask their values.

- `CLOUDFLARE_ACCOUNT_ID` identifies the account containing the Pages project.
- `CLOUDFLARE_API_TOKEN` is a dedicated token with Cloudflare Pages Edit for that account.
- `ATLAS_WORKSPACE_B64` contains compressed workspace definitions and optional catalog metadata. To refresh it on macOS, run the following command locally and replace the GitLab variable with the clipboard contents.

```sh
node scripts/ci/pages/workspace.mjs pack /absolute/path/to/my-workspace | pbcopy
```

The packer reads only the validated configuration, referenced pages, and optional catalog. It excludes seeds and credentials. Treat the result as private because encoding does not encrypt it. Keep the Supabase and owner bindings on Cloudflare. No build of the private Worker is saved as a GitLab job artifact. The public demo artifact in the verify job is separate.
