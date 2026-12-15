# <img src="src/client/brand/atlas.svg" width="32" height="32" align="middle" alt=""> Atlas

Atlas is a configurable visual workspace for Supabase. Run the app on Cloudflare Pages or on your own Node server. Compose tables, charts and forms into pages using JSON files you keep in your own directory. A page can bring together several sources. The **Morning planning** example shows open tasks due today, the latest three decisions, and a form that writes a morning note.

[Report a security issue privately](SECURITY.md) · [MIT license](LICENSE) · [Third-party notices](THIRD-PARTY-NOTICES.txt)

[Workspace guide](docs/workspace.md) · [Eight examples](docs/example-workspaces.md) · [Screenshots and architecture](docs/workspace-review.md) · [Roadmap](docs/roadmap.md)

## Run the demo

Use Node 24.15 or later in the Node 24 LTS line. The downloadable archive includes the production client, so you can start it immediately with `npm run start:demo`. To build from a source checkout:

```sh
npm ci
npm run build
npm run start:demo
```

Open **http://127.0.0.1:4173**. The full example includes Morning planning, Weight, People, Finance, Data, Movies, Logs, All tables, Database Map and CI/CD. Create a note in Morning planning and open Logs to see it. Use Finance’s section picker to switch between account balances, spending by category and renewals. Demo changes last until the process stops. No login or database account is needed. To try the same build with different pages, stop the process and run one of the following:

```sh
ATLAS_CONFIG_DIR=examples/running npm run start:demo
ATLAS_CONFIG_DIR=examples/studio ATLAS_DEMO_MODULES=1 npm run start:demo
```

Choose from [eight fictional workspaces](docs/example-workspaces.md) covering personal finance, fitness, projects, CRM, media, habits, developer operations and personal knowledge. Start with `ATLAS_CONFIG_DIR=examples/finance npm run start:demo`.

Studio includes seven configured pages. The optional Database Map and CI/CD modules add two specialized screens with synthetic data. [Module setup](docs/modules.md)

## Cloudflare Pages demo

The [public Atlas demo](https://2df6be4b.otherhours-atlas.pages.dev/) runs the complete fictional workspace in the visitor’s browser. Changes are scoped to the tab. It needs no Supabase account, API key, Pages Function or Node server at runtime. The authenticated self-hosted installation uses the separate server build below.

Build with Node 24.15 or newer in the Node 24 LTS line:

```sh
npm ci
npm run build:pages
npm run test:pages
```

Deploy the contents of `dist-pages/` to a Cloudflare Pages project. For a Git-connected Pages build, use `npm run build:pages` as the build command and `dist-pages` as the output directory. Direct navigation to `/pages/morning-planning` works with Pages' single-page application routing.

## Run a private workspace on Cloudflare Pages

The private build uses the same UI with a Cloudflare Pages Worker that checks the signed-in operator before accessing data. The public demo and a private workspace can be deployed to separate Pages projects. See the [operator and connection guide](docs/live-pages.md).

## Use Docker

```sh
docker compose up --build -d
docker compose logs atlas
docker compose down
```

Compose publishes port 4173 on host loopback. Select an external directory with `ATLAS_WORKSPACE=/absolute/path/to/config docker compose up -d`. The directory is mounted read-only. After changing its contents, restart the service. When changing environment settings, recreate the container. For the bare image, use `docker build -t atlas:local .` then `docker run --rm -p 127.0.0.1:4173:4173 atlas:local`. Configure TLS on a reverse proxy if you choose to expose a real workspace remotely.

## Connect a real workspace

1. Prepare one Supabase project and a permanent email/password account for the operator. Enable authenticator app (TOTP) enrollment and verification. Review the [MFA rollout](docs/live-pages.md#owner-sign-in-and-mfa-rollout) before updating an existing installation. Copy an example directory outside the repository. Set the intended timezone, map your schema, and begin with read-only sources. Validate it with `npm run config:check -- /absolute/path/to/config`.
2. Ensure each configured relation has appropriate database grants and row-level security. Use a database-enforced unique key for each writable source. For a read-only relation without a unique key, set `identity: []`, `permissions: ["read"]`, and `writable: []`. UI configuration restricts what Atlas requests. The database remains responsible for who can see or change records. A disposable sample is provided in [the recipes](docs/recipes.md).
3. Create a local environment file using the example below. Use a publishable key or a legacy anon key. Atlas forwards the signed-in user's access token and verifies the owner with Supabase Auth and requires a verified second factor on each protected request. Live rows never use a service-role key.

```dotenv
ATLAS_MODE=supabase
ATLAS_CONFIG_DIR=/absolute/path/to/config
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
ATLAS_OWNER_ID=YOUR_EXISTING_AUTH_USER_UUID
```

4. After building, start with `node --env-file=.env src/server/main.mjs` and sign in. For Compose, set `ATLAS_WORKSPACE` to the host config directory in the same environment file, then run `docker compose up -d`. Compose uses `/workspace` inside the container. Optional module settings are listed separately in [module setup](docs/modules.md).
5. Verify a read, a denied action, and a permitted write in a disposable workspace first. Confirm the saved record after restarting. If a save result is uncertain, check the table before resubmitting.

## Using the workspace

Atlas uses [Otherhours Primer](src/client/primer/README.md) for typography, colors and controls. Use the half-filled circle at the bottom of the sidebar to choose System, Light or Dark. Atlas remembers your choice in this browser. On smaller screens, open the menu to reach the sidebar and use the New entry picker in Capture to switch forms.

The full example opens **Home** with measurements, balances, upcoming work and recent decisions. Use **Edit layout** to move blocks, change their widths or reset the page. The sidebar controls let you collapse the sidebar, organize pages into named groups, or pin the current page. Press Command-K or Ctrl-K to find a page. Layouts, groups, column settings and explicitly saved views stay in this browser. Saved views include filter values and search terms. Atlas does not save the query results with them.

- **Weight** displays a seven-day moving average of recorded readings. Monthly change compares the latest calendar month's average with the previous month's average. A dash means there is no comparison. When a source does not declare its unit, select the stored unit first. Conversions affect charts only. Forms, history and database values retain their original units.
- **All tables** opens one table at a time. Type part of a table name and press Enter, or choose from the list. Use **Columns** to hide fields, switch to compact rows or show long text in full. By default, long text takes up to two lines. On narrow screens, wider tables switch to a list. Use **Table** to compare columns and **List** to return. Search and sort order carry over. In the table, drag a header divider to resize a column. The divider also accepts the arrow keys. Double-click or press Enter to reset its width. Select a row to open its details. Escape returns focus to the table.
- **Filter** applies to the current page by default. Change scope to load up to 5,000 rows from that configured view, then search, sort or filter them together. **Views** saves a named combination of the controls. Use **Search all tables** for a wider search. It reads the configured table projections on demand in batches of 100, pausing after 20 batches or a batch bringing the total to 50 or more matches. **Search more rows** continues the scan. Only rows accessible through configured views are available.
- **Capture** collects existing entry forms. It uses the same field validation and write permissions as each original page. A read-only workspace with no forms displays an empty state.

The full workspace layout is recognized by the page IDs `weight`, `morning-planning`, `finance` and `tables`. When the configured start is `weight`, Atlas opens the generated Home page. Existing `/pages/weight` links still work. Other configured start pages keep their original behavior. A supplied `home` or `capture` page takes precedence over generation of that page.

## Define a page

- **Sources** declare a schema, relation, field types, identity and permitted operations. A form writes to a named source.
- **Views** select fields, filters and ordering from one source. Two blocks can display the same view. Limits cap the total results across pages.
- **Pages** live under `pages/<slug>.json`. Combine tables, forms, metrics, line and area charts, bars, category breakdowns, donuts, scatter plots, Markdown and activity feeds. See the [workspace guide](docs/workspace.md) for field bindings and linked dashboard filters. Add the slug to the page list in `atlas.json` and restart. Order in that list sets navigation order. Direct links use `/pages/<slug>`.
- **Layouts** support `dashboard` (the default), `sections` (one block at a time), `database` (a searchable table picker) and `capture` (one entry form at a time). Database pages accept table blocks and capture pages accept form blocks. Table-only pages named `tables` and untyped table-only `finance` pages use the database picker automatically. Specify `"layout": "dashboard"` to stack those tables.
- **Modules** add compiled capabilities. They require explicit operator settings and are separate from configuration-only pages.

Start with the [Running and Morning planning recipes](docs/recipes.md). The example directories are executable configurations. For editor completion, associate atlas.json with [the workspace schema](schema/atlas.schema.json) and pages/*.json with [the page schema](schema/page.schema.json) in your editor settings. For synthetic timelines, an optional `seed-anchor.json` containing an ISO date moves demo fixture dates forward to today's date in the workspace timezone. Without it, the demo preserves dates literally. The live adapter ignores fixture files.

## Maintain an installation

Keep config under your control and back up your Supabase database separately. Pin the application revision or image you deploy. Validate new config before restarting; an invalid version fails startup with a diagnostic. To roll back, restore the previous app and matching config. Switching the UI does not undo data writes. [Migration checklist](docs/migration.md)

```sh
npm test
npm run build
npm run test:dom
npx playwright install chromium
npm run test:browser
```

The unit and request suites use synthetic data and an injected upstream. A separate opt-in Data API test accepts disposable credentials to check actual RLS. The in-process DOM suite exercises the shipped client and the application HTTP handler without a listening port. GitLab CI also runs security scans.

### Local browser tests

`npm run test:browser` runs Chromium against the built client. Playwright starts the Demo, Running, Workspace and Studio examples on loopback ports 48137–48140. Profile tests launch temporary loopback servers on dynamic ports. The private tests route browser requests directly to a fresh Atlas Node handler with simulated Supabase Auth and Data API responses. They cover owner access, session refresh and expiry, read-only measurement history, chart ranges and the schema snapshot. No Cloudflare deployment or Supabase credentials are required.

To check your own page definitions after building, point the configured workspace test at the directory containing `atlas.json` and `pages/`. This test signs in as a fixture owner and opens each page and section with generated rows. It leaves the configuration and database untouched.

```sh
ATLAS_TEST_CONFIG_DIR=/absolute/path/to/config npm run test:browser -- --grep "configured workspace"
```

If Chromium or local ports are unavailable, run `ATLAS_TEST_CONFIG_DIR=/absolute/path/to/config npm run test:dom` for the in-process checks. These cover the configured blocks with synthetic data. Browser layout checks and database permissions require the browser and disposable Data API suites respectively.
- Capture drafts follow matching forms during a session. An uncertain create requires explicit review before resubmission.
- Completed the [screen review, architecture walkthrough and verification matrix](workspace-review.md). Fixed dated control names and resize targets, checked the release image and both Pages builds, and exercised owner isolation in disposable databases.

## Priorities for the next cycle

1. **Access and recovery.** Walk through capture, bulk previews, calendar inspection and conflict recovery with a screen reader on physical devices. Check focus and announcements after a record leaves a filtered view.
2. **Large changing views.** Measure boards and pivots at the current 5,000-row limit. Test concurrent inserts and deletes between offset requests before considering cursor pagination or server-side aggregates.
3. **Linked dashboards.** Investigate explicit keys for cross-view analysis. Require each view to enforce its own permissions, and show missing, duplicate and partial matches before combining totals.

Keep the [product decisions](product-review.md) current as evidence changes. Each milestone should include a reproducible test, rendered review where applicable and updated documentation.
