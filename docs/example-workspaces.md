# Eight fictional workspaces

Build once and run one profile at a time from the repository root.

```sh
npm ci
npm run build
ATLAS_CONFIG_DIR=examples/finance npm run start:demo
```

Open [Atlas on loopback](http://127.0.0.1:4173). To switch, stop that demo process and replace the last directory name in the command. Changes to records last until the process stops. The separate [Studio](recipes.md#try-the-studio-workspace) example shows multiple domains together.

| Directory | Workspace | Try this |
| --- | --- | --- |
| [finance](../examples/finance) | Household ledger | Select Materials, check net cash flow and inspect the freelance transactions. The balance split is a fixed account snapshot and stays independent of new transactions. |
| [fitness](../examples/fitness) | Trail journal | Filter to Quarry loop, inspect a point on the distance and duration plot, then review the calendar. |
| [projects](../examples/projects) | City design office | Filter by owner, move a task between board lanes and check planned hours in Workload review. |
| [crm](../examples/crm) | Client notebook | Explore proposals by stage, open a client from All tables and inspect related contact history. |
| [media](../examples/media) | The lending shelf | Browse the journal gallery, filter to audio and compare listening time by setting in Library and reflections. |
| [habits](../examples/habits) | Small routines | Select a day in the heatmap, inspect practice sessions and compare routines by time of day. |
| [operations](../examples/operations) | Release desk | Select Index worker, inspect build time and compare outcomes by service. No external CI connection is involved. |
| [knowledge](../examples/knowledge) | Fieldwork archive | Filter the board to Mapping, read connections in Research index and capture an observation. |

Each profile includes a dashboard, a review with a pivot and activity feed, two capture forms and three related tables. The examples contain **482 synthetic records**. The date anchor shifts the history relative to today in the workspace timezone. Date fields in a form are editable.

In All tables, open a record and follow a related view to see its matches. These examples join by an exact text label. Copy the spelling of the parent label when capturing a new record. The demo does not enforce foreign keys. Reference records are read-only. The two other tables allow creation, revision-checked updates and deletion. To change the configuration, edit the JSON in your own copy, run `npm run config:check -- examples/finance` with the appropriate directory, then restart your local process.

The profile relations are fictional. They are intended for demo mode. The disposable SQL fixture does not provision them.
