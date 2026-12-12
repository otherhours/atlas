# Build a page for your data

An installation reads one directory of JSON at startup. Each source declares a database relation and its allowed operations. Each view selects, filters and orders rows from a source. A page arranges blocks that read a view or write to one source. Several pages can share a view. Several blocks on one page can use different sources.

## Run a complete alternative configuration

From the repo root, install dependencies and build the client once. On a clean checkout:

```sh
npm ci
npm run build
```

To try the running log, start a new process with its own configuration directory:

```sh
ATLAS_CONFIG_DIR="$PWD/examples/running" npm run start:demo
```

Open the URL printed at startup. The home page shows distance per run in kilometers, a form for date, distance and minutes, and a history table. Enter a fictional run and confirm that both views update. This recipe works with the same server and browser build as Weight. Quit the server before starting another on the same port. Demo writes are held in the process and reset when it restarts.

For your own copy, put the entire example directory outside the checkout and point `ATLAS_CONFIG_DIR` there. A read-only mount is sufficient. Keep a private backup of this directory. Business records live in the configured source.

## How Morning planning fits together

The default example's `atlas.json` registers four sources and three pages. Open `examples/demo/pages/morning-planning.json` to see the whole page.

| Block | Binding | Result |
| --- | --- | --- |
| Due today | Table using the `work-today` view | Includes open tasks due on the current calendar day in the configured timezone. Sorts by due time and then ID. |
| Recent decisions | Table using `latest-decisions` | Shows up to three decisions, newest first. |
| Write a morning note | Create form using `morning-notes` | Appends a dated priority. The Morning notes table on Records reads the same source. |

To add a page to an existing config, save its definition as `pages/<id>.json`, add the ID to the ordered `pages` array, and declare any new sources and views in `atlas.json`. Choose `home` from those page IDs. Restart after validation. New data appears wherever a view includes that record. A filter, limit, or sort may place it outside the visible rows.

For a read-only morning page, remove the note block. If this installation should never write notes, remove `create` from that source's permissions, set its `writable` array to empty, and verify the database role has matching restricted grants. Removing an entry from navigation changes the presentation and leaves database rows intact.

## Map a different schema

1. Pick a source ID, for example `runs`. Set `schema` and `relation` to an existing exposed Supabase relation. Use its actual field names and types. Supply its unique database identity, or use `identity: []` with `permissions: ["read"]` and `writable: []` for an unkeyed import. Read-only views preserve duplicates and sort on the configured order followed by remaining projected fields. Source edits between requests can shift offset-based pages. Each request returns at most 100 rows. The source ID can be stable across installations that use different underlying relations.
2. Start with `permissions: ["read"]` and `writable: []`. Create one view selecting only the fields you need. Use an explicit sort order and a unique final sort key. A relation that stores numeric values as text needs a correctly typed database projection before it can supply a numeric chart.
3. Create a table block against that view. A line block uses a temporal field for x and a numeric field for y. Set the unit to match the stored values. Changing the unit label will not convert the data.
4. To capture data, explicitly add `create`, list the writable fields, and add a form with `action: "create"`. The database must provide defaults for any required fields excluded from input. Check constraints, types, ownership policies and precision on a disposable equivalent first.
5. Validate a copied config before deployment. Confirm ordering, empty results, time boundaries, and a new row appearing in all relevant views. Keep schema alterations separate from deploying a new page.

## Try the sample against a disposable Supabase project

Create a disposable project and one existing Auth email/password user. Copy its UUID from Auth. Review `examples/disposable-schema.sql`, replace the owner UUID placeholder, and execute it once using the SQL editor in that disposable project. The script creates six distinct sample tables, access policies, column grants and a few fictional planning records inside a transaction. A collision with an existing table aborts the transaction. The running example uses only the runs table. The sample does not change existing relations or the project's default privileges.

Set `ATLAS_MODE=supabase`, `ATLAS_CONFIG_DIR`, `ATLAS_OWNER_ID`, `SUPABASE_URL`, and `SUPABASE_PUBLISHABLE_KEY` in the server environment, then start the server with `npm start`. Sign in with the disposable owner's account. Create a measurement and a note, sign out, restart, sign back in, and verify both retained their values. Create a second disposable Auth account, then run `examples/check-disposable-access.sql` in the SQL editor. This check explicitly switches database roles and JWT claims and rolls back its test note. Follow up through the HTTP API with separate real sign-ins. Verify an anonymous request and the other account cannot read or insert sample records. An unrestricted query in the SQL editor uses administrator rights.

For an existing database, skip the sample SQL and map already authorized sources. Supabase real mode reads from the database. The JSON fixtures belong to demo mode. Protect remote access with TLS and keep the operator's credentials and deployment config outside the public repository.

## Try the studio workspace

```sh
ATLAS_CONFIG_DIR="$PWD/examples/studio" npm run start:demo
```

The fictional studio profile includes Weight, People, Finance, Data, Movies, Logs and All tables. Accounts and ledger entries share a page; decisions and events share another. All tables uses a table block for each configured source. Data keeps the `work` slug while displaying its own label. These examples use the ordinary page builder with no per-domain UI code. The records, contacts and finances are synthetic.

Weight supports entry. People permits edits to name, discipline and last-contact date and demonstrates version-guarded deletion. Finance, Data, Movies and Logs are read-only examples. The All tables page reuses the same views and permissions. Legacy contact check-in workflows, subscriptions, chart smoothing and database discovery require separate implementation or verification. The disposable SQL covers the default and running profiles. To use studio with a real installation, map its sources and fields to your own authorized relations.

## Try a guarded contact edit

The optional Studio profile enables update and delete on People. For a live disposable test, use a private copy of the Studio config, keep the collaborators source and view, set pages to ["people"] and home to "people". That reduced profile uses the explicitly provisioned contacts table. The example table uses a primary key and a server-generated UUID revision. Both are selected by the view. Each edit matches the original identity and revision. Every database update changes the revision, including changes made by tools outside Atlas. The operator cannot post a new identity, owner or revision as an editable value.

Open the same contact in two browser tabs and begin editing in both. Save a change in the first tab, then submit the second tab's stale edit. The first change should persist. Reload to see the latest values before trying again. The disposable example grants updates for contact name, discipline and last-contact date only. The delete action also requires the current revision. Removing a contact deletes its database record. To allow edits without deletion, remove the delete permission and revoke the database DELETE privilege.

To keep this source read-only, use `permissions: ["read"]`, set `writable: []`, remove `versionField`, and remove the version from the view if it is no longer needed. Adjust the actual database grants and policies as well. Changing Atlas config alone does not revoke an authenticated user's direct Data API permissions.

## Run the PostgreSQL policy smoke test

The `verify-postgres-rls` CI job starts a fresh PostgreSQL service and installs two disposable roles, two fictional users, and a minimal `auth.uid()` function. It executes the sample schema and the policy test as actual SQL. A passing job covers database grants, row isolation, database-generated versions and stale-write handling. Supabase Auth, PostgREST and the HTTP deployment still require their own checks.

For a local run, install the PostgreSQL client utilities and start a fresh disposable PostgreSQL container. The shell below generates a temporary password and binds the container only to the local interface. Use an available local port and container name.

```sh
export PGPASSWORD="$(openssl rand -hex 20)"
docker run --detach --rm --name atlas-rls-local \
  -p 127.0.0.1:55432:5432 \
  -e POSTGRES_DB=atlas_rls_test -e POSTGRES_USER=atlas_test_admin \
  -e POSTGRES_PASSWORD="$PGPASSWORD" postgres:17-alpine
PGHOST=127.0.0.1 PGPORT=55432 PGUSER=atlas_test_admin \
  ATLAS_DISPOSABLE_DB=atlas_rls_test sh scripts/test-rls.sh
docker stop atlas-rls-local
unset PGPASSWORD
```

The script edits database-wide roles in that temporary cluster. Use a new container for every run. It refuses a remote host, a different login or database name, and a cluster with existing app roles or relations.

## Filter a view to a fixed period

A view can use `range` on a date or timestamp field. `from` is inclusive and `until` is exclusive. Supply both endpoints, with `until` later than `from`. For example, the following filter includes every measurement in January and excludes February 1:

```json
{"field":"measured_on","op":"range","from":"2026-01-01","until":"2026-02-01"}
```

For a timestamp, include the UTC offset at each boundary. This example spans the New York day when daylight-saving time starts. Values with equivalent offsets compare as the same instant, to microsecond precision:

```json
{"field":"due_at","op":"range","from":"2026-03-08T00:00:00-05:00","until":"2026-03-09T00:00:00-04:00"}
```

Place the filter in the view's `filters` array. All filters in that array apply together. Use `today` for a window that advances with the workspace timezone.

### Chart an imported text date

For a read-only legacy relation, keep the date field declared as `text` and set `"dateFormat": "iso-or-english-month"` on its line block. Use an unlimited view selecting the text field and a numeric field. Atlas parses the full result and orders the points by date. This mapping changes the chart only; stored records and table displays retain their original values.

Accepted strings include `2026-10-01`, `October 1, 2026`, `Oct 1, 2026`, and an ISO timestamp with a timezone such as `2026-10-01T12:00:00Z`. Date-only entries represent calendar days in UTC; zoned timestamps are ordered by instant and labeled by UTC day. The chart reports omitted records for impossible or ambiguous dates such as `February 30, 2026` or `03/04/2026`. If the view exceeds the 5,000-row chart budget, Atlas shows a completeness warning. To chart a larger mixed-format history, expose a database view with a typed date column. Omit the optional unit when the stored measurement has no verified unit.
