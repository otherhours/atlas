# The Atlas workspace

The workspace in `examples/workspace` puts eight configurable pages and two optional modules in one installation. It follows a fictional print studio through a week of work. Contacts, films, finances and measurements are invented.

## Try it locally

From the repository root with Node 24.15 or newer in the Node 24 line:

```sh
npm ci
npm run config:check -- examples/workspace
npm run build
ATLAS_CONFIG_DIR=examples/workspace ATLAS_DEMO_MODULES=1 npm run start:demo
```

Open [the local workspace](http://127.0.0.1:4173). A local demo process keeps edits in memory until it stops. Fixture dates advance relative to the workspace's local calendar day.

| Page | Try this |
| --- | --- |
| Weight | Add a measurement in kilograms. Compare the trend with the dated history. |
| Morning planning | See open work due today in New York, read the three latest decisions and save a morning note. The note also appears in Logs. |
| People | Create a contact and edit their discipline. If someone else edits the same record, review the current values before saving again. |
| Finance | Switch between account balances, transactions, signed spending totals by category, and upcoming renewals. All amounts are USD. |
| Data | Browse the complete task list. Compare it with the due-today view that also powers Morning planning. |
| Movies | Add a film, its watching status and a viewing note to the film list. |
| Logs | Record a studio decision, browse past events and review morning notes. |
| All tables | Choose one of the ten sources to inspect the fields that the operator configured for display. |
| Database Map | Inspect relation metadata and follow declared relationships. In this workspace, transactions and subscriptions refer to accounts. |
| CI/CD | Browse the configured projects' pipeline, job and deployment information. Demo records are synthetic. |

To change the workspace, copy its directory, edit the pages or source mappings, run `npm run config:check -- /path/to/your-copy`, and restart with `ATLAS_CONFIG_DIR` pointing to that copy. Display blocks can share a view across pages. For example, both Morning planning and Logs read the same saved notes. Removing a page from the configuration leaves the source records in place.

## Connect a disposable Supabase project

A real workspace uses the Supabase Data API with the authenticated operator's permissions. The install script creates ten new, prefixed relations in the `public` schema and grants column-level access to the configured operations. Applying it requires an administrator. Atlas never runs this script on startup.

1. In a fresh disposable Supabase project, create an email/password Auth user and note its UUID. Use an email-confirmed account that can sign in.
2. Open [disposable-schema.sql](../examples/workspace/disposable-schema.sql) in that project's SQL editor. Replace the single `REPLACE_WITH_DISPOSABLE_OWNER_UUID` placeholder with the Auth user's UUID. For fictional starter rows, also change `set_config('atlas.workspace_include_fixtures', 'false', true)` to `set_config('atlas.workspace_include_fixtures', 'true', true)`. The default creates empty tables.
3. Run the entire script once. One transaction creates the tables, grants and owner-scoped policies together. A collision with an existing relation stops the transaction. The write-enabled People table assigns and advances its version in PostgreSQL.
4. Create an untracked environment file outside the checkout containing the settings below. Use the project's public/publishable key. Supply the exact same Auth user UUID as in the SQL. Keep server credentials out of the example configuration and browser bundle.

```dotenv
ATLAS_MODE=supabase
ATLAS_CONFIG_DIR=/absolute/path/to/examples/workspace
ATLAS_OWNER_ID=REPLACE_WITH_DISPOSABLE_OWNER_UUID
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

5. Start the built server and sign in:

```sh
node --env-file=/absolute/path/to/atlas.env src/server/main.mjs
```

Verify a new note in both Morning planning and Logs, then restart Atlas and check that it is still there. To try optimistic concurrency, open a contact in two tabs, save in one, then try to save the older draft in the other. The second edit should require a refresh. Imported finance and work records are read-only in this configuration. Optional live integrations have their own operator settings. [Module setup](modules.md)

For a disposable database initialized with starter rows and a second Auth user, run [the role checks](../examples/workspace/check-access.sql) as administrator. The checks switch database roles, test access to all ten relations and exercise all five writable sources. They roll back their test rows. Verify real sign-in and the Atlas HTTP path separately when connecting a hosted installation.

## Export a table

Open **Views** and select **Export CSV**. Check the count first. The download includes the visible columns in table order and matching records in sort order. By default it covers the current page. For a wider export, change the scope under **Filter** first. A partial result includes only loaded matches.

The UTF-8 file uses source field names and raw values, so timestamps retain their offsets. Nulls and empty strings both export as empty cells. Atlas prefixes formula-like text with an apostrophe for spreadsheet use. Downloads remain on your device after sign-out.

## Combine filters

In **Filter**, add a condition for each comparison. Choose **All conditions** when every comparison must match, or **Any condition** when one is enough. **Add group** nests a separate choice inside the current one. For example, on the Data page, set Status to equal Open, then add a group where Task contains either “paper” or “cover”. Leave the outer choice on All and the inner choice on Any.

Groups can be three levels deep including the root. Blank inputs stay inactive. Choose **Is empty** to match a missing value. **Views** saves the conditions and scope together. Search further narrows the matching records.

## Calculate and group matching records

Under **Columns**, choose **Calculate** to count rows or find a numeric column’s sum, average, minimum or maximum. Choose **Group by** to break the result down by a visible field. For example, sum Amount (USD) by Category in Transactions. Groups appear in the order their first record appears. Search, filters and scope apply before calculation.

Count includes every matching row. Numeric operations skip missing values and show a dash when a group has no numeric values. Results use browser floating-point arithmetic and display up to 15 significant digits. Hiding a field used by the calculation clears it. Save a view to recall the calculation together with the filters.

## Arrange record details and follow links

On a table block, add optional `sections` to group selected fields in display order. Fields left out of the sections remain available under Other fields or Record identifiers. This changes presentation only. Restrict the view projection to control which fields reach the browser.

For example, the Transactions block in `examples/workspace/pages/finance.json` includes these properties.

```json
{
  "sections": [
    { "title": "Transaction", "fields": ["description", "amount_usd"] },
    { "title": "Posting details", "fields": ["posted_on", "category"] }
  ],
  "related": [
    { "title": "Account", "field": "account_id", "view": "accounts", "target": "id" }
  ]
}
```

Each link compares one local field with a field of the same type in another configured view. Both fields must be selected. A missing key hides the link. The example selects account IDs and foreign keys, so existing installations adopting it should check read grants for these columns.

Open **Uncoated sample sheets** in Transactions, choose **Show Account**, then **Print fund**. Use Left and Right to step through loaded matches. Escape returns to the transaction. Related drawers are read-only. To follow the relationship in reverse, open Accounts and choose **Show Transactions** on a record.

Atlas reads the target view on demand using the existing session and view limits. Each request returns up to 100 rows. The browser checks up to five batches per action and pauses sooner on a match. **Check more rows** continues the scan. Only the matching records appear in the drawer, but the browser receives the permitted projection for each scanned row. A link does not grant access or enforce row permissions.

## Navigate a table by keyboard

Tab to the table region and press an arrow key to enter the first cell. The arrow keys move between values on the displayed page. Home and End move to the first and last columns. Hold Control with Home or End to reach the first or last value on the page. Enter opens the current record. Escape closes details and returns to the cell. Press Escape again to focus the table region.

## Edit a cell

In a writable table such as People, hover over a value and select its pencil, or focus the cell and press F2. Touch screens show the pencils directly. Confirm the record name and column, change the value, and choose Save. Enter submits a single-line input. Escape cancels. Use the row’s Edit record action to change several fields together.

Atlas sends just the changed field with the original identity and revision. If another edit wins or the response is lost, **Refresh record** checks the original page before offering another save. Compare the current value with your draft. If the record moved out of the page, close the editor and locate it again. A lost response may mean the write already succeeded.

## Update or delete several records

Choose **Select rows** on a writable table. Check individual records or use **Select page** for all eligible rows on the displayed page. Even with the wider search scope, only selected records on the current page participate. Check the count after searching, sorting or changing pages.

Choose **Bulk actions**, pick a field and enter its new value, or choose **Delete records** if enabled. **Review changes** lists the frozen targets with their identifiers and, for updates, the current values. Confirm the action and record count to begin. Deletion cannot be undone.

Atlas sends one guarded request at a time. **Stop after current record** leaves the in-flight request running and skips the rest. The first conflict, failure or uncertain response also stops the operation. An update is unconfirmed if the returned record has a different identity, lacks a new revision or differs from the submitted changes. Earlier changes remain saved. Check the per-record results before choosing **Done** to reload the table. If a result is unconfirmed, look up the record before attempting another change.

## Import new records from CSV

Open **Views → Import CSV** on a table with create permission. Exit row selection first. **Download template** gives you the writable headers from that configured view. Use a UTF-8 comma-separated file with unique headers, up to 100 columns, 500 records and 2 MiB. Double quotes inside quoted fields must be doubled. Quoted fields can span lines.

Atlas matches exact field names. Map other headers or choose **Skip column**. Each field can be mapped once. Include writable identity fields. Dates use YYYY-MM-DD. Timestamps need a timezone offset or Z. Use decimal numbers without currency symbols or grouping separators and true or false for booleans. Empty text stays empty. Other mapped values must be present. The importer preserves literal text including any spreadsheet protection apostrophes in exported CSV.

**Preview import** checks all rows before enabling creation. Row numbers count the header as row 1 and a multiline record as one row. Atlas checks field types, request size and repeated complete identities in the file. Database constraints, defaults and access rules still apply at save time.

**Create** inserts new records only. Existing filters can hide them. The first failed or unconfirmed create stops the batch. **Stop after current record** waits for the active request. Earlier saves remain. Review results before closing. If the server returns different values, including changes made by a database trigger, Atlas reports an unconfirmed result. Check the database before retrying to avoid duplicates.

## Switch between table, board and gallery

Open **Views → Layout** to choose a board or gallery. Pick the card title and sort order. Use **Columns** to hide properties. Search, filters and saved views work across layouts. **Show table** returns to rows. Cards represent the displayed page, even when the search scope includes more loaded rows.

Board lanes group records by one visible property. Missing values appear in Unassigned. On a phone, swipe across the board to see other lanes. On a writable text field, drag a card to a named lane and review the proposed value before saving. The **Change** button works with a keyboard or touch and also lets you enter a new value. Read-only boards support inspection without changing records.

To set an initial layout, add a display property to a table block. Studio uses the following setting for Production work in All tables.

```json
"display": { "layout": "board", "lane": "stage", "cardTitle": "title" }
```

For a gallery, use `"display": { "layout": "gallery", "cardTitle": "film" }` as in Studio’s Movies page. Choose fields selected by the view. The optional title must differ from the lane. The browser remembers layout changes. Named views remain available when the operator changes the default layout or summary for the same view and selected fields. **Default view** restores the operator’s choice.

## Explore dates

For a table with a visible date or timestamp, choose **Views → Layout** and select Calendar, Timeline or Heatmap. Choose a start field and event title. If the table has another date field, choose it as the inclusive end. Missing ends mean a single day. Date-only values stay on their literal date. Timestamps use the workspace timezone.

- **Calendar** shows Monday-first weeks. Choose a day to see its records below. Use the arrow keys to move by one day or week. Select the day again or choose **Show month** to reset.
- **Timeline** shows a bar for each record, clipped to the displayed month. Open a record to see its full dates.
- **Heatmap** shades days by the number of matching records relative to the busiest day in that month. Each spanning record counts once on each occupied day.

Use the month arrows, **Today**, or the month heading to jump between months with starts and ends. **Missing or invalid dates** lists undated records and reversed ranges. Choose **Show table** for bulk actions.

By default these layouts use the current page. Choose **Filter → Scope → All rows** to include up to 5,000 loaded matches across pages. A partial label means the view contains more rows. The event list shows 50 at a time. Choosing a day narrows the event list only. Summaries and CSV exports still use the full search and filter scope.

Studio’s Logs page demonstrates JSON defaults. For a date range on a table with the corresponding selected fields, use the following display property.

```json
"display": {
  "layout": "timeline",
  "start": "starts_on",
  "end": "finishes_on",
  "cardTitle": "project"
}
```

## Pivot a summary

In Transactions, open **Columns**, choose **Sum** for **Amount (USD)**, group by Category and set **Pivot columns** to Posted on. Choose an underlined value to inspect the contributing records. Arrow keys in the inspector move through that intersection. Escape returns to the cell.

The pivot shows up to 12 row groups and eight column groups at a time. Totals cover all matching records in the selected scope, including groups on other pivot pages. Averages use individual numeric values. A dash means the intersection or numeric sample is empty. Save the view to recall the pivot.

An operator can set the initial summary on a table block with the following property. Omit `across` for a one-dimensional summary. Omit `measure` when using Count.

```json
"summary": {
  "calculation": "Sum",
  "measure": "amount_usd",
  "group": "category",
  "across": "posted_on"
}
```

## Metrics and progress

On the Studio Finance dashboard, **Inspect records** opens the values behind each card. Move across a sparkline or focus it and use Left and Right to read daily values. Days without observations have no point. Each card reads its configured view independently of table search and shows a partial result warning if the view exceeds the 5,000-record limit.

```json
{
  "id": "net",
  "type": "metric",
  "title": "Net activity",
  "view": "ledger",
  "calculation": "Sum",
  "measure": "amount_usd",
  "date": "posted_on",
  "unit": "USD",
  "target": 400
}
```

Use Count without a measure. Sum, Average, Minimum, Maximum and Latest require a selected numeric measure. Set a selected date or timestamp to add a daily sparkline. Latest requires this field and uses the last loaded record among ties for the latest time. Timestamps use the workspace timezone for day boundaries. Missing or invalid required values are excluded from both the total and trend. A positive target adds a progress bar with the actual percentage shown even outside the bar’s range.

## Dashboard charts

Studio Finance shows four JSON chart blocks. Each uses fields selected in the specified view. Add an optional unit for amount labels. Charts report partial data when more records exist beyond the loaded rows.

| Type | Fields | Interaction |
| --- | --- | --- |
| line or area | Date or timestamp x and numeric y | Switch between 30 days, 90 days and all loaded history. Arrow keys inspect each reading, including multiple records on the same day. Area fills to zero. |
| bar or breakdown | Text group and numeric value | Totals by category. With negative totals, bars extend left or right from a shared zero. Choose a category to inspect contributing records. |
| donut | Text group and numeric value | Percentages and amounts for up to six categories. Negative category totals, a zero or unrepresentable total, or additional categories switch the display to bars. |
| scatter | Numeric x and y | Select the nearest point or use arrow keys in view order. Home and End jump to the first and last record. Enter opens the selected record, including points hidden behind another point. |

```json
[
  { "id": "shares", "type": "donut", "title": "Funds by account", "view": "reserves", "group": "account", "value": "balance_usd", "unit": "USD" },
  { "id": "categories", "type": "bar", "title": "Net by category", "view": "ledger", "group": "category", "value": "amount_usd", "unit": "USD" },
  { "id": "activity", "type": "area", "title": "Transaction history", "view": "ledger", "x": "posted_on", "y": "amount_usd", "unit": "USD" },
  { "id": "estimates", "type": "scatter", "title": "Planned vs. actual", "view": "ledger", "x": "planned_usd", "y": "amount_usd", "unit": "USD" }
]
```

## Linked dashboard filters

Set a page’s layout to dashboard and add a top-level property like the one on Studio Finance.

```json
"dashboardFilter": { "view": "ledger", "category": "category", "date": "posted_on" }
```

Choose one view on that dashboard and at least one selected field. Category requires text. Date accepts dates or timestamps. The toolbar applies exact category matches and inclusive date boundaries in the workspace timezone. Blank dates remain included until you set a bound. On a matching bar or donut chart, the filter button beside a category selects it. Press again to clear it. The underlined label still opens its records.

All blocks using that view share one read of up to 5,000 records. Other views stay independent, including balances on Studio Finance. Linked tables always use all loaded rows and paginate locally. Table search and local conditions further narrow table calculations and CSV without changing other blocks. A partial notice means additional records exist outside the loaded scope. Filter selections clear on page navigation or reload and are omitted from saved views. Configured view rules and write permissions stay in effect.

## Notes and activity

Studio Logs pairs a static project brief with dated records. Add these objects to a page’s blocks array.

```json
[
  { "id": "brief", "type": "markdown", "title": "Winter print run", "text": "**Pocket edition**\n\n- Check proofs\n- Review [available funds](/pages/finance)" },
  { "id": "recent", "type": "activity", "title": "Studio activity", "view": "milestones", "date": "held_on", "headline": "event", "body": "outcome" }
]
```

Markdown text is part of the page manifest. Use it for instructions or context suitable for everyone who can access that manifest. Keep private content in authorized record views. A static note accepts up to 16,000 characters.

Activity requires a selected date or timestamp and a text headline. An optional text body renders rich text. The feed sorts the loaded records newest first, reports missing dates and incomplete results, and shows five more entries at a time. Select the headline to inspect the original record.

Both blocks support a Markdown subset with level 3–5 headings, paragraphs, flat bullet and numbered lists, quotes, bold, italics, inline code, HTTPS links and local links to /pages/slug. Raw HTML and images display as text. Nested formatting is unsupported. Long inline passages over 4,000 characters display as plain text.

## Commands and personal navigation

Choose **Commands** in the sidebar or press **Ctrl /** on Windows and Linux or **⌘ /** on Mac. Type part of a page, module, preference or form name. Move with Up and Down and press Enter to select. Escape closes the dialog. **Ctrl K** or **⌘ K** still opens the page finder.

- Choose a **New entry** command to open that configured capture form directly.
- **Search records** carries your words to the record search dialog. Submit there to begin reading the permitted views.
- **Pin page** adds the current destination to the sidebar. Pinned destinations and recent visits also appear first in Commands and on the generated Home dashboard.
- **Set … as start page** changes where the root URL and Atlas logo take you. **Restore default start page** returns to the workspace default. Direct links still open the specified page.
- Type **appearance** to switch themes. Pins, start page and appearance are saved in the browser. Recent destinations are held in memory until reload or sign-out. **Clear recent pages** removes the list immediately.

## Capture drafts and uncertain saves

Atlas keeps unsaved entry form values in memory during workspace navigation. Capture and a page with the same source and ordered fields share one draft and pending submission. Reloading the browser, leaving the app or signing out discards the draft. The sidebar, Commands and local page links in notes and activity keep drafts available as you navigate.

If the response is lost or the returned values differ from your submission, saving is disabled and the draft stays visible. Check the matching table or search the workspace. Choose **Already saved · clear draft** if the record exists. Otherwise choose **I checked · resume editing** to unlock the form. This does not send another request. Changes made by a database trigger or normalization can also cause a mismatch.
