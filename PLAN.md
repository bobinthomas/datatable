# Plan — Fully Configurable Data Table

Reference: product/variant pricing table (image in chat). Two-tier grouped headers, a bulk
"Global Adjustments" bar, expandable product-group rows with variant children, dense
multi-line cells (badges, deltas, competitor lists, inline edits).

---

## 1. What the reference actually requires

| Area | Requirement from the screenshot |
|---|---|
| Header | 2 sticky tiers: group bands (VARIANTS, SELLING PRICE (RW), COMPETITORS, VENDOR PRICING DETAILS, COST PRICE & BOX DETAILS, BATCH) + per-column label with ⓘ tooltip |
| Bulk bar | "GLOBAL ADJUSTMENTS" row: filter inputs + value inputs aligned over their columns, applied to all filtered rows |
| Rows | Parent group row (style + size + image + colour stack) and child variant rows; chevron expand/collapse; per-row checkbox |
| Cells | currency/percent/number formatting, 2–3 stacked lines in one cell, red/green deltas with arrows, strikethrough old price, "New" pill, chip list ("MULTIPLE VENDORS"), warning triangle + tooltip, "View breakup" link, truncation + ellipsis, right-aligned tabular numerics |
| Layout | sticky header, ~6 frozen columns, horizontal scroll, grouped row separators, compact density |
| Editing | inline numeric/currency/percent edits with validation |

## 2. Library decision

**Use TanStack Table v8 (MIT, headless) + TanStack Virtual.** Not AG Grid.

- AG Grid Community (MIT) includes sorting, filtering, editing, pinning, resizing,
  selection, CSV export, virtualisation — but **not** tree data, master/detail, row
  grouping, aggregation, column menu, context menu or set filter. Every one of those is
  Enterprise (≈$999/dev). This design needs hierarchy + column menus + set filters on day one.
- The dense custom cells (stacked lines, deltas, competitor sub-lists) are plain React in
  a headless table and fight the grid API in AG Grid.
- If an AG Grid Enterprise licence already exists, the config model below maps 1:1 to
  `colDef`/`columnDefs` — the decision is reversible and isolated in one module.

Supporting (small, all optional): Tailwind CSS for tokens/density, Zustand for table UI
state (needed for cell-level subscriptions), no UI component library.

Stack: React + TypeScript + Vite.

## 3. Data model

Two levels only in the reference (group → variant). Model it nested so `getSubRows` does
the work and deeper nesting stays possible later.

```ts
type CellWarning = { code: string; message: string };

type PriceCompetitor = {
  asin: string; pack: string; unit?: string;
  price: number; deltaPct?: number;
};

type ProductRow = {
  id: string;
  rowType: 'group' | 'variant';
  groupId?: string;            // variant → parent

  // variants group
  style: string; styleNote?: string;   // "Cotton blend" / "Heavy duty"
  sizeLabel: string; sizeDims?: string;
  colour?: { name: string; hex: string; extraCount?: number };
  imageUrl?: string; sku?: string; caseQty?: number;

  // selling price (RW)
  rwMultiple?: number; rwPrice?: number;
  rwLastPrice?: number; rwPrevSellingPrice?: number;

  // selling price (AVC)
  avcMultiple?: number; listingPrice?: number; marginPct?: number;
  avcAmzCost?: number;

  // competitors + vendors + cost
  competitors?: PriceCompetitor[];
  vendorName?: string; vendorNote?: string; vendorTotalCost?: number;
  purchaseCost?: number; moq?: number; isNewVendor?: boolean;
  boxCbm?: number; approvedProductCost?: number; batch?: number;

  tags?: string[];
  warnings?: CellWarning[];
  children?: ProductRow[];
};
```

Derived values (`totalCost`, `estimatedStagingPrice`, `marginPct`, box cost) are computed
selectors, never stored form inputs — one `computeRow()` used by cells, sorting and export
so the three can never disagree.

## 4. Column configuration (the "fully configurable" core)

One serialisable dictionary drives rendering, chooser, filters, export and persistence.
Because it is plain data, columns can later arrive from the backend without touching components.

```ts
type ColumnConfig = {
  id: string;
  group?: string;              // header band; bands auto-derive from this
  label: string;
  help?: string;               // ⓘ tooltip text
  dataType: 'text' | 'number' | 'currency' | 'percent' | 'enum' | 'custom';
  renderer?: string;           // key in the cell registry
  editor?: 'none' | 'number' | 'text' | 'select';
  format?: { currency?: string; decimals?: number; unit?: string; compact?: boolean };
  align?: 'left' | 'right' | 'center';
  width?: number; minWidth?: number; maxWidth?: number;
  pinned?: 'left' | 'right';
  hideable?: boolean; defaultVisible?: boolean;
  sortable?: boolean; filter?: 'text' | 'numberRange' | 'enum' | 'none';
  aggregate?: 'sum' | 'avg' | 'min' | 'max' | 'count' | 'range';
  validate?: (v: unknown, row: ProductRow) => string | null;
  export?: boolean;
};
```

Runtime **column state** (separate from config, this is what users change and we persist):

```ts
type ColumnState = {
  order: string[];
  visibility: Record<string, boolean>;
  sizing: Record<string, number>;
  pinning: { left: string[]; right: string[] };
  density: 'compact' | 'comfortable';
  version: number;             // for migration of stored state
};
```

Rules:
- Config is the default; state is the override. `resetLayout()` drops state only.
- Pinned columns must stay contiguous — pinning a column inserts at the band edge.
- Hidden columns keep sort/filter state so re-showing is lossless.
- Header bands are computed from surviving columns; empty bands are not rendered.
- Every column must exist in the config for a saved state to apply (stale ids ignored).

## 5. Component architecture

```
src/
  table/
    types.ts                  // ColumnConfig, ColumnState, TableRow, renderer contracts
    core/
      useDataTable.ts         // TanStack instance: models, state, handlers
      rowModel.ts             // flatten expanded rows, group summaries
      compute.ts              // derived cell values (margin, totals, staging price)
      format.ts               // currency/percent/number/compact formatters
      validate.ts             // per-datatype validators
      exportCsv.ts
    state/
      store.ts                // Zustand: columnState, expanded, selection, edits, filters
      persist.ts              // versioned localStorage adapter (later: server)
    components/
      DataTable.tsx           // shell: header bands, pinned regions, virtual body
      HeaderBand.tsx          // tier-1 group cells (sticky)
      HeaderCell.tsx          // label, help, resize handle, filter/sort menu
      ColumnChooser.tsx       // search, drag reorder, pin/unpin, show/hide, reset
      FilterBar.tsx           // per-column filters + global search + active chips
      BulkAdjustBar.tsx       // "Global Adjustments" row
      TableRow.tsx
      TableCell.tsx           // dispatches to renderer/editor by column
      SelectionBar.tsx        // "N selected" + bulk actions
      cells/                  // Text, Number, Currency, PercentDelta, Stacked,
                              // Sku, Thumb, Badge, ChipList, CompetitorList,
                              // Link, Warning, Custom
      editors/                // NumberEditor, TextEditor, SelectEditor
  features/products/
    ProductsTablePage.tsx     // toolbar + table + wiring to data source
    useProductData.ts
    columns.tsx               // the reference column dictionary
  data/mockProducts.ts
```

`Table` knows nothing about products. `columns.tsx` + `data` are the only product-specific files.

## 6. Feature specification

**Hierarchy**
- Chevron toggle per group row; `aria-expanded`; Enter/Space toggles.
- Expand all / collapse all in toolbar; expanded set persisted.
- Parent rows show summary (variant count, cost range, vendor count) computed from children.
- Optional group-row styling: tinted background, 1px separator above each group.

**Pinned / sticky**
- Left-pinned block: select, expand, style, size, thumb+SKU, colour. Right-pinned: none by default.
- Sticky header + sticky band row; `position: sticky` with explicit left offsets recomputed
  on resize/order change; shadow on the pinned edge once horizontally scrolled.

**Bulk adjustments**
- Inputs only apply on submit (Enter/blur), not per keystroke.
- Applies to all *filtered* rows, or selection if any rows are selected; the count is shown
  on the bar ("Apply to 128 rows").
- One undo entry per apply (whole batch), plus a confirm step when the batch exceeds N rows.
- Derived columns (margin, totals) recompute automatically and never appear as inputs.

**Editing**
- Double-click or Enter to edit; Escape cancels; Tab/Enter commits and moves.
- Number editor: numeric keyboard, min/max/step/decimals, rejects NaN and trailing junk.
- Invalid value → cell stays in edit, red ring, message in a tooltip/sub-row; other cells stay usable.
- Derived cells reject edits with a "computed" hint rather than silently ignoring.
- Dirty marker per cell, optimistic persist, per-row rollback on save failure.
- Undo/redo stack for edits and bulk applies (cap ~50).

**Sort / filter / search**
- Per-column filter by `filter` type; enum filters use value+count (set-filter feel).
- Filter chips bar with individual removal + clear all; count badge.
- Global quick search (debounced) across style/SKU/vendor/ASIN.
- Sorting: numeric-aware comparators, nulls last, stable, optional multi-sort via Shift-click.
- Filtering a parent keeps it visible when a child matches (children filtered, parent context kept).

**Selection**
- Tri-state header checkbox (page/filtered scope switch), Shift-click range, Ctrl/Cmd toggle.
- Selection survives filter changes; header shows "select all N matching" affordance.
- Footer bar: selected count, bulk actions, clear.

**Display**
- `compact` / `comfortable` density via CSS variables (row height, padding, font size).
- Tabular numerals, right-aligned numerics, currency symbol de-emphasised.
- Truncate long vendor names with tooltip on the truncated content only.
- Badges/deltas/chips from the cell registry, not ad-hoc JSX per column.
- Column resize with double-click auto-fit; min width per column.

**Export** — CSV of current visible columns × filtered rows, using the same formatters.
**Accessibility** — `role="grid"`, `aria-sort`, `aria-expanded`, `aria-selected`; full arrow /
Home / End / PageUp-Down navigation; visible focus ring on cells; header and band announced.

## 7. Performance

- Virtualise the flattened row model only (`getExpandedRowModel` output), overscan 8.
- Row components subscribe to their own data slice; a cell edit must not re-render the table.
  This is why Zustand (selectors) rather than one big `useState` in the page.
- Memoised cell components keyed by row id + column id; formatters created once per column.
- `key` = row id, never index; expanded state as a Set of ids.
- Numeric input updates write to a draft store and commit on blur/Enter.
- Budget: 10k variants, 60fps scroll, <16ms per cell commit. Measure with React Profiler and
  a generated 10k-row dataset; revisit column virtualisation only if >40 visible columns.

## 8. Persistence

- Now: `localStorage` per table id — `{ version, columnState, density, expanded?, sorts, filters }`.
  Versioned + guarded parse so a schema change resets layout instead of breaking the page.
- Later: `GET/PUT /api/tables/:id/layout` behind the same adapter interface; saved views
  (named layouts) become rows in that store. No component changes needed.

## 9. Phases and rough effort

| # | Deliverable | Est. |
|---|---|---|
| 0 | Scaffold (Vite + TS + Tailwind), mock product dataset, types | 0.5d |
| 1 | Table shell: config-driven columns, header bands, sticky header, row virtualisation | 2d |
| 2 | Hierarchy: expandable groups, parent summaries, pinned left block, density, styling to match reference | 2d |
| 3 | Column state: reorder/resize/hide/pin + ColumnChooser + persistence + reset | 1.5d |
| 4 | Sort, per-column filters, quick search, filter chips | 1.5d |
| 5 | Editing: editors, validation, derived cells, dirty/optimistic save, undo | 2d |
| 6 | Global Adjustments bar (bulk apply to filtered/selected, single undo) | 1d |
| 7 | Selection + bulk actions + CSV export | 1d |
| 8 | Keyboard/a11y pass + 10k-row performance pass | 1.5d |

≈ 13 dev-days. Phase 1–2 produces a demoable read-only table; 3–6 makes it configurable and editable.

## 10. Risks / decisions

- **Sticky pinned columns + CSS grid**: offsets must be derived from measured widths, not
  assumed; single source of truth for width (state), recomputed on resize.
- **Bulk bar alignment**: inputs sit in the same grid template as the body columns, so a
  width change moves both. Do not hand-place them.
- **Derived-value drift**: keep all maths in `compute.ts`; cells, sorting and export all call it.
- **Config vs state split**: any feature that mutates the config at runtime is a bug — config
  is defaults, state is the user's layout.
- **Undo scope** must be explicit (edits + bulk applies, not layout changes).

Open questions (non-blocking, defaults chosen):
1. Data source — mock now, REST adapter later (assumed).
2. Layout persistence — localStorage now, per-user server store later (assumed).
3. Nesting depth — 2 levels (group → variant) as in the reference; deeper left possible by config.

## 11. Follow-up roadmap (ranked by value)

1. **Edits as real data.** ✅ Done: accessors resolve committed overrides, the row model is
   rebuilt per edit revision (TanStack caches accessor values), global search reads edited
   fields, and a sticky aggregate footer (sum/avg/min/max/count per `ColumnConfig.aggregate`)
   follows the filtered rows. Parent low-margin/variant counts remain base-data counts because
   margin is read-only. Prerequisite for persistence.
2. **Session persistence + named saved views.** ✅ Done locally: committed overrides, view
   state v4 (sorts, filters, search, density, row height, expanded rows, selection, page size,
   group-by) and named views per table survive reloads; older payloads migrate forward and
   malformed ones fall back safely. Tables, layouts, calculations, rules and views are
   removable per table. Still open: a server-backed store with multi-user conflict handling.
   Undo history is not persisted.
3. **Audit trail for price changes.** ✅ Done: every committed cell change is written to a
   per-table log (who/when/row/column/old → new/source/batch) from the same edit chokepoint as
   the overrides, so cell edits, bulk adjusts, paste, fill-down, imports, refresh resets, undo
   and redo are all covered. The toolbar **Change log** filters by text and source, exports CSV,
   and a single selected row gets **History**; existing edits seed “Before tracking” entries on
   first visit.    The log is versioned in localStorage (newest 1,000 per table), copied with a
   duplicated table, carried in JSON backups (snapshot v2, v1 still restores), and cleared with
   the table. The “who” is a local display name until an identity provider supplies a verified
   one (#27).
4. **Spreadsheet-grade paste + CSV import.** ✅ Done: Ctrl/Cmd+V block paste from the active
   cell (TSV/CSV, one undo batch) and a CSV import dialog with header→column mapping, key-column
   row matching, preview and one undo batch.
5. **Aggregates and summary footer.** ✅ Done: sticky footer consumes `ColumnConfig.aggregate`,
   scoped to the current selection when rows are checked and to all filtered rows otherwise
   (`count` reflects the scope, label/`aria-label` name the scope). Group parent rows keep
   their own pre-aggregated fields.
6. **Finish the editing contract.** ✅ Done: invalid input keeps the editor open with a visible
   inline error (and `aria-invalid`), Tab commits and opens the next editable column, Enter
   commits and opens the row below, Escape reverts, editor keystrokes no longer move the grid
   cursor, and bulk applies over 50 rows still ask for confirmation.
7. **Performance budget.** 🟡 Measured with a dev-only React Profiler probe (`window.__tablePerf`)
   at `?rows=10000`: scroll commits fell from 25.2 ms median / 30.4 ms p95 to 5.1 / 7.8 ms by
   moving the virtualiser into `VirtualBody`, and a cell edit from a 122 ms commit to 22–27 ms by
   rebuilding accessors only while a sort/filter/search is live and deferring footer totals.
   Column virtualisation skipped (23 visible columns, under the ~40 threshold). Mount is
   unchanged at 205–248 ms for 10k rows versus ~67 ms for 206 variants: it is TanStack building
   the full row model for client-side pagination, so it needs non-client pagination to move.
8. **Screen-reader completeness.** 🟡 Announcements, focus restore and exposed structure are
   done: polite/assertive live regions mounted with the table announce sorting (direction,
   multi-sort position, removal), column and row-height resizing (once per drag, every key
   step), cell commits with row and value, cancelled edits, and validation errors (assertive,
   linked with `aria-describedby`); the grid carries keyboard-help text via `aria-describedby`;
   and focus returns to the grid at the edited cell when an editor closes in place or a move
   targets an unmounted cell. Verified through the accessibility tree and live-region text in
   Chromium. Still open: the NVDA/VoiceOver pass itself — no screen reader is available on this
   machine, so announcement timing and verbosity need a manual session.
9. **Direct manipulation for grouping and ordering.** ✅ Done: drag a free column header onto
   another band to regroup/reorder it, multi-select columns in the Columns panel and group them,
   collapse/expand a free band, drag-reorder rows in the Columns panel.
10. **Row lifecycle operations.** Add variant, duplicate row, delete, insert from template, with
    confirmation and undo.
11. **Automated tests.** 🟡 Vitest covers column state, edit history/batches, CSV, parsing,
    selection/fill maths, the integrity checks, refresh-conflict review, row
    insertion/templates/transfers, the protected/required rules and the persisted
    per-table undo stack, the identity/hash-chain/sync-outbox seams, and the row-source
    engine with its manual-pagination path (268 cases).
    The Playwright half is started: `e2e/smoke.spec.ts`
    runs twelve Chromium smoke tests (import, edit → undo, undo across a reload, paste,
    fill handle, refresh, adjustments, copy-out, per-cell refresh conflicts,
    protected/required, insert above + template row, cross-table row copy). Grid keyboard
    navigation, column resize, pagination and the phone card view are still unautomated.
12. **Export and sharing breadth.** ✅ Done: XLSX import, a full table JSON backup/restore
    (schema, rows, edits, layout, rules, calculated columns, views), and — with item 29 — XLSX
    export with number formatting, copy-view-as-table and a print stylesheet.
13. **Pagination (pages).** ✅ Done: page size (25/50/100), first/prev/next/last, page count and
    row range; filtered scope for export/bulk apply/select-all matching stays dataset-wide, not
    page-local.
14. **Mobile responsiveness.** 🟡 Started: search/header/pagination wrap instead of clipping,
    the action row becomes a single horizontal scroller under `sm`, the import dialog and
    column panel fit a 320 px viewport, and under 640 px only the select/expand controls stay
    pinned. Below 480 px rows render as labelled cards (primary fields via
    `ColumnConfig.mobilePrimary`, remaining fields behind a disclosure, tap-to-edit, selection
    and expansion), with pagination and a compact scrollable totals strip that follows the
    selection or filtered scope. Card controls (selection, expand, edit values, field
    disclosure) meet 44 px targets. Still open: a compact action sheet instead of a scrolling
    Done in item 30: the toolbar as a bottom action sheet, sheet-style dialogs, 44 px pagination
    targets and the viewport/overscroll CSS. Still open: the real iOS Safari / Android Chrome
    device pass.

15. **Schema editing, calculations, formatting and grouping.** ✅ Done: per-column schema
    editor (label, type, total, filter, phone-card role), calculated columns with a small
    arithmetic expression engine (`[Price] * Qty`, round/min/max/coalesce), conditional
    formatting rules saved per table, group-by with collapsible groups and leaf-only totals,
    and a data-quality report after import.
16. **Living tables.** ✅ Done: refresh an existing table from a newer CSV/XLSX with header
    mapping remembered, row matching by a key column, appended rows/columns, kept rows the
    file omits, and only the changed cells' overrides dropped. Duplicate/rename tables and a
    storage-usage line make local table management complete.

### Ranked follow-ups (re-ranked after item 3)

Ranked against the code as it stands now that the audit trail exists, not against the
original phase plan. Value means effect on the table's core job: defensible pricing
decisions on imported data. Where an item overlaps one numbered above or the closing
"Lower value / later" line, the rank here supersedes it. Items 17–29 are done except 27's server half; 30–32 are not started; 33–46 are done (in-grid
scenario columns are deliberately left out).

**Tier 1 — weakens or blocks the core job.**

17. **Fix and generalise the Global Adjustments bar.** ✅ Done: the bar is derived from
    `ColumnConfig` through `src/table/core/adjustment.ts` instead of hard-coded demo ids,
    so imported schemas behave like the demo. It shows one compact control per visible,
    editable number/currency/percent column — percent change, ± amount, or set — with
    per-column validation, staged values, one undo batch and the large-batch confirmation.
    Every cell goes through the same edit chokepoint, so the change log names the batch
    ("Global adjustment: Price -10%, Qty = 7") and undo/redo stay consistent.
18. **Revert an audit batch from the change log.** ✅ Done: the log is now a safety net,
    not just a record. `src/table/core/revert.ts` plans a reversal (current → recorded old
    value) and the dialog exposes **Revert batch** on every recorded batch plus **Revert** on
    every row, including after reloads when the undo stack is gone. The confirmation counts
    cells that will move, cells edited again since (newer values are overwritten only after
    the explicit confirm), cells already back, and rows/columns that vanished; a batch is
    not revertible while a filter hides part of it. The reversal is written through
    `recordBatchEdit` with source `revert`, so it is one undo step, appears in the log as
    “Revert: …” and is visible to the next reader. Still open: row-structure reversal
    (rows an import added are not removed), per-cell waivers for the 1,000-entry cap, and
    reverting a refresh's added columns.
19. **Range selection, copy-out and a fill handle.** ✅ Done: the grid now has a rectangular
    selection (Shift+click, Shift+arrow/Home/End/PageUp/PageDown, or drag) drawn from an
    anchor to the keyboard cursor, with the cursor keeping its outline. **Ctrl/Cmd+C**
    (answered on the grid's `copy` event, so a real key press and the menu's Copy both work)
    serialises the range (or the active cell) as TSV — tabs between cells, newlines between
    rows, quotes only when a value would break the grid — so it pastes into Excel, Sheets or
    Numbers; values are the raw stored ones, edits included, not the formatted display. A
    small **fill handle** on the active cell's bottom-right corner drags down or right, tints
    the cells it will write, and commits one undoable batch (`Fill down` / `Fill right`). The
    plan is pure (`src/table/core/selection.ts`): a numeric series continues its step
    (1, 2 → 3, 4, float drift trimmed), a lone number is copied, anything else repeats
    cyclically per column/row; read-only and group cells are skipped. Still open: no fill
    up/left, no Ctrl+D over a multi-row range, and ranges are page-local and desktop-only.
    Range copy-out omits headers and formatting on purpose (a grid paste wants raw cells);
    item 29's **Copy as table** is the view-level copy that carries both.
20. **Make the change log durable enough to be evidence.** ✅ Done: the cap no longer forgets
    quietly. Entries displaced by the 1,000-entry limit are parked in a separate, persisted
    archive (`AUDIT_OVERFLOW_CAP` 1,000) instead of being discarded; the log dialog names how
    many were dropped, offers **Download dropped** as its own CSV and **Discard**, and warns
    ahead of time once the limit is reached. When an eviction happens the table shows a status
    message pointing at the archive, so the reader learns it at the moment it matters. Imports
    and refreshes now record provenance on their batch — file name, the file column matched
    and the table column it was matched to, file row count, rows changed/added and new columns
    — shown under the batch header, stored with the entries, carried in backups and exported as
    `File` and `Key` columns in the log CSV. Still open: a refresh that keeps your edits writes
    no batch (only the overwrite policy does), the archive is capped too, and archived entries
    are not revertible.
21. **Cross-field integrity rules and a pre-export health gate.** ✅ Done: per-table
    checks (`src/table/core/integrity.ts`) compare two columns, compare a column with a
    number, or require a column to be unique. A check names the problem, so rows where
    the comparison holds are reported — the opposite of a per-cell validator. Severity is
    error or warning, evaluation uses the current edited values and skips blank or
    non-numeric cells, and results appear as a **Checks** panel, red/amber row-edge
    markers and a chip on phone cards. While errors stand, Export CSV / Export selected
    opens a summary and requires an explicit “Export anyway”; warnings never pause an
    export. Checks are stored in the column state (version 3), so they undo/redo with the
    layout, persist per table and travel in JSON backups. Still open: per-row waivers,
    text comparisons beyond uniqueness, and gating a file refresh as well as export.

**Tier 2 — reliability and workflow gaps.**

22. **Automated browser smoke tests (Playwright).** ✅ Done: `playwright.config.ts` and
    `e2e/smoke.spec.ts` run twelve Chromium tests through `npm run test:e2e` against a Vite dev
    server the suite starts on port 4173. Each test gets an empty browser profile, so
    IndexedDB tables and localStorage layouts never leak between tests. The cases are the
    paths where the bulk-adjust no-op got through the unit suite: import (5-row CSV fixture),
    edit → undo, paste from a real clipboard write, a real mouse drag of the fill handle
    (101, 202, 303, 404 → 505), refresh from a newer file, the adjustments bar (± 10 across
    five rows), copy-out with a real `Ctrl+C` read back from Chromium's clipboard, a
    per-cell conflict review in a refresh, protected/required fields (lock glyph,
    blocked edit, unlock, blank required commit), inserting a blank row above the
    selection plus a saved template row, copying a row into another saved table, and an
    edit that is undone after a page reload.
    Still open: grid keyboard navigation,
    column resize, pagination and the phone card view are not automated, and the suite runs
    Chromium only.
23. **Per-cell conflict review on refresh.** ✅ Done: a refresh no longer asks
    for one global keep/overwrite choice. Every changed source cell that also
    carries one of your edits is listed under its row with your value and the
    file's value, a `Mine` / `File` toggle per cell, and one default for the
    cells you leave unpicked; the summary counts both sides and the picks can be
    cleared. Only the cells sent to the file lose their override, as one logged
    `Refresh` batch that Ctrl+Z reverses; kept conflicts stay dirty on top of
    the new source value. The rules are pure
    (`src/table/import/refreshConflicts.ts`, 6 unit cases) and the dialog only
    renders them. Still open: conflicts are not grouped by column, and a refresh
    still resolves repeated file keys as last-row-wins rather than asking.
24. **Protected columns and required fields.** ✅ Done: any column can be marked
    **lock** (protected) or **req** (required) in the Columns panel; both flags
    are saved with the table's layout, undo with it and travel in JSON backups.
    A protected column is read-only until the toolbar's **Unlock columns** is
    pressed — a session unlock that a reload or a table switch drops — and every
    write path (editor, Enter, paste, fill handle, Ctrl+D, bulk adjustments and
    the update-import mapping) goes through `isColumnWritable`, so the lock
    cannot be bypassed by another route. Edits made while unlocked still pass
    through the audit chokepoint, the header shows a lock glyph, and a blocked
    attempt explains itself in the status line. Required columns show an
    asterisk in the header and on phone cards, and a blank commit keeps the
    editor open with “This field is required” for text and numeric cells alike
    (clearing an optional cell now writes a blank). Still open: the unlock is a
    local session state, not a per-user permission (that needs #27), a file
    refresh still replaces the source values underneath protected columns, and
    required fields are checked when edited rather than gated at export.
25. **Row insertion breadth.** ✅ Done: with rows selected, **Insert above** and
    **Insert below** add one blank row per selection before the first or after the
    last selected row, as one undoable structural step that jumps to the new rows'
    page. **Row templates** (`src/table/state/rowTemplates.ts`) save one selected
    row's current values under a name in the table's Templates menu and insert a
    pre-filled row from them; templates are stored per table, capped at 20 and
    matched to the current schema by column key. **Copy to table…** sends the
    selection to another saved table: `planRowTransfer` copies only the values
    whose keys that table has, appends rows with the target's own id prefix, and
    reports how many columns matched and how many were left out. The insert,
    template and duplicate/delete paths share the existing undo log; the
    cross-table copy writes straight to the target's stored rows, so it has no
    undo in the source table. Completes the rest of #10.
26. **Persist the undo stack per table.** ✅ Done: each table keeps its newest 20 undo steps
    (cell edits and refresh resets) in `variant-pricing-table.undo.v1:<tableId>`, validated on
    read and size-guarded, so a reload or a table switch no longer turns "one keystroke back"
    into retyping. `setAuditTableId` now swaps in the table's stored stack instead of clearing
    the one on screen, and clearing or deleting a table drops its stored copy. Not persisted:
    structural steps (column layout, row add/insert/duplicate/delete) undo through in-memory
    closures, and redo starts empty after a reload.

**Tier 3 — bigger bets and finishing work.**

27. **Server-backed identity, sync and an append-only audit log.** 🟡 Client half done, no
    server yet. The honest ceiling of the current design was that "who" is a free-text label
    any user can rewrite or clear, and that nothing detects a rewritten history. Both now have
    a seam and real local behaviour:
    - **Identity** (`src/table/sync/identity.ts`) is a provider, not a stored string. The local
      display name is one provider (existing names are adopted from the old key);
      `configureIdentityProvider` plugs in a session, whose id and label are stamped on entries
      as `actorId`/`actor` and shown read-only as “verified”. Provider ids are opaque, so an OIDC
      subject (`google-oauth2|…`) stays itself; a provider that throws or answers blank falls
      back to local rather than stamping anonymous entries. Seed entries for edits that predate
      tracking are attributed to `unknown`, never to the current user.
    - **Append-only log.** Each entry carries `seq`, `prevHash` and its own SHA-256 over a fixed
      field order (`src/table/state/auditHash.ts`, dependency-free so the log stays synchronous
      and works in jsdom). The payload stores the chain's anchor and head beside the entries;
      `verifyAuditChain` names the first entry that fails on order, link or contents, and a
      removed tail shows as a head mismatch. The dialog reports “chain verified” or what broke
      (`role="alert"`), the CSV export carries `Who ID` and `Hash`, cap evictions move the anchor
      so the surviving chain still verifies, and duplicated/restored tables are re-sealed.
    - **Sync** (`src/table/sync/outbox.ts`) is a transport interface plus a durable per-table
      queue: entries are queued only once `configureSyncTransport` is called, `flushSync` pushes
      them, accepted ids leave the queue, a failed or partial push keeps the rest with the last
      error, and deleting or clearing a table's log clears its queue. With no transport nothing
      is queued and the dialog says “local only — no server”.
    Still open (the server itself): HTTP endpoints and storage for the log, team membership and
    per-user permissions on top of the identity id (the rest of #24's session unlock), anchoring
    the head server-side so a fully recomputed local chain is caught, pulling another writer's
    changes, and conflict handling for concurrent edits (the open half of #2). The two calls a
    host app makes are `configureIdentityProvider` and `configureSyncTransport`; no network code
    is invented until there is a server to talk to.
28. **Non-client pagination / server-side row model.** ✅ Done for the ungrouped view; the
    grouped view stays on TanStack's models on purpose (below). Mount used to grow with the
    dataset because TanStack built the whole model client-side.
    - **Contract** (`src/table/core/rowSource.ts`): `RowSource.count()/page()` over a `RowQuery`
      (search, typed filters, sorts, page), the same shape a server route answers, with
      `createLocalRowSource` as the in-browser implementation. `toRowFilters`/`toRowSorts`
      translate the grid's TanStack state, so wiring it in is a call swap rather than a
      rewrite of the filter UI.
    - **Semantics are defined, not inherited**: case-insensitive text filters that skip blanks,
      inclusive number ranges that exclude blanks and text, enum filters comparing the cell's
      string form, natural text sorting ("Item 2" before "Item 10"), numeric sorting with
      blanks last in both directions, stable multi-sort, and page clamping with a guarded page
      size. Fourteen unit cases cover them.
    - **The switch**: the ungrouped view filters, sorts, expands and pages through the engine
      (`queryFlatRows`: one walk that selects, records depths and slices the page) and hands
      TanStack one page with `manualPagination` and the query's `pageCount`; the
      sorted/filtered/expanded/pagination row models are off in that mode. A parent is kept when a child matches and only matching
      children show, so filtering a hierarchy behaves as before. Aggregates, export,
      select-all, adjustments and the data checks read the query's own row list instead of
      `getPrePaginationRowModel()`; selection cleanup and selection-based aggregates resolve
      ids from the dataset, so a selection survives paging and filtering. Expansion is
      resolved from view state into one stable object per rendered row (`expansionById`),
      because a page row no longer carries subRows and a fresh object per render would repaint
      every memoised row on each scroll frame (this also drives `aria-level`).
    - **Grouped view stays on TanStack** deliberately: view-group rows are generated rows
      whose children drive the expanded model, so a page query would have to re-derive group
      membership per page, and grouping a six-figure table still pays the old mount cost.
    - **Measured**: mount 65.2 ms at 10k (was 212.6 ms) and 131.5 ms at 50k (was 1,089.3 ms),
      with the same row counts (2,432 and 12,129). Query engine alone, with a filter and two
      sorts: 12.5 ms median at 10k, 143 ms at 100k.
    **Reviewed after the switch**: one engine call owns select/expand/page (paging and its
    clamping exist once, in `paginate`); the child-aware matcher is built once per query
    rather than once per row; depth comes from the expansion walk, so a third level is no
    longer flattened at depth 0; `Expand all`/`Collapse all` write view state directly
    instead of branching on the row model.
    What a real server still needs: the grid's `queryFlatRows` step becomes `RowSource.page()`
    plus a loading state. The three deliberate semantic differences from TanStack (blank cells
    in a range filter, stringified enum matching, blank placement in sorts) are now the
    behaviour, not pending work. Relates to the mount figure in #7.
29. **Export breadth.** ✅ Done, and with it the open half of #12. The toolbar's single
    **Export CSV** button became an **Export** menu: CSV, Excel (.xlsx), Copy as table, Print.
    - **Formatting lives in one place** (`src/table/export/cells.ts`): `cellText` keeps numbers
      bare so a CSV re-imports as numbers, `cellDisplay` is what the screen shows
      (`$ 4.50`, `32.50%`), and `exportCell` carries text, the raw number and its number format.
      CSV, XLSX, clipboard and print all read cells through these, so they cannot drift apart.
    - **XLSX** (`src/table/export/xlsx.ts`) is a dependency-free writer: a ZIP of stored
      (uncompressed) entries around the workbook parts, numbers written as numbers with a number
      format per column type (`"$"#,##0.00`, `0.00%`, `#,##0.0`), a bold frozen header, column
      widths from the layout and an autofilter over the used range. Stored entries make the file
      larger than Excel's own but cost no library, no WASM download and no async stream. The
      workbook round-trips through our own importer (TC-XLSX-01) and expands cleanly with an OS
      ZIP reader.
    - **Copy as table** (`src/table/export/copyTable.ts`) writes the filtered view with its header
      row and displayed values, as `text/html` for Word/Excel/Docs plus a tab-separated
      `text/plain` fallback; blocked clipboard access is reported instead of failing silently.
    - **Print**: the app chrome is hidden and a static table is built on `beforeprint`, so the menu
      item, Ctrl+P and the browser's own Print all print the whole filtered view instead of the
      handful of rows the virtualiser has mounted. `src/index.css` owns the page margins, the
      repeating header and the row-break rules.
    - Scope stays the filtered view's leaves with the visible, exportable columns — the same target
      as CSV — and the data-check gate covers the two downloads.
30. **Phone action sheet, sheet-style dialogs and an iOS Safari pass.** 🟡 Done to the limit of this
    machine: the sheet work is complete and verified, the device pass is not possible here.
    - **Toolbar sheet** (`DataTable.tsx`): under 640 px the action row is no longer a horizontal
      scroller. One **Actions** button opens those same controls as a bottom sheet — fixed to the
      bottom, `max-h-[80dvh]`, scrollable, `overscroll-contain`, safe-area padding, grip, a 44 px
      close button, Escape and a backdrop tap — laid out in a 2-column grid with ≥44 px targets.
      Above `sm` nothing changed: the sheet wrapper is `display: contents`, so the desktop row is
      the same element tree and the same layout. It is a disclosure panel rather than a modal, so
      there is no focus trap; the close button takes focus when it opens.
    - **Sheet dialogs**: Import, the export gate, Copy rows and the change log are bottom sheets
      below `sm` (bottom-anchored, rounded top, safe-area padding, grip) and the same centred
      panels above it; the Columns panel becomes a bottom sheet over the table instead of a
      right-hand drawer. Presentation only — no dialog logic moved, and each keeps its own Escape
      handling and labels.
    - **Touch and viewport**: pagination buttons and the rows-per-page select are 44 px under `sm`,
      `#root` uses `100dvh` so the soft keyboard cannot push a sheet or editor off-screen, and
      `html`/`body` plus `.dt-scroll` contain their own overscroll.
    - **Verified**: a Playwright `phone` project (iPhone 13 metrics, Chromium engine) checks sheet
      geometry, the 44 px controls, the sheet import dialog, the card list, pagination height and
      the overscroll value (TC-PHONE-01/02). The same spec runs on WebKit — Safari's engine — with
      `PHONE_WEBKIT=1 npx playwright test --project=phone-webkit`; both cases pass there, except
      that this WebKit build reports no `overscroll-behavior` support, so that assertion is
      annotated rather than asserted.
    - Still open: a real iOS Safari / Android Chrome pass. Soft keyboard, rubber-band scrolling,
      home-indicator insets, browser chrome and real gestures need hardware the project does not
      have; the WebKit run is the closest available substitute.
31. **Error boundary plus crash recovery.** A render error currently takes the page; edits are
    persisted per commit but there is no "table recovered" path. Small, and it turns a support
    ticket into a reload.
32. **NVDA/VoiceOver manual pass.** Still blocked by hardware, not by code; the last piece of
    #8.

### Follow-ups added after the phone pass

A review of the code as it stands after #30, not of the original phase plan. Ranked by effect
on the table's core job — defensible pricing decisions on imported data. None are started.
Four recommendations from the same review (#27's server half, #30's real-device pass, #31 and
#32) already have their own entries above and are not duplicated here.

33. **The XLSX percent column is 100× too large.** ✅ Done: a percent cell carried Excel's
    scaling `0.00%` format on the stored number, so `32.5` displayed as 3250.00%. The format is
    now `0.00"%"` — a literal suffix — so the cell keeps the percentage points the grid and CSV
    already store and Excel shows `32.50%`; currency was never affected because its format only
    prefixes a symbol. The literal format was chosen over writing an Excel fraction
    (`numeric / 100`) because `parseNumeric` stores `"32.5%"` as 32.5 and `readWorkbook` is
    style-blind, so a fraction would make our own re-import 100× small. The cost is that Excel
    reads the cell as the plain number 32.5, not 0.325, which only matters to a formula that
    multiplies a percent by a price. Covered by TC-XLSX-07 (the cell holds `32.5`, no scaling
    `%` format) plus the round-trip case, which still reads back `32.5`.
34. **What-if scenarios with an impact preview.** ✅ Done: the bar's **What if** button
    previews the staged values, and a scenario can be saved by name and loaded again.
    - `src/table/core/scenario.ts` is pure and shares `computeAdjustedValue` with the apply
      path, so the preview and the batch it becomes cannot disagree. It keeps only cells that
      actually move, counts blank/text cells as skipped, and rounds each cell, total, average
      and delta to the column's own precision (summing rounded cells drifts in binary floats).
    - The preview panel (`ScenarioPreview`) names the scenario (editable, default
      “What if: Price -8%”), states that nothing is written yet, and shows per column: cells and
      rows touched, today's total, the scenario's total, the delta and the percent change; then
      the first 12 cells as `Today → After → Δ` (with “and N more”).
    - **Apply** replays the same changes through `writeAdjustments` → `recordBatchEdit` as one
      audit batch and one undo step, named from the scenario; **Discard** (or Escape, or ×)
      leaves no trace. Scope follows the bar (selection, else filtered rows) and the 50-row
      confirmation still runs. Discarding keeps the bar's staged values, so a scenario can be
      adjusted and previewed again.
    - **Saved scenarios:** `state/scenarioPresets.ts` stores named target sets per table
      (versioned, validated on read, cap 20, like row templates). **Save scenario** in the
      preview prompts for a name; saving the same name replaces that preset and keeps its id.
      The bar lists saved scenarios, and choosing one opens the same preview directly. Targets
      whose column this table no longer has are dropped with a status note, so a preset cannot
      write to a missing key.
    - The preview panel is already a bottom sheet on a phone, so a scenario opened there covers
      the card list; there are no per-card preview values.
    - Trade-off: the preview lives in the panel, not in extra grid columns, so a preview value
      cannot reach a cell, an export or a save. In-grid scenario columns were deliberately not
      built: a real column would flow into copy, export, print and refresh, which breaks that
      guarantee. `Margin (scenario)` columns are therefore out of scope, not pending. Still
      open: scenario rows in the audit log (a scenario exists only as the batch it becomes).
    - Found and fixed on the way: the bar's first typed value used to switch a currency column
      from `%` to `=`, so `-8` became an invalid negative set; a draft now starts from
      `defaultOpFor(dataType)`.
    Covered by TC-SCN-01…07, TC-SCP-01…06 and TC-SMOKE-11/22.
35. **Decision notes per row and per batch.** ✅ Done: a reason can now sit beside the record of
    what changed.
    - `src/table/state/notes.ts` keeps three kinds per table in one versioned record: `batch`
      (keyed by the recorded batch), `entry` (one single change) and `row`. Notes are plain text,
      collapsed to one line, capped at 280 characters, and validated on read (a malformed note is
      dropped, never repaired).
    - Notes live **outside** the sealed audit entries on purpose. An entry is hashed into the
      chain when the change happens and a reason is usually typed afterwards, so folding the note
      into the entry would either break the chain or force the reason before the change. Notes
      are commentary, and the chain still covers only the values.
    - **Change log**: a note line under the batch header, **Add note** / **Edit note** on the
      header and on every single change, and one inline editor for both (Save, Remove, Cancel,
      Enter saves, Escape cancels). The search matches note text, and the CSV gained a `Note`
      column that falls back from a change's own note to its batch's.
    - **Row notes**: a note follows its row — duplicating a row copies the note, deleting the
      row and its note together (undo restores both, redo removes them again), and a copied
      table remaps the ids. With exactly one row selected, **Note** in the selection bar opens the dialog
      (`RowNoteDialog`); the row carries a small note badge whose tooltip is the text, and the
      phone card shows the note above its fields. Row notes are stored with the table, remapped
      when it is duplicated or restored, and dropped when the table is deleted. Clearing the log
      drops the batch and single-change notes and keeps the row notes, because those belong to
      rows, not to history.
    - **Backups**: snapshot version 3 carries the notes; version 1 and 2 files restore with none
      rather than failing.
    - Trade-off: free text grows the audit and backup payload, hence the 280-character cap and the
      one-line rule; and because notes are not hashed, a note       is a comment, not evidence — the
      chain does not notice a rewritten note. Still open: a row copied into another table leaves
      its note behind (only a duplicate in the same table keeps it), row notes in CSV/XLSX export, the note
      as its own change-log column (it is a line under the batch today), and history for a note
      (editing one overwrites the text and keeps only the last author and time).
    Covered by TC-NOTE-01…06, TC-SNAP-07 and TC-SMOKE-12.
36. **Money and locale correctness.** ✅ Done: `src/table/format.ts` is now a small formatter
    factory over `Intl.NumberFormat`. `moneyText` resolves a currency's short symbol for the
    locale (`RF`, `$`, `€`) and formats the number with the locale's grouping and the column's
    own decimals, so the grid, the aggregate footer, screen-reader announcements, copy as table,
    print and the XLSX number format all say the same thing — a workbook now carries
    `"RF"#,##0.00` instead of a hardcoded `"$"`. The code comes from
    `ColumnConfig.format.currency` (finally read), a per-column `cur` field in the Columns panel
    overrides it, and the table's `currency`/`locale` defaults (new in the same panel) are
    stamped onto every currency column by `applyColumnState`, so every renderer and export
    formats from the config alone. Defaults are `RWF`/`en-US` — the app's own pricing currency,
    so nothing is labelled in dollars by accident; stored codes and locales are validated and
    fall back rather than break rendering. Data files are untouched: `cellText`, CSV and the
    stored values keep bare numbers, and only display text gained the label. Paste got one
    necessary widening: it strips letters and currency symbols as well as `$`, so
    “RF 1,234.50” pastes as 1,234.5. Trade-off: the display changed everywhere and the older
    tests asserted `$ 4.50` (now `RF 4.50`); a comma-decimal locale is display-only, because
    paste still reads a comma as a thousands separator (“€ 12,00” → 1200) — tolerant
    comma-decimal parsing stays with #42. Checked in the browser afterwards, which turned up
    two more gaps: a well-formed but unsupported locale (`zz-ZZ`) was accepted and then
    silently followed the browser's own locale, so locale checks now use
    `Intl.NumberFormat.supportedLocalesOf` in both the panel and stored state; and the demo
    label “Price $” still named a dollar while every value read `RF`, so it is now “Price”.
37. **One query semantic for the grouped and flat views.** ✅ Done: both views now run the
    same query, and TanStack receives one page with no client-side models at all.
    - `RowQuery` gained `groupBy`, and `queryFlatRows` builds the view groups inside its own
      walk: a group is bucketed from the rows *this query* kept, so a search or filter keeps
      the group its row belongs to and drops the rest, and a page query can regenerate its
      own groups. The group-by UI is unchanged.
    - `FlatPage.groups` carries the group rows to the grid, so "Expand all" and expansion
      still read view state; group rows are expanded by id like data rows.
    - The grouped view's semantics are now the engine's, which is the point: a number range
      no longer matches a blank (TanStack coerced `null` to `0`), an enum filter compares the
      cell's string form so a numeric column can use it, blanks sort last in both directions,
      and text sorts naturally ("Item 2" before "Item 10").
    - Group order is first-seen; a sort on the group column orders the groups, and every sort
      orders the rows inside them.
    - **One definition of "rows"**: `scopeRows` drops the group lines and counts a child once,
      so aggregate totals, export, select-all, adjustments, the row count and the header's
      select-all checkbox all mean data rows. This fixed two old bugs in the grouped view: the
      header checkbox labelled group lines as rows, and an adjustment with no selection aimed
      at group rows, which have no editable values.
    - The other surfaces were checked in the browser and three more bugs fixed. Export, copy and
      print still expanded a product row into its children after `scopeRows` had already kept
      those children, so an expanded view exported the same variant twice and dropped the
      product's own values (demo: 50 rows for 33). `exportTarget` now exports `scopeRows` as it
      is. A group line still drew a selection checkbox, and selecting one produced a phantom
      selection ("1 selected", totals for 0 rows), so group lines have no checkbox in the grid
      or on the phone card and a selection ignores any id the dataset does not know. The pager
      counted visible lines ("Rows 1–35 of 35" for 33 rows), so it now takes a `firstRow` and
      counts data rows only, group lines taking page slots but no row numbers.
    - `derive.groupRows` was deleted — one grouping implementation, in the engine, with the
      query's own value resolver, so grouping follows an edit.
    - Golden tests first: TC-RS-16 runs nine queries (search, range, enum, single and mixed
      sorts) through both views and asserts the same rows, the same group membership and the
      same price sum, with TC-RS-15 pinning labels, order, ids, counts and depths. TC-SMOKE-13
      checks the grouped view in the browser.
    - Open: a server source answers `groupBy` by returning rows, not pre-built groups; and
      per-group subtotals (a group's own sum line) are still not shown. Collapsing a group also
      narrows the totals' scope to the rows it still shows, as in the flat view.
38. **A self-contained HTML snapshot.** ✅ Done: **Download HTML** in the Export menu writes
    the current filtered view as one `.html` file.
    - `src/table/export/htmlSnapshot.ts` wraps `buildPrintDocument` — the same table as print,
      with the same visible columns, displayed values and numeric alignment — in a document
      with a `<style>` block covering the print rules, the title, the "N rows · filtered view"
      line and a fixed note that the file is a read-only copy. No script, no `<link>`, no
      font fetch, so it opens offline and on a machine without the app.
    - The export menu item sits beside CSV and Excel and shares their disabled state on an
      empty view. Like print and copy, it is not paused by the data-check gate: it writes
      values, never a data file for re-import. Filename: `variant-pricing.html`.
    - The rows are the same `scopeRows` the footer counts, so the snapshot cannot repeat a
      product's children or list a group line.
    - Why: it shares exactly what CSV already shares, but readable, and it needs no server.
      Trade-off: a snapshot is a dead copy with no link back, and the data sits inside the
      file. Also open: the snapshot follows print's plain table, so cell tones from conditional
      formatting, note badges and group headings are not in it; there is no "saved at" stamp
      (the subtitle says only which view and how many rows), and the file is not gated by the
      data-check errors that pause a CSV export.
    Covered by TC-HTML-01…03 and TC-SMOKE-10.
39. **A change-since-baseline digest.** ✅ Done: the change log now opens with what moved since
    a baseline.
    - `src/table/state/baseline.ts` keeps one mark per table (`{ at, by }`, stored per table,
      reactive). Setting one writes no values: the difference is the log's own entries after
      the mark, so the summary cannot drift from the history it describes.
    - `src/table/core/baselineDigest.ts` walks the entries after the mark and returns distinct
      cells, rows and columns, changes per source, and a per-column net. Net sums each change's
      own delta (`next - previous`), never the difference of two totals, so a percent column
      and a cell edited then undone both come out right. A cell with a non-numeric side is
      counted as "not summed" rather than dropped. A commit that did not move the value is not
      counted at all.
    - The panel sits under the log's header: "Since <time> · set by <name>", the counts, the
      three largest nets with "+N more", "not summed" and undo/redo counts, and buttons to set
      the baseline again or clear it. If the kept log starts after the baseline, the panel says
      older changes are in the dropped archive.
    - Why: it is the summary a reviewer asks for, and it makes 1,000 log entries answerable at a
      glance. Trade-off: the net is per column and in the column's own units — it answers "how
      much moved", not "what the total would be now". Also open: revert-to-baseline is not built
      (it would plan through `core/revert`); a baseline older than the kept log undercounts and
      the panel says so; and a no-op commit (open a cell, press Enter) is still written to the
      log and the undo stack — the digest ignores it, the log does not.
    Covered by TC-BASE-01…09 and TC-SMOKE-16.
40. **Paste and import by header row.** ✅ Done: header rows are detected and mapped by name.
    - `src/table/core/headerDetect.ts` holds `normaliseHeader`, `detectHeaderRow` and
      `matchHeadersToColumns`: the first picks the header among the first five rows (text,
      unique cells, scored); the second maps each header cell to a column by normalised name.
    - The import dialog runs `detectHeaderRow` once per file and sets the header-row selector,
      while the selector still overrides the guess. Mapping uses `normaliseHeader`, so "Unit
      Price" matches "unit price"; the remembered mapping still wins when the headers are
      identical.
    - Paste: `pasteAt` treats the first clipboard row as a header when it names at least one
      known column and is not all numbers; the rest is applied by header name, and unmatched
      columns are reported. A block with no header is pasted by position as before.
    - Why: removes a per-import ritual without inventing a new importer. Trade-off: a wrong
      guess is worse than no guess — the mapping stays visible and editable, unmatched columns
      are reported rather than dropped, and the paste status says whether it used the header.
      Also open: header detection is heuristic (text and uniqueness only); a data row that
      happens to name a column can be misread as a header, so the dialog keeps the selector and
      paste keeps the positional fallback.
    Covered by TC-HDR-01…06 and TC-SMOKE-17.
41. **Structural undo that survives a reload.** ✅ Done: row and column-layout steps now
    persist and replay after a reload.
    - `src/table/state/editHistory.ts` gained a `StructuralPayload` (rows with before/after
      arrays plus override and note deltas, or columns with before/after column state) and
      `setStructuralHandlers`, which registers the mounted table's row writer and column-state
      writer. A persisted structural step replays through those writers instead of closures.
    - `recordStructuralChange` keeps its closure form (so existing callers and the in-memory
      step still work) and adds an optional `payload`; `toPersisted` writes the payload when
      present, and `applyCommand` replays it through the handlers when no closure is there
      (i.e. after a reload). The 20-step cap and byte budget still apply.
    - DataTable passes payloads for add, insert, template insert, duplicate, delete and column
      layout, including the override and note deltas a duplicate or delete moves.
    - Why: a row delete that cannot be undone after a refresh is the last action that still
      feels irreversible. Trade-off: a reversible delete persists the deleted rows' values and
      their overrides and notes, so the stored stack grows; the byte budget drops the oldest
      steps first. Also open: redo is restored too (it was empty after a reload before); and
      pagination and selection are not replayed, only the rows and column layout.
    Covered by TC-EDT-14…17 (unchanged) and TC-SMOKE-18.
42. **Tolerant import for real ERP exports.** ✅ Done: strict read first, then a counted
    tolerant pass.
    - `src/table/core/numberParse.ts` reads `$1,234.00`, `(12.5)`, `1 234,56`, `1.234,56`,
      `12,5`, `1.234.567`, `12.5%`, a leading ISO code (`RWF 12`) and a trailing minus. It
      flags each value as strict or tolerant and returns `undefined` for a unit suffix
      (`12 pcs`), a malformed group (`1234,567`, `1.23.45`) or text, so nothing is invented.
    - `tableFromCsv` uses the shared parser for type inference and cell values, and its report
      gained `unparsedColumns` (per-column unreadable count), `toleratedValues` and
      `toleratedColumns`. `describeImportReport` says “N values needed a tolerant number read”
      and “N values could not be read in <column>” in the dialog summary.
    - **Decimal style per column:** `detectDecimalStyle` counts which separator the values end
      with. A comma-majority column is read as comma decimals, so a bare `1.234` is 1234 and
      not 1.234; the summary says “<column> uses comma decimals (1.234 reads as 1234)”. The
      choice is saved as `decimalStyles` and used by refresh too.
    - The preview marks every cell the tolerant read touched with an amber background and a
      tooltip (“Read with the tolerant number pass”); `report.tolerantCells` carries the first
      five rows' coordinates.
    - `parseCellValue` uses the same parser, so paste, inline edit and the refresh path agree
      with the import. Blank rows are still skipped; repeated file keys stay reported by the
      refresh summary.
    - Why: a first import that quietly zeroes a column destroys trust in every number after
      it. Trade-off: tolerance can mask a real format change, so every tolerant read is
      counted and named; a comma with three digits after it stays a thousands mark, and an
      ambiguous `1234,567` is refused, not guessed.
    Covered by TC-ERP-01…08, TC-IMP-20/21 and TC-SMOKE-19.
43. **Row templates shared across tables.** ✅ Done: a shared library beside the per-table list.
    - `rowTemplates` gained `loadSharedRowTemplates`, `saveSharedRowTemplates` and
      `clearSharedRowTemplates`, stored under one library key (not a table scope) with the
      same 20-template cap, validation and drop-on-malformed rules.
    - `RowTemplateMenu` shows a **This table / Shared** tab split. The save button writes to the
      active list (“Save selected row to this table” or “Save selected row as shared”).
    - `templateColumnMatch` compares a template's stored keys with the current columns,
      skipping calculated ones. Each shared template shows “N matched · M omitted”; choosing
      one opens a preview that names the omitted columns before the row is written. Local
      templates still insert in one click.
    - DataTable loads the shared list at mount and routes save, insert and delete to the right
      store, so a shared template saved in one table is available in every other table.
    - Why: a standard variant should not be retyped into every new table. Trade-off: shared
      templates drift as schemas diverge, so the preview is mandatory: it counts and names the
      omitted columns, and the insert copies only keys the target table still has. Also open:
      the shared list is local to this browser, like the per-table list, and is not part of a
      JSON backup. Covered by TC-TPL-07/08, TC-INS-10 and TC-SMOKE-20.
44. **A command palette.** ✅ Done: one action list, opened with Ctrl/Cmd+K.
    - `core/commandPalette` defines `Command` (id, label, keywords, hint, enabled, run) and
      `filterCommands`. Search needs every typed word in the label or keywords; a label start
      ranks first, then a word start, then a loose match. Disabled commands stay listed.
    - `CommandPalette` is a modal with a search box, Up/Down and Enter to run, Escape to close.
      It does not stack over a dialog that is already open.
    - DataTable builds the list once from the handlers it already has: add, duplicate, delete,
      clear selection, import, change log, protected unlock, columns, adjust, expand/collapse,
      density, export CSV/Excel/HTML, copy table, print, copy to another table, undo and redo.
      The same buttons in the toolbar call the same `run` functions, so behavior has one path.
    - Why: the toolbar cannot grow past its width, and some actions had no shortcut. Trade-off:
      the registry is another surface to keep in sync. To limit drift, the plain toolbar
      buttons (adjust, add row, change log, import, protected columns, columns, expand,
      collapse, density) now call the registry rather than repeat their logic. Specialized
      popovers (views, export menu, templates, rules, checks, group select) keep their own
      controls, and their commands are not in the palette yet. Also open: the palette covers
      actions, not navigation, and it lists disabled commands so the user can see why.
      Covered by TC-CMD-01…05 and TC-SMOKE-21.
45. **An automated accessibility gate.** ✅ Done: axe runs in the browser suite and fails on
    serious or critical findings.
    - `@axe-core/playwright` is a dev dependency. `e2e/a11y.spec.ts` checks the imported desktop
      table and the open command palette; `e2e/phone.spec.ts` checks the card view and the open
      action sheet. All four use the WCAG A/AA tags and report the rule id, help text and first
      node on failure.
    - Baseline: the first run found serious issues, and the gate was not turned on until they
      were fixed — no rule is disabled and no node is excluded. Fixes: the grid became a
      `treegrid` so `aria-level`/`aria-expanded` on group rows are valid; three toolbar buttons
      (Saved tables, Saved views, Row templates) use visually hidden text instead of an
      `aria-label` that hid part of the visible label; the phone card’s field strip is
      keyboard-focusable; the card edit buttons use hidden "Edit …" text; and low-contrast
      secondary text on cards and cells moved from slate-400/500 to slate-600/700.
    - Why: the automated half of the manual pass catches a regression without a device. Trade-off:
      axe finds only part of the real problems and does not replace the manual audit (#32); it
      also fixes only rules it can test, so a passing run is a floor, not proof.
      Covered by TC-A11Y-01…04.
46. **Visual regression for the new layouts.** ✅ Done: four screenshot fingerprints.
    - `e2e/visual.spec.ts` runs at a pinned 1440 × 900 for the desktop grid and the filter bar
      with an active search, and at 390 × 844 with touch metrics for the phone card list and an
      open action sheet. It imports the same five-row fixture every time, so no cell is dynamic;
      the cursor is hidden and moved to 0,0 before each shot.
    - Baselines live in `e2e/visual.spec.ts-snapshots/` with the `-win32` suffix. Regenerate
      them on purpose with `npx playwright test e2e/visual.spec.ts --update-snapshots`.
    - Why: the phone, dialog and accessibility work changed presentation, and no other check
      notices a CSS regression there. Trade-off: screenshots depend on the operating system's
      fonts and rendering, so they are pinned to one machine and the set stays at four. A small
      `maxDiffPixels` allowance stops one anti-aliased edge from failing the run, and the README
      says to regenerate rather than compare across machines. Covered by TC-VIS-01…04.

Considered in the same review and deliberately left out: real-time collaborative cursors and
presence, AI-authored price suggestions, a charting/dashboard layer, and a plugin API. They
serve a different product than a defensible price list.

Deliberately excluded from this ranking: more column-panel polish, extra density presets,
more cell renderers, more calculated-column functions — all past diminishing returns here.

Suggested order: #34 next, the decision aid (#33 and #36 are done); #45 and #46 protect the
ground the rest stands on.

Lower value / later (kept for history; where an item here also appears in the ranked
follow-ups above, that rank governs): cross-tab and offline sync; column-level permissions;
production telemetry + error boundary; multi-key refresh merges.
