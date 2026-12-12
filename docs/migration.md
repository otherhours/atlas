# Moving an existing workspace to Atlas

Atlas can display an existing Supabase schema through a private configuration. The [full example workspace](workspace.md) uses ten fictional sources to exercise eight ordinary pages, including Morning planning, plus two optional integrations. The table lists what each Wick screen maps to and what to check before moving an existing installation. Actual account access, data, and privately configured integrations require separate verification.

| Wick URL | Current example route | Behavior and migration work |
| --- | --- | --- |
| `/apps/weight` | `/pages/weight` | Add a decimal measurement, see the trend, and browse history. Match the unit to the source. Wick's seven-measurement average and same-date replacement were specific to the old view. A duplicate date in the example live schema returns a conflict. |
| `/apps/people` | `/pages/people` | Create, inspect and edit contacts. Updates and deletes require a verified key and database-managed revision. The example records last-contact dates. A cadence-based check-in reminder needs an operator-specific implementation. |
| `/apps/finance` | `/pages/finance` | Compare balances, transactions, spending by category and renewals. The sample uses USD and negative debits. Add a separate view and section for Amazon purchases if your installation keeps them in their own relation. |
| `/apps/work` | `/pages/work` | The Data page shows the task list and work due today. Map separate imported Build, Create or Manage tables to additional sources and blocks as needed. |
| `/apps/movies` | `/pages/movies` | Record films and viewing notes, inspect details and browse the list. Map the source's status values and field types. |
| `/apps/logs` | `/pages/logs` | Write decisions, inspect prior events, and read notes entered on Morning planning. Confirm how the existing installation orders rows with matching dates. |
| `/apps/tables` | `/pages/tables` | Choose among all ten configured sources in the example. Each section binds a selected view. Put each additional permitted relation in the operator's config explicitly. |
| `/apps/schema` | `/modules/database-map` | Search relation metadata and follow relationships. The real connector inspects one configured project and schema. Existing cross-project discovery or cross-schema navigation needs a separate migration decision. |
| `/apps/gitlab` | `/modules/ci-cd` | Inspect selected projects' default-branch pipelines, jobs and recent deployments. Configure the GitLab project IDs and read credential, then test the projects on the owner's signed-in installation. |

### Preserve bookmarks

Routes above are for the full example. A different configuration can use different page IDs. Update existing bookmarks and any Raybin launcher URL after verifying your installation. For an installation where the old URLs must continue to work, configure exact redirects at its reverse proxy using the verified mapping. Translate old `?table=` selections to each configured section ID individually. For example, the full workspace opens subscriptions at `/pages/finance?section=subscriptions` and morning notes at `/pages/tables?section=morning-notes`. The public demo includes a redirect for its earlier `/pages/records` link. Wick's old launch-token fragments, favorites and table-selection parameters have installation-specific meaning.

## Prepare and rehearse

1. Make a private inventory of the screens you use and a sanitized list of expected behaviors. Keep source names, identifiers, personal records, credentials, screenshots and private workflow definitions outside the public repo.
2. Preserve your previous installation and its working configuration. Start Atlas separately with fictional examples. Use a fresh external config directory, choose a home page and owner, then add a single read-only page at a time.
3. Confirm the existing schema's types, unique identity, database role grants and row policies for the intended authenticated owner. If access was previously provided by a privileged key, an empty view may be an access mismatch. Use a disposable project to verify a least-privilege approach before changing production.
4. Compare representative records privately, using the same date range, timezone and units on both installations. Include empty data, missing fields and multiple rows with the same sort value. Record each screen as verified, deferred, or blocked and identify the missing behavior.
5. Enable a create form only after testing actual constraints and permissions on disposable data, including a second user and a repeated submission. Avoid simultaneous writes from both installations during the switch. Inspect the destination before retrying a save with an uncertain result.
6. Switch the launcher or bookmark after deciding which gaps are acceptable. Retain the previous URL and version for rollback. Rolling back the UI does not undo writes already committed to the source database. Schedule any source-data migration as a separate, explicitly approved operation.
