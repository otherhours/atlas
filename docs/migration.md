# Moving an existing workspace to Atlas

An operator can adapt an existing Supabase schema in place. The reference build exercises Weight, a composite Morning planning page, selected records, an independent Running installation, and a Studio profile with seven ordinary workflows. The table below identifies candidate mappings for a previous installation. It is a migration checklist. Treat every live parity claim as unverified until the operator checks it against their own data.

| Previous screen | Starting point | Check before cutover |
| --- | --- | --- |
| Weight | Measurement form, history and line chart | Map date, units and precision. Compare chart range, missing dates, any smoothing, ordering and same-day behavior. |
| People | People sample with guarded updates to approved columns | Verify the real primary key and a database-managed revision before granting updates. Review private details, history, check-in actions and delete requirements separately. |
| Finance | One block per account, transaction, purchase or subscription view | Verify signs, zero values, currency, nulls and date sorting. Begin with read-only imports. |
| Data | Explicit views over work items and task records | Reconcile source names, status values, timezone and due dates. |
| Movies | A watchlist table | Verify optional descriptions, ordering, notes and detail fields. |
| Logs | Independent decisions and events views | Verify chronology and how missing dates and long notes display. |
| All tables | A Records page composed of individually approved views | Inventory required tables and fields. The sample Records page includes only two selected views. |
| Database Map | Specialized schema visualization | Treat discovery, cross-project relationships and privileged metadata access as a separate integration milestone. |
| CI/CD | Specialized project and pipeline integration | Check project allowlisting, provenance, freshness and read authorization separately. |

## Prepare and rehearse

1. Make a private inventory of the screens you use and a sanitized list of expected behaviors. Keep source names, identifiers, personal records, credentials, screenshots and private workflow definitions outside the public repo.
2. Preserve your previous installation and its working configuration. Start Atlas separately with fictional examples. Use a fresh external config directory, choose a home page and owner, then add a single read-only page at a time.
3. Confirm the existing schema's types, unique identity, database role grants and row policies for the intended authenticated owner. If access was previously provided by a privileged key, an empty view may be an access mismatch. Use a disposable project to verify a least-privilege approach before changing production.
4. Compare representative records privately, using the same date range, timezone and units on both installations. Include empty data, missing fields and multiple rows with the same sort value. Record each screen as verified, deferred, or blocked and identify the missing behavior.
5. Enable a create form only after testing actual constraints and permissions on disposable data, including a second user and a repeated submission. Avoid simultaneous writes from both installations during the switch. Inspect the destination before retrying a save with an uncertain result.
6. Switch the launcher or bookmark after deciding which gaps are acceptable. Retain the previous URL and version for rollback. Rolling back the UI does not undo writes already committed to the source database. Schedule any source-data migration as a separate, explicitly approved operation.
