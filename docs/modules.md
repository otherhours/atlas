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
