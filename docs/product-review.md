# Atlas product review

## View design decisions

A configured view determines the fields and rows available to a block. The operator owns that definition in JSON. A person using Atlas should be able to explore the same records in different layouts without recreating filters, losing their place, or changing the underlying query.

| Reference | Observation | Atlas decision |
| --- | --- | --- |
| [Linear board layout](https://linear.app/docs/board-layout) | A list can switch to a board within the same view. | Keep layout alongside saved search, sort and column preferences. |
| [Airtable Kanban](https://support.airtable.com/articles/9686375912-getting-started-with-airtable-kanban-views) | A field determines the stacks and sort rules order their cards. | Group by one visible field. Preserve the existing sort inside each lane. Keep unassigned records visible. |
| [Notion galleries](https://www.notion.com/help/galleries) | Card previews and displayed properties can be chosen separately. | Let users pick a title and control properties with Columns. Do not load arbitrary external image URLs from private row values. |
| [Retool Table](https://docs.retool.com/classic-apps/reference/components/table) | Change sets may use primary keys or row indexes. | Require a complete identity and revision for mutations. Row indexes only describe display positions. |
| [Metabase dashboard interactivity](https://www.metabase.com/docs/latest/dashboards/interactive) | Chart selections can drive linked dashboard filters. | Make the filter target explicit, keep its source chart usable, and provide a visible reset. |
| [Supabase Data API access](https://supabase.com/docs/guides/api/securing-your-api) | Grants and row policies determine data access. | Keep the existing session and adapter path for every layout. An alternative representation never grants permission to write. |

## Findings and remaining checks

- The initial table workflow depended on opening a drawer for every change. Inline edits now keep context. The remaining risk is an edit that moves a record outside the original query during conflict recovery.
- Multiple layouts share the same client filtering boundary. The default scope covers one page. Wider searches stop at 5,000 rows. Counts and summaries must always describe their scope.
- The workspace can display sensitive projections. Private saved searches stay in memory. New persistent preferences must contain layout choices only. Test sign-out while a data operation is pending.
- Desktop reference captures cover Home and the eight example pages. Follow-up review should include both modules, loading and error states, tablet sizing, high contrast, keyboard focus and reduced motion.
