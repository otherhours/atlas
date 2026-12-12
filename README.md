# Atlas

Atlas is a configurable visual workspace for Supabase. Run the app on Cloudflare Pages or on your own Node server. Compose tables, charts and forms into pages using JSON files you keep in your own directory. A page can bring together several sources. The **Morning planning** example shows open tasks due today, the latest three decisions, and a form that writes a morning note.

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

1. Prepare one Supabase project and an existing email/password account for the operator. Copy an example directory outside the repository. Set the intended timezone, map your schema, and begin with read-only sources. Validate it with `npm run config:check -- /absolute/path/to/config`.
2. Ensure each configured relation has appropriate database grants and row-level security. Use a database-enforced unique key for each writable source. For a read-only relation without a unique key, set `identity: []`, `permissions: ["read"]`, and `writable: []`. UI configuration restricts what Atlas requests. The database remains responsible for who can see or change records. A disposable sample is provided in [the recipes](docs/recipes.md).
3. Create a local environment file using the example below. Use a publishable key or a legacy anon key. Atlas forwards the signed-in user's access token and verifies the owner with Supabase Auth on each protected request. Live rows never use a service-role key.

```dotenv
ATLAS_MODE=supabase
ATLAS_CONFIG_DIR=/absolute/path/to/config
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
ATLAS_OWNER_ID=YOUR_EXISTING_AUTH_USER_UUID
```

4. After building, start with `node --env-file=.env src/server/main.mjs` and sign in. For Compose, set `ATLAS_WORKSPACE` to the host config directory in the same environment file, then run `docker compose up -d`. Compose uses `/workspace` inside the container. Optional module settings are listed separately in [module setup](docs/modules.md).
5. Verify a read, a denied action, and a permitted write in a disposable workspace first. Confirm the saved record after restarting. If a save result is uncertain, check the table before resubmitting.

## Define a page

- **Sources** declare a schema, relation, field types, identity and permitted operations. A form writes to a named source.
- **Views** select fields, filters and ordering from one source. Two blocks can display the same view. Limits cap the total results across pages.
- **Pages** live under `pages/<slug>.json`. Each lists its table, line-chart, category breakdown or form blocks. Add the slug to the page list in `atlas.json` and restart. Order in that list sets navigation order. Direct links use `/pages/<slug>`.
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

The unit and request suites use synthetic data and an injected upstream. A separate opt-in Data API test accepts disposable credentials to check actual RLS. The in-process DOM suite exercises the shipped client and the application HTTP handler without a listening port. The browser suite launches two example installations and tests the built client. GitLab CI also runs security scans.
