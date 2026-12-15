# Atlas personal workspace roadmap

Keep pages and sources in operator-owned JSON. The browser controls how someone explores and works with permitted data. No visual workspace editor is planned.

## Baseline and evidence

At 7f243d9 the Node build passed, 76 unit tests passed with one skip, and 36 Chromium tests passed. Captured nine desktop reference screenshots locally. TableBlock already computes sorted matches within a page or up to 5,000 loaded records. Use that same collection for exports, grouping and summaries so each operation agrees with the displayed scope.

## Delivered

- CSV download in Views with visible columns, scoped row count, partial-result notice and spreadsheet text escaping. Tested filtering through a Chromium download and serialization with unit fixtures.
- Nested AND and OR filters with single-condition saved-view compatibility. Verified phone and desktop reload, removal and CSV parity.
- Grouped record counts and numeric calculations in Columns. Verified mobile layout, scope, saved view, search and hiding a measure.
- Configurable detail sections, related view navigation and arrow-key paging. Finance and All tables demonstrate account links in both directions.
- Keyboard cell navigation and focus restoration after record inspection.
- Reused date and number formatters during search. In local headless Chromium, four queries on 5,000 synthetic transactions took 248–269 ms before and 42–49 ms after, measured from input through two animation frames. These are local observations. The large-view browser test checks matching counts and partial-result labels without a timing threshold.
- Inline editing by pencil and F2 with per-record revision checks, draft review and focus restoration. Tested a lost response after a committed update.
- Page-scoped multi-row selection, update and delete previews, sequential revision-checked writes and a per-record outcome report.
- CSV template, field mapping, typed preflight, mobile and desktop previews, sequential create and per-record outcomes.
- Board and gallery layouts with saved grouping, sort, title, drill-down and guarded text lane changes. Studio includes JSON defaults. [Product review and references](product-review.md)
- Calendar, timeline and count heatmap layouts with inclusive spans, workspace timezones, missing-date inspection and capped-scope disclosure. Studio Logs demonstrates date defaults.
- Pivot tables with sparse grouping, weighted totals, contributing-record inspection, saved choices and JSON defaults.
- KPI cards with daily sparklines, progress targets, keyboard inspection and source record navigation on Studio Finance.
- Signed area and bar charts, donut shares with bar fallback, scatter plots and category and point drill-down. Verified Studio Finance at 390, 820 and 1440 pixels.
- View-scoped dashboard filters and category cross-filtering. Tested shared reads, filtered downloads, 5,000-row partial scope and conflict recovery from the original server page.
- Markdown notes and rich-text activity feeds with original record inspection. Verified phone navigation and inert HTML and image markup.
- Commands, direct capture shortcuts, pinned and recent Home destinations, search handoff and a browser-specific start page.
- [Eight fictional workspaces](example-workspaces.md) with 482 synthetic records. Exercised every page, filtered dashboards, created a note and verified it in each activity feed.
- Capture drafts follow matching forms during a session. An uncertain create requires explicit review before resubmission.
- Completed the [screen review, architecture walkthrough and verification matrix](workspace-review.md). Fixed dated control names and resize targets, checked the release image and both Pages builds, and exercised owner isolation in disposable databases.

## Priorities for the next cycle

1. **Access and recovery.** Walk through capture, bulk previews, calendar inspection and conflict recovery with a screen reader on physical devices. Check focus and announcements after a record leaves a filtered view.
2. **Large changing views.** Measure boards and pivots at the current 5,000-row limit. Test concurrent inserts and deletes between offset requests before considering cursor pagination or server-side aggregates.
3. **Linked dashboards.** Investigate explicit keys for cross-view analysis. Require each view to enforce its own permissions, and show missing, duplicate and partial matches before combining totals.

Keep the [product decisions](product-review.md) current as evidence changes. Each milestone should include a reproducible test, rendered review where applicable and updated documentation.
