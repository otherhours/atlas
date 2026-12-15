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

## Next milestones

1. Complete the screen and architecture audit against the product review.
2. Continue profiling large views as new interactions land.
3. Exercise the complete write workflows across disposable environments. Keep unknown outcomes explicit and never retry automatically.
4. Continue reviewing workspace search, quick capture and preferences across private session boundaries.
5. Verify visual consistency, light and dark themes, motion, keyboard, WCAG 2.2 AA, mobile and tablet behavior throughout. Review screenshots and retest corrections.
6. Verify Node, Docker, public and private Pages builds, permissions, recovery, integration and visual regressions. Update onboarding, architecture, before/after evidence, limitations and future priorities.

Each milestone needs implementation, automated coverage, rendered review where applicable, documentation and a local commit. Keep remote systems unchanged.
