# Variant pricing table

A configurable, local-first data table for product/variant pricing. It ships as a
React + TypeScript app: a demo dataset with grouped headers, pinned columns,
expandable product groups and rich pricing cells, plus a full import path that
turns CSV/Excel files into editable tables with their own layout, views and
edits.

Everything is stored in this browser: imported tables in IndexedDB, layout and
view state in `localStorage`. There is no server component and no account. A
server-backed identity and sync transport can be plugged in (`src/table/sync/`),
but none is configured: the app stays local-first and the change log says so.

## Stack and commands

React 19, TypeScript, Vite, TanStack Table v8, TanStack Virtual, Tailwind CSS 4.

```bash
npm install
npm run dev        # Vite dev server, http://localhost:5173
npm run typecheck  # tsc --noEmit
npm test           # Vitest unit suite (356 cases)
npm run test:e2e   # Playwright browser suite (34 cases, includes axe and visual checks)
npm run build      # typecheck + production build
```

`?rows=10000` on the URL replaces the demo data with a generated dataset of that
many rows for performance testing.

### Where the code lives

- `src/table/` — the reusable table. Pure logic sits in `core/` (selection and
  fill, adjustments, validation, integrity checks, revert plans) and
  `import/`; `state/` and `storage/` hold persisted layout, views, edits and the
  change log; `components/` holds the shell, dialogs and cell renderers/editors.
- `src/features/products/` — the demo's column dictionary and the page that
  wires it to the data; nothing product-specific lives in `src/table/`.
- `src/data/` — the demo dataset and the `?rows=` generator.
- `e2e/` — the Playwright smoke suite and its CSV fixtures.

### Tests

The unit suite (`src/**/*.test.ts`, Vitest + jsdom) covers column state, edit
history and its undo batches, the audit log and its archive, CSV and XLSX
parsing, refresh conflicts, adjustments, integrity checks, revert plans,
selection and fill maths, row insertion/templates/transfers, validation, the
protected/required rules, the persisted per-table undo stack, and the identity,
hash-chain and sync-outbox seams, and the row-source engine: 356 cases in 40
files.

The browser suite (`e2e/smoke.spec.ts`, `e2e/phone.spec.ts` and
`e2e/a11y.spec.ts` and `e2e/visual.spec.ts`, configured in
`playwright.config.ts`) drives Chromium through 34 tests: import, edit → undo, paste, the fill handle, refresh, the adjustments
bar, copy-out with a real `Ctrl+C` read back from the clipboard, a per-cell
refresh conflict review, protected/required fields, insert above plus a saved
template row, copying a row into another saved table, the command palette, the
phone card view and its action sheet. `@axe-core/playwright` checks the desktop
table, the command palette, the phone card view and the action sheet, and fails
on serious or critical WCAG A/AA violations. `e2e/visual.spec.ts` compares four
screenshots: the desktop grid, the filter bar, the phone card list and an open
phone sheet. Screenshot baselines depend on the OS fonts, so they are pinned to
this machine; regenerate them deliberately with
`npx playwright test e2e/visual.spec.ts --update-snapshots` instead of
comparing across machines. Every test gets a fresh browser
profile, so a run never touches this browser's saved tables or layouts, and the
suite starts its own dev server on port 4173. The first run needs
`npx playwright install chromium`.

`.github/workflows/ci.yml` runs on every push: install, typecheck, unit tests,
production build and the browser suite. The four screenshot comparisons are
skipped there, because their baselines are pinned to this machine's fonts; run
those locally.

### Performance measurement

Development builds expose `window.__tablePerf`, a React Profiler probe wrapped
around the table (`src/perf/tableProfiler.tsx`):

```js
__tablePerf.start();  // begin a measurement window
// scroll, edit, sort…
__tablePerf.stop();   // { mount, update: { count, median, p95, max, total } }
```

Profiler timings cover React's render and commit work, not browser layout or
paint, so they describe main-thread frame cost rather than compositor FPS.

Measured with it at `?rows=10000` (dev build, Chromium, 23 columns, 50 rows per
page):

| Interaction | Before | After |
| --- | --- | --- |
| Scroll update (commit median / p95) | 25.2 ms / 30.4 ms | 5.1 ms / 7.8 ms |
| Cell edit, largest commit | 122 ms | 22–27 ms |
| Mount, 10k rows | 205–248 ms | unchanged |

A scroll frame now re-renders only the virtual body, an edit no longer rebuilds
the row model while no sort/filter/search is live, and footer totals are computed
in one pass off the edit's critical commit. Mount is dominated by TanStack
building the full row model for client-side pagination, so it scales with the
dataset (≈67 ms at 206 variants); that is unchanged and would need non-client
pagination to move. Column virtualisation is deliberately absent — the demo shows
23 columns, below the ~40-column threshold where it pays for itself.

### Row-source query engine (item 28)

`window.__rowSourceBench` (development only) times one filtered, sorted page
through `src/table/core/rowSource.ts` — the contract a server-side row model
implements, so the grid can ask for a page instead of a model:

```js
__rowSourceBench.run(100000); // { generateMs, queryMs: { median, p95, max }, total, pageRows }
```

Measured on this machine (23 generated columns, search plus a range filter, two
sorts, 50 rows per page):

| Dataset | One page through the row source | Mount before | Mount after |
| --- | --- | --- | --- |
| 10k rows | 12.5 ms median / 23.6 ms p95 | 212.6 ms | **65.2 ms** |
| 50k rows | not measured | 1,089.3 ms | **131.5 ms** |
| 100k rows | 143 ms median / 161 ms p95 | not run | not run |

Both views now ask the row source for one page: TanStack receives that page
with `manualPagination` and the query's page count, so mount no longer grows
with the dataset. Grouping is part of the query too (`RowQuery.groupBy`): the
groups are bucketed from the rows the query kept, so the grouped view needs no
client-side row models and a filter or search means the same thing in either
view.

## Features

### Table and layout

- **Two-tier headers** — columns carry a header band (`group`); bands are derived
  from the visible columns, drawn sticky above the column labels, and a band of
  free columns can be collapsed to its first column and expanded again.
- **Pinned columns** — pin left or right; the pinned block stays put while the
  rest scrolls, with a shadow on the pinned edge. On phones only the selection
  and expand controls stay pinned.
- **Column chooser** — show/hide, reorder (drag handle or up/down buttons),
  pin/unpin, resize width numerically, alignment, decimal places, rename the
  label, change the data type, set a footer total and choose the filter kind.
  Group free columns into a new header band, mark a column as part of the phone
  card summary, and mark it **lock** (protected) or **req** (required).
- **Resize and auto-fit** — drag a header edge to resize, double-click it to fit
  the widest rendered content; one drag is one undo step.
- **Density and row height** — compact/comfortable presets plus a manual row
  height (drag the `Rows …px` control or use the arrow keys), persisted per table.
- **Group rows** — expand/collapse product groups individually, or all at once;
  group rows expose `aria-expanded` and their children render as normal rows.
  A view group line is a heading, not a row: it has no checkbox, and totals,
  export, print and adjustments count its rows once.
- **Pagination** — 25/50/100 rows per page with first/prev/next/last and a live
  row range; the page size is saved with the table's view, and filtering,
  sorting or searching returns to the first page. A group line takes a page slot
  but no row number, so the range and the total count data rows.
- **Virtual scrolling** — only the visible rows are mounted, and a scroll frame
  re-renders just the body, so large imports and the generated 10k-row dataset
  scroll smoothly.
- **Phones** — under 640 px the toolbar's action row becomes a bottom **Actions**
  sheet (grip, 44 px targets, internal scroll, safe-area padding, Escape or a
  backdrop tap to dismiss) instead of a horizontal scroller. Import, the export
  gate, Copy rows, the change log and the Columns panel present as sheets too,
  pagination controls grow to 44 px, `100dvh` keeps a sheet above the soft
  keyboard, and the table's scroller contains its own overscroll.
- **Phone cards** — below 480 px the grid becomes a card list using each column's
  card role, with the same selection, editing, formatting rules and grouped
  totals.
- **Footer totals** — sum/average/min/max/count per column, computed from the
  selection when there is one, otherwise from the filtered rows (a group line
  stands for its rows, so every row is counted once).

### Sorting, filtering, search and grouping

- Click a header to sort; Shift-click for multi-sort (up to three columns).
- Per-column filters by kind: text, numeric range or value list (with distinct
  values), opened from the header filter button.
- Active filter chips with individual removal and **Clear all**.
- Debounced **global search** across every visible column's current values, plus
  tags, style notes, size text and competitor ASINs; imported tables search all
  of their columns.
- **Group rows by** any visible value column, with group labels, per-group row
  counts and collapsible children. A group exists only while one of its rows
  matches the current search or filter, so the same query shows the same rows in
  both views. Grouping turns off automatically if its column is hidden, removed
  or restored hidden by a saved view, so group rows never appear without a
  label.
- Filtering and sorting reset pagination to the first page.

### Editing

- **Inline cell editing** for text, number, currency, percent and list columns;
  a dirty marker shows which cells differ from the imported source.
- **Validation** per data type: numeric editors reject non-numeric and
  out-of-range input; an invalid value keeps the cell in edit with a visible
  inline error instead of committing.
- **Protected columns** — mark a column `lock` in the Columns panel and it stays
  read-only until **Unlock columns** in the toolbar is pressed. The unlock lasts
  for the session (a reload or another table locks it again), it covers every
  write path (editor, Enter, paste, fill, fill down, bulk adjustments, update
  imports), and edits made while unlocked still land in the change log. The
  header shows a lock, and a blocked attempt says why instead of doing nothing.
- **Required fields** — a `req` column shows an asterisk in its header and on
  phone cards, and its editor refuses a blank commit with “This field is
  required”. Clearing an optional cell writes a blank rather than an empty
  string.
- **Commit and move** — `Tab` commits and opens the next editable cell to the
  right (read-only columns are skipped), `Enter` commits and moves down the same
  column, `Escape` discards the edit. Keystrokes inside an editor never move the
  grid cursor.
- **Keyboard grid** — `role="grid"` with arrow keys, Home/End, PageUp/PageDown,
  Enter to edit and Space to select. The active cell scrolls into view.
- **Range selection** — Shift+click, Shift+arrow (also Home/End/PageUp/PageDown)
  or drag across cells selects a rectangle from the anchor to the cursor; the
  block is tinted and the cursor keeps its outline. A plain click, arrow or
  Escape collapses it again.
- **Copy out** — Ctrl/Cmd+C (or the Edit/context menu's Copy) writes the range
  (or the single active cell) to the clipboard as TSV, so it pastes straight into
  Excel, Sheets or Numbers. It is answered on the grid's `copy` event, which is
  the one place browsers reliably grant clipboard writes, so a real key press
  works whether or not the async Clipboard API is available. Values are the raw
  stored numbers/text, not the formatted display.
- **Paste a block** with Ctrl/Cmd+V from the active cell; non-editable cells are
  skipped, the batch is one undo step.
- **Fill handle** — drag the small square at the active cell's bottom-right
  corner down or right to fill the neighbouring cells. A numeric series
  continues (1, 2 → 3, 4), everything else repeats the source cyclically, and a
  lone number is copied. The cells to be written preview while dragging and the
  whole fill is one undo step named “Fill down” / “Fill right”.
- **Fill down** with Ctrl/Cmd+D to copy the cell above into the active cell.
- **Global Adjustments** bar: one control per numeric column of the current
  schema — a percent change, an amount to add or subtract, or a value to set — so
  it works on any imported table, not only the demo's price columns. Values are
  staged until Apply and hit the selected rows (else all filtered rows); one undo
  step, the batch named in the change log, and a confirmation for very large
  batches.
- **Decision notes**: the change log takes a short note on a whole batch or on a single
  change (**Add note** / **Edit note**, 280 characters). The note is searched with the
  entries, exported as the CSV's `Note` column and carried in a JSON backup. Select one row
  and press **Note** to write a note about the row itself: the row shows a small badge with
  the text as its tooltip, and the phone card shows the note above its fields. A duplicated
  row keeps its note, a deleted row loses it (undo brings both back), and the note follows a
  duplicated or restored table. Notes sit beside the sealed history, so they never change
  the log's hash chain.
- **What if** previews those adjustments before they become a fact: the panel
  names the scenario (editable), shows per column how many cells and rows would
  change, today's total against the scenario's total with the delta and percent
  change, and the first rows with `Today → After → Δ`. Blank and text cells are
  counted as skipped. **Discard** writes nothing; **Apply** replays the same
  changes through one audit batch named “What if: …” and one undo step. Nothing
  from a preview can reach a cell, an export or a save. **Save scenario** stores
  the named targets with the table, and **Saved scenario…** in the bar reopens
  the preview; saving the same name updates that preset, and a preset drops
  columns the table no longer has.
- **Single undo/redo log** for cell edits, bulk applies, refresh resets, structural
  column changes and row add/duplicate/delete: `Ctrl+Z` / `Ctrl+Shift+Z`, with a
  toast naming the step. Drags coalesce into one entry. Each table keeps its
  newest 20 cell-edit and refresh-reset steps in this browser, so reopening it or
  reloading leaves them undoable; layout and row-structure steps are not replayed
  after a reload, and redo starts empty there.

### Rows

- Selection checkboxes with Shift range select, Ctrl/Cmd toggle, select-all for
  the visible page, and "select all N matching" for the filtered set.
- Selection survives filtering, and a selection bar shows the count with Adjust,
  Export selected, Duplicate, Delete and Clear actions.
- **Add row** appends a blank row and jumps to its page.
- **Insert above / below** — with rows selected, adds one blank row before the
  first selected row or after the last one, as one undoable step that selects the
  new rows and jumps to their page.
- **Row templates** — save one selected row's current values as a named template
  in the **Templates** menu, then insert it as a pre-filled row. The menu has a
  **This table / Shared** split: a table template stays local, and a shared
  template can be inserted in any table. Values are matched by column key. A
  shared template shows its matched and omitted column counts, and the preview
  names the omitted columns before it writes a row.
- **Command palette** — press `Ctrl/Cmd+K` to search every table action by name
  or keyword (add, import, export, density, undo and more), then press Enter to
  run it. This is the keyboard path for actions that have no shortcut.
- **Copy to table…** — send the selected rows to another saved table: only
  columns whose keys that table also has receive values, rows are appended with
  the target's own ids, and the status line reports how many columns matched.
- **Duplicate** copies each selected row (its current edited values included)
  directly beneath the original.
- **Delete** asks for confirmation in place (`Delete N rows?` / Cancel) and clears
  the selection afterwards.
- Row actions are available on saved imported tables (the built-in demo is
  read-only); each action is one undoable structural step and is persisted.

### Paste

- **Positional paste** writes a clipboard block into the grid from the active
  cell, one undoable batch, skipping non-editable cells.
- **Paste by header row.** A block whose first row names columns we know (an ERP
  export) is applied by header name, so reordered or partial exports land on
  the right columns; unmatched columns are reported. A plain block with no
  header is pasted by position as before.

### Change log

- **Every committed cell change is recorded** with when, who, the row, the
  column, the old and new values, and how it happened (cell edit, bulk adjust,
  paste, fill down, import, refresh, undo or redo). Bulk applies and imports
  keep their batch description, so a price move stays defensible after a
  refresh or a new session.
- **Change log** in the toolbar opens the table's history: filter by free text
  or source, see the newest changes first, export it as CSV, or clear it.
  Selecting one row adds **History** to the selection bar for that row's log.
- Edits that predate the log appear once as **Before tracking** entries, seeded
  from the committed edits on the first visit.
- **Provenance for files.** An import or refresh batch also records the file
  name, the file column matched against the table (and the table column it was
  matched to, or row ids), how many data rows the file had, how many rows changed
  or were added, and how many columns were added. The batch header in the log
  shows that line, the entries store it, and the exported CSV carries `File` and
  `Key` columns.
- **Baseline.** Set one in the change log and the panel above the list says what
  moved since then: how many cells, rows and columns, the changes per source, and
  the net effect per column. The net adds each change's own delta, so a cell
  edited and undone nets zero, and a percent column is not double-counted. Cells
  with text on one side are counted as “not summed” instead of being left out
  silently. Set the baseline again to start a new window, or clear it.
- The log is stored with the table, capped at the newest 1,000 changes, and is
  included in JSON backups and copied when a table is duplicated. A baseline is
  a mark in this browser, not part of a backup.
- **Nothing falls off silently.** Entries pushed out by the cap are parked in a
  separate archive (its own 1,000-entry limit) that survives reloads: the table
  says so in a status message, the dialog names how many were dropped, **Download
  dropped** saves them as their own CSV, and **Discard** clears them. Once the log
  is full the dialog also warns that the next change moves the oldest out.
- The **Your name** field in the log dialog sets the local label stamped on new
  changes; it is a display name in this browser, not an account.
- **Identity is a provider, not a text field.** Every entry records an identity id
  next to the display label. With nothing configured that is the local name above; a
  session can be plugged in with `configureIdentityProvider`
  (`src/table/sync/identity.ts`), after which the dialog shows
  “Signed in as … · verified” and stops offering the editable field. Session
  ids are stored verbatim, so an OIDC subject such as `google-oauth2|1029…`
  records as itself; edits that predate tracking are seeded as `Unknown`
  rather than attributed to whoever happens to be looking.
- **Append-only chain.** Each entry stores its position, the hash of the entry before
  it and its own SHA-256 (dependency-free, `src/table/state/auditHash.ts`); the log
  stores the chain's anchor and head beside the entries. The dialog reports
  “chain verified”, or names the first entry that no longer matches when a recorded
  value was edited, an entry removed or entries reordered in this browser. Entries
  pushed out by the 1,000-change cap leave a chain that still verifies, the CSV
  export carries `Who ID` and `Hash`, and a duplicated or restored table gets its
  own re-sealed chain.
- **Sync seam.** `src/table/sync/outbox.ts` defines a transport and a durable
  per-table queue: once `configureSyncTransport` is called, new entries are queued,
  a failed or partial push keeps what the server did not accept, and deleting a
  table clears its queue. With no transport (the default) nothing is queued and the
  dialog reads “local only — no server” instead of implying a sync that does not
  exist.
- **Revert history** once the undo stack is gone. Each recorded batch (bulk
  adjust, paste, fill-down, import, refresh) has **Revert batch**, and every row
  has **Revert** for that single change. Both restore the values recorded before
  the change and write the reversal as a new logged change (source `Revert`), so
  it is one Ctrl+Z step and the history shows who undid what. The confirmation
  states how many cells will move, how many were edited again since (those newer
  values are only overwritten after you confirm), and how many rows or columns no
  longer exist. A batch action is disabled while a search or source filter hides
  part of it.

### Views

- **Named views**: save the current sort, filters, search, density, row height,
  page size, grouping, selection and expanded state; apply or delete them later.
- The current view is persisted per table, and imported tables never inherit each
  other's search, sort or filter.
- **Reset** restores the default columns and view; the reset is one undo step that
  restores both what it changed (layout, filters, search, grouping, density,
  selection, page size).

### Import

- **CSV, TSV and Excel (.xlsx)** input, including multiple sheets, shared/rich
  strings and deflate-compressed workbooks.
- Header-row selector for files with title rows, sheet selector for workbooks.
  The dialog also guesses the header row among the first five rows, so a file
  whose first rows are titles or a stray data row maps itself; the selector
  still overrides the guess.
- **Header-row mapping.** When the file's header names match the table's columns
  (by normalised name), the mapping is pre-filled; the remembered mapping from
  the last import of the same table is preferred when the headers are identical.
  Unmatched columns are reported and skipped, not dropped silently.
- **Schema inference** per column: text, number, currency (symbol/thousands
  handling) and percent (stored numerically, averaged by default); numeric
  columns get right alignment, range filters and a total. Blank and repeated
  headers are made unique.
- **Tolerant number reads.** The parser takes `$1,234.00`, `(12.5)`,
  `1 234,56`, `1.234,56`, `12,5`, `1.234.567`, `12.5%`, a leading ISO code
  (`RWF 12`) and a trailing minus. A value it could only read with a tolerant
  pass is counted; the summary says how many and in which column. A unit suffix
  (`12 pcs`) or an ambiguous group (`1234,567`) is refused, not guessed.
- **Decimal style per column.** The import reads the values to decide whether
  the column uses dot or comma decimals. In a comma column a bare `1.234` is
  1234, and the summary says so. The preview marks each cell that needed the
  tolerant read in amber.
- Preview of the inferred columns and first rows before creating a table.
- **Data-quality report** (datatype mix, blank cells, non-numeric values, repeated
  keys, ambiguous keys) shown in the dialog and afterwards as a "data notes"
  badge in the toolbar.
- Three modes:
  - **New table** — build a raw table from the file.
  - **Update current rows** — match rows on a chosen key column and apply mapped
    cell changes as one undoable batch, reporting unmatched and skipped cells.
  - **Refresh saved table** — match on a key, update/add rows, optionally add new
    columns, and report updated/added/unchanged/missing counts. Cells the file
    changed that you had also edited are reviewed one by one: your value and the
    file's value sit side by side with a `Mine`/`File` choice per cell and one
    default for the rest, and only the cells you send to the file lose their
    edit (one undo step; the rest stay edited on top of the new source value).
    Repeated file keys and key values shared by several table rows are called
    out.

### Calculated columns and formatting

- **Calculated columns** with a dependency-free expression language: column
  references in square brackets (or keys), numbers, parentheses, `+ - * / %`,
  and `abs`, `round`, `ceil`, `floor`, `min`, `max`, `coalesce`. Number, currency
  or percent output, live syntax errors, and values that follow edits.
- **Highlight rules** per column: less/greater than (or equal), equals or contains,
  in red, amber or green; the rule count is badged on the toolbar button.
- **Money and locale**: currency cells are formatted through `Intl.NumberFormat` with
  the column's ISO currency code and the table's locale, so the default table shows
  `RF 1,234.50` rather than a dollar sign; the symbol, grouping and decimal separator
  follow both (`de-DE` and `EUR` give `€ 1.234,50`) and the same label reaches the
  footer, screen-reader announcements, copy as table, print and the Excel number format.
  The Columns panel sets the table's `currency` and `locale` and can override the
  currency per column; an entry that is not a three-letter code or a locale this
  browser supports is refused, so a value in the panel always has an effect.
  Data files still export bare numbers, so a CSV re-imports.

### Data checks

- **Cross-field checks** stored with each table: compare one column with another
  (`Price < Cost`), compare a column with a number (`Margin < 20`), or require a
  column to be unique (`SKU`). A check names the problem, so the rows where that
  comparison holds are the ones reported.
- **Errors and warnings**: errors pause a CSV export, warnings only report.
  Checks run on the current edited values and skip blank or non-numeric cells
  instead of inventing a verdict.
- **Checks** in the toolbar opens the rules and the rows they currently flag;
  flagged rows carry a red or amber edge marker in the grid and a `check` chip
  on phone cards.
- **Export gate**: while errors stand, the export downloads (CSV, Excel) and
  Export selected show what failed and how many rows, and the file downloads only
  after **Export anyway**.
- Checks live with the table's layout (so they undo and redo with it), are
  copied with a duplicated table, and travel in JSON backups.

### Export and saved tables

- **Export** menu: **CSV** of the visible columns (all filtered rows, or just the
  selection, with RFC 4180 escaping) and **Excel (.xlsx)** — a real workbook where
  numbers stay numbers, currency and percent carry number formats (a percent cell
  keeps the grid's percentage points with a literal `%`, so Excel shows `32.50%`,
  not `3250.00%`, and re-importing the file returns the same numbers), the header
  is bold and frozen, columns keep their widths and the range gets an autofilter.
- **Copy as table** puts the filtered view on the clipboard with its header row and
  the values as displayed (`RF 4.50`, `32.50%`): HTML for Word, Excel or Docs plus a
  tab-separated fallback.
- **Print** builds a static copy of the whole view on `beforeprint` under a print
  stylesheet — the grid body is virtualised, so printing its DOM would only ever
  show the rows currently on screen.
- CSV, Excel, **Copy as table**, **Print** and **Download HTML** all cover the same
  data rows as the footer: each row once, even when a product is expanded, and
  never a group line.
- **Download HTML** writes that table as one self-contained `.html` file: the
  stylesheet is inlined, and there are no scripts or network requests, so it opens
  on any machine without the app. The file says it is a read-only snapshot; it is
  a copy of the view at that moment, and later changes are not in it.
- **Saved tables** (IndexedDB): reopen, rename, duplicate, delete; each keeps its
  own rows, edits, layout, rules, data checks, calculated columns, views and
  change log.
  Deleting a table also clears its scoped layout, view, edit and change-log keys.
- **Backup / restore** a table as JSON (schema, rows, edits, layout, views and
  change log), restored as a new table with remapped row ids.
- The last opened table reopens automatically after a reload.

### Accessibility and robustness

- Grid roles, `aria-sort`, `aria-expanded`, `aria-selected`, `aria-activedescendant`,
  labelled controls and dialogs, live status messages and visible focus rings; the
  grid is also described by a short keyboard-help text for screen readers.
- **Spoken feedback** for actions that are otherwise silent: sorting (including
  multi-sort position and removal), column and row-height resizing (once per
  drag, and on every arrow-key step), cell commits with the row and new value,
  cancelled edits, and invalid input (announced assertively and linked to the
  editor with `aria-describedby`). Polite and assertive live regions are mounted
  with the table, so even a repeated message is spoken again.
- **Focus returns to the grid** when an editor closes in place (Escape), or when
  a commit asks to move to a cell that is not mounted, instead of dropping focus
  onto `<body>`; commit-and-move keeps focus in the next editor.
- **Error fallback** — an unexpected render error stops at an error boundary
  instead of a blank page: a short message, a **Reload the page** button and
  the technical details behind a disclosure. Saved tables stay in the browser.
- Versioned, validated `localStorage` payloads — malformed or older layouts and
  views fall back or migrate instead of breaking the page.
- Storage failures (private mode, quota) degrade to session-only behaviour with a
  visible note rather than a crash.

## Keyboard and mouse reference

| Action | How |
| --- | --- |
| Move the active cell | Arrow keys, Home/End, PageUp/PageDown |
| Select a cell range | Shift+click, Shift+arrow keys, or drag across cells |
| Copy a range | Ctrl/Cmd+C (TSV for Excel/Sheets) |
| Fill from the selection | Drag the square at the active cell's bottom-right corner down or right |
| Edit a cell | Double-click, Enter, or a typed value in the editor |
| Commit and move on | Tab (next editable column) / Enter (next row) in an editor |
| Cancel an edit | Escape in an editor (focus returns to that cell) |
| Select a row | Checkbox, Space, Shift-click for a range, Ctrl/Cmd-click to toggle |
| Sort | Click a header; Shift-click to add a sort |
| Filter | Filter button in the column header |
| Undo / redo | Ctrl/Cmd+Z / Ctrl/Cmd+Shift+Z |
| Find an action | Ctrl/Cmd+K, type, then Enter |
| Paste a block | Ctrl/Cmd+V at the active cell |
| Fill down | Ctrl/Cmd+D |
| Resize a column | Drag the header edge, or double-click to auto-fit |
| Reorder columns | Drag the header, or use the column chooser |
| Resize rows | Drag the `Rows …px` control, or focus it and use Up/Down |

## Known limitations

- Everything is browser-local: no server, accounts, sync or multi-user access is
  configured, identity is a local display name unless an identity provider is
  plugged in, and a different browser profile starts empty. JSON backup is the
  portable path.
- Rename and some table deletions use native `window.prompt` / `window.confirm`.
- CSV/Excel download and clipboard read/write need the browser's download and
  clipboard permission; blocked clipboard access shows a message instead. Range
  copy-out (Ctrl+C) takes raw values only, which is what pasting back into the grid
  expects; the **Copy as table** export is the path that adds headers and display
  formatting. Neither carries cell colours or conditional formatting.
- The .xlsx download is written without compression, so it is several times larger
  than a workbook Excel would save; it holds values, number formats, column widths
  and an autofilter, but no colours, merged cells or formulas.
- Printing prints the filtered view's visible columns as a static table: no page
  numbers and no repeating group rows.
- The HTML snapshot is a dead copy: no link back to the app, and the data sits
  inside the file. It follows print's plain table, so cell colours, conditional
  formatting, note badges and group headings are not in it.
- Range selection and the fill handle exist in the desktop grid, not the phone
  card view; ranges are page-local and do not survive a page, filter or sort
  change. A fill drag extends down or right only (no fill up/left), cannot write
  across rows of different grouping, and skips read-only cells silently.
- Row actions work only on imported saved tables; the demo dataset is read-only.
  Added row ids are appended (`<tableId>-rN`) and not renumbered after a delete.
- Insert above/below positions follow the table's stored row order, so a sorted
  or filtered view can show the new row somewhere other than where it was added.
  Row templates are local to this browser (shared ones too) and are not included
  in JSON backups, and rows copied into another table cannot be undone from the source —
  delete them in the target table instead.
- The baseline digest is a summary of the log, not a second history: a baseline
  older than the kept 1,000 changes undercounts, and the panel says so. Net
  effects are per column and in the column's own units; revert-to-baseline is not
  built yet. Opening a cell and pressing Enter without typing still writes a
  log entry (the digest ignores it, the log shows it).
- The undo stack keeps each table's newest 20 cell-edit and refresh-reset steps
  in this browser. Structural steps (column layout, row add/insert/duplicate/delete)
  are now stored too, so Ctrl+Z and Ctrl+Y survive a reload of the table; they
  are still not part of JSON backups, and older steps fall off under the byte
  budget. Pagination and selection are not replayed, only rows and column layout. The change log is durable: it holds the newest 1,000 changes per
  table (older ones move to a separate 1,000-entry archive that can be
  downloaded, not searched or reverted).
- The change log's hash chain is tamper-evident, not tamper-proof: it catches an
  edit, removal or reorder made in place in this browser, but anyone who rewrites
  the whole chain can produce a new one that verifies, and the head is not
  anchored outside the browser. Detecting that, storing the log for a team, and
  real multi-user conflict handling need the server half of item 27; the sync
  transport stays inert until one is configured. A verified identity exists only
  when a session provider is plugged in — otherwise “who” is the local label.
- File provenance is written on the batches that exist: an import batch and an
  overwrite refresh. A refresh that keeps your edits changes source values
  underneath without a logged cell batch, so it carries no provenance; key
  matching still uses one column at a time.
- Data checks compare numbers; text is covered only by the unique rule. Blank or
  non-numeric cells are skipped, a failing row cannot be waived individually, and
  only CSV export is gated — refreshing from a file is not.
- Reverting a batch restores the logged **cell values**; it does not undo row
  structure, so rows an import added stay and rows deleted since are skipped.
  “Before tracking” seed entries revert one cell at a time, and entries older
  than the 1,000-change cap cannot be reverted at all.
- Refresh matches on one key at a time. Conflicts between your edits and the
  file are reviewed per cell, but repeated file keys still resolve last-row-wins
  and rows are never merged across several keys.
- Protected columns are a session lock, not per-user permissions: anyone using
  this browser can unlock them, and a file refresh still replaces the source
  values underneath a protected column. Required fields are checked when a cell
  is edited, not on import or export.
- The ungrouped view is paged by the row source, but the grouped view still
  builds TanStack's whole model, so grouping a six-figure table brings the old
  mount cost back.
- Performance figures are from one machine and the development build; they
  describe React commit time, not paint.
- Verified in Chromium at 1440 × 900 and at iPhone 13 metrics (the Playwright
  `phone` project). The same phone spec also runs on WebKit — Safari's engine —
  with `PHONE_WEBKIT=1` after `npx playwright install webkit`, but there is no
  real iOS or Android device pass: the soft keyboard, rubber-band scrolling,
  home-indicator insets and browser chrome are untested, and that WebKit build
  has no `overscroll-behavior` support at all.

See `TEST_CASES.md` for the automated and browser test inventory, and `PLAN.md`
for the original product plan and architecture notes.
