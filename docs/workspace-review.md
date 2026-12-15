# Atlas workspace review

Atlas lets one person capture a record, inspect it in context and understand a trend without copying data into separate tools. Operators describe sources, permissions, pages and defaults in JSON. People can change how they explore a view without modifying that configuration.

Start with the [workspace guide](workspace.md), [Studio recipes](recipes.md) or [eight fictional workspaces](example-workspaces.md). The [product review](product-review.md) explains the design choices. The [roadmap](roadmap.md) tracks delivery and follow-up work.

## Screen review

The desktop pairs show the same sample workspace at 1,280 CSS pixels. The baseline is commit `7f243d9`. The current captures show choices a person can make after opening Atlas.

| Screen | Baseline | Current |
| --- | --- | --- |
| Home | [Original destinations](evidence/home-before.png) | [Finance pinned and People recently visited](evidence/home-after.png) |
| Data | [Work items in a table](evidence/work-before.png) | [Work items switched to a board](evidence/work-after.png) |

![Studio Finance with metrics and interactive charts](evidence/studio-finance.png)

On **Studio Finance**, select a category and inspect the contributing records. Clear the filter to restore the original cards. Review at 390, 820 and 1,440 pixels led to a shared zero for signed bars, round scatter points, clearer currency and average labels, and aligned tablet cards.

[Studio Logs in dark mode at 390 pixels](evidence/studio-logs-phone.png) shows how a dated activity feed fits a narrow screen. Open an entry to inspect its original record. Markdown supports a limited set of formatting. Raw HTML and image markup remain inert.

| Area | What to check |
| --- | --- |
| Home and navigation | Pin a destination, choose a start page and compare the command menu with record search. Recent visits reset with the session. |
| Morning planning and Logs | Start a note, navigate to the matching capture form and finish it. Check the feed before repeating a save if the receipt was lost. |
| Weight, People and Movies | Compare a trend with its rows, test keyboard editing and inspect card details. |
| Finance, Data and All tables | Follow a relation, compare a filtered total with a CSV download and switch layouts. Partial results retain a visible scope. |
| Database Map and CI/CD | Check module navigation, theme, controls and narrow-screen containment. The examples use synthetic data. |

## How data moves

1. **Configuration.** The server validates JSON in `src/server/config.mjs`. The manifest and navigation modules describe the available workspace. Node and the private Pages worker share the server-side view and API rules.
2. **Reads.** The API and query modules apply configured fields and predicates. In live mode the signed-in user's database policies also apply. The Node demo uses in-memory fixtures. The public Pages demo uses synthetic records with browser session storage.
3. **Analysis.** An explicit dashboard filter links blocks using the same configured view. `Workspace.jsx` shares the loaded rows. `DashboardFilter.jsx` applies categories and dates in the workspace time zone. Table-specific searches and filters further narrow that table's calculations and export. A shared read covers up to 5,000 records. Totals describe the loaded scope. Source positions survive filtering so conflict recovery can reopen the appropriate server page.
4. **Writes.** Identity and revision guard edits and deletes. Import and bulk actions preview the proposed work and submit individual requests in sequence. A batch can partly succeed. Inspect per-record outcomes before continuing. An uncertain response requires reconciliation and never triggers an automatic retry. CSV input is limited to 500 records, 100 columns and 2 MiB.
5. **Local state.** Browser preferences include appearance, pinned destinations, start page and layout. Private searches, view filters and capture drafts stay in memory. Forms with the same source and ordered field list share a draft. Reloading or signing out clears it.

## Verification on 14 December 2026

All walkthroughs used synthetic data. No production services were changed.

| Area | Evidence |
| --- | --- |
| Build | Clean install from the lockfile. Node, public Pages and live Pages builds passed. The private worker auth test passed in workerd. |
| Local suites | `npm test` passed 138 with one optional skip. `npm run test:dom` passed 20 and `npm run test:pages` passed 8. |
| Browser | `npm run test:browser` passed 106, including simulated private sign-in and configured pages for the standard workspace, Studio and eight profiles. |
| Profiles | Eight profiles cover 32 pages and 482 fictional records. Reviewed each Home at 390 pixels in WebKit and 820 and 1,440 pixels in Chromium. No page-level horizontal overflow appeared in these captures. |
| Accessibility | An initial axe scan flagged 149 nodes across two rules. Expanded resize targets and corrected accessible names on dated and count controls. The final axe-core 4.14 scan reported zero violations across 66 Chromium states using WCAG 2.0 and 2.1 A/AA and 2.2 AA tags. |
| Visual regression | The browser tests compare card geometry and pixels before filtering and after clearing at three widths. Other checks cover keyboard focus, reduced motion and forced colors. |
| Docker | The release image ran unprivileged with a read-only filesystem and networking disabled. The same image loaded alternate configurations and picked up a revised configuration on restart. |
| Data isolation | Disposable PostgreSQL and local Supabase tests covered role grants, row policies, revisions, owner and second-user access, TOTP, PostgREST projections and persistence across restart. The optional test requiring a separately configured Supabase project was skipped. |
| Review | Independent code review covered mutation guards, conflict recovery, shared reads and private session boundaries. A large-view search benchmark and its limitations are recorded in the roadmap. |

The automated accessibility results do not establish WCAG conformance. Physical-device and manual screen-reader checks remain open. Offset pagination can drift during concurrent changes. Linked filters currently cover one view, and related values need consistent keys. The local measurements do not predict hosted latency.
