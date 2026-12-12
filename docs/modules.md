# Optional modules

Modules add specialized screens to Atlas navigation. The core pages and Supabase row adapter work independently. Module credentials belong in the server process environment. Keep them out of workspace JSON, client settings, screenshots and version control.

In demo mode set `ATLAS_DEMO_MODULES=1` and restart. **Database Map** and **CI/CD** will then use synthetic examples with zero upstream connections. Live module switches are separate. Each live module's API and cached results require the configured Atlas owner's session. Responses are cached server-side within an installation for 20 seconds.

## Database Map

In live Supabase mode configure:

| Setting | Value |
|---|---|
| ATLAS_DATABASE_MAP | 1 |
| ATLAS_MAP_PROJECT_REF | The single Supabase project ref whose structure the owner may inspect |
| ATLAS_MAP_SCHEMA | Schema to inspect; defaults to public |
| ATLAS_MAP_ACCESS_TOKEN | Supabase Management API credential permitted to read database metadata for this project |

Open **Database Map** and search by column or relation name. Select a relation to inspect column types, key membership and its row-level security setting. Follow a neighbor in the diagram to inspect the referenced or referencing relation. A fixed read-only catalog query examines the named schema. It returns up to 250 relations and their intra-schema foreign keys, preserving the column order of composite keys. The RLS flag reports the relation setting. It does not audit grants or policy correctness. The Management API endpoint is currently beta. Review the required token permission before enabling this module. [Supabase read-only query endpoint](https://supabase.com/docs/reference/api/v1-read-only-query)

## CI/CD

In live Supabase mode configure:

| Setting | Value |
|---|---|
| ATLAS_GITLAB_CI | 1 |
| ATLAS_CI_PROJECT_IDS | Comma-separated numeric project IDs, up to eight |
| ATLAS_CI_ORIGIN | Operator's HTTPS GitLab origin, defaults to https://gitlab.com |
| ATLAS_CI_ACCESS_TOKEN | A GitLab token with read API access to the configured projects |

Open **CI/CD** to see the newest default-branch pipeline per project, up to 20 jobs from that pipeline and up to five recent project deployments across refs. Jobs and deployments have independent availability states. The UI omits CI logs, environment URLs and deployment variables. An unavailable project appears alongside the remaining projects. The integration performs read requests only.

Each module's initial live setup is operator-owned. Test the chosen credential and target on a disposable project first. Misconfigured modules produce a local error on use; other pages can still load.

### Owner-provided Database Map snapshot

For an installation without a Management API credential, save `catalog.json` beside its `atlas.json` and enable `ATLAS_DATABASE_MAP=1` in the live runtime. When the file is present, Database Map displays the supplied snapshot and its UTC capture time. With the file absent it uses the existing live metadata connector. Disable the module to remove it from navigation and deny its API route.

An example for a configured public source exposing `runs`:

```json
{
  "schema": "public",
  "capturedAt": "2026-12-12T15:30:00.000Z",
  "tables": [{
    "name": "runs",
    "kind": "Table",
    "rls": null,
    "columns": ["id", "distance"],
    "types": ["uuid", "double precision"],
    "primary": ["id"],
    "relationships": []
  }]
}
```

Include only relations in the operator's public-schema source configuration and columns exposed by those sources. List types in column order. Supported types include common built-in PostgreSQL numeric, text, temporal, boolean, UUID, JSON, binary and network types and their arrays. Use `null` for an unknown or unsupported type instead of guessing. A relation can also have `null` for kind, RLS, primary key or relationships. An empty primary/relationship list means verified absence within the captured scope. Use declared constraint metadata for primary and foreign keys. A page's chosen identity, a name ending in `_id`, or successful row reads do not establish a database constraint or RLS setting.

Each declared relationship has four fields: `name`, `columns`, `target`, and `targetColumns`. The target relation and both ordered column lists must appear in the snapshot. Exclude or mark uncertain relationships outside the configured subset. Row values, defaults, connection strings, policy bodies and credentials have no place in this file. Unrecognized properties are rejected before packaging.

Validate the directory with `npm run config:check -- /absolute/path/to/config`. Restart a Node installation to reload its snapshot. Rebuild and redeploy live Pages with the private `ATLAS_CONFIG_DIR` when its schema changes. The live build includes validated metadata in the server-side Worker. Only the authenticated operator receives snapshot data through the module API. Keep the operator directory and Worker output out of public source control.
