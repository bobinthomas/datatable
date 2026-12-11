# Test cases

Test plan for the configurable table in `D:\Start\Datatable`, covering the generic
row model, CSV ingestion, grid/card rendering, editing, undo, persisted layout and
per-table views.

## Running

```bash
npm test           # Vitest unit suite (268 cases)
npm run test:e2e   # Playwright smoke suite, 12 cases (starts a dev server on :4173)
npm run typecheck  # tsc --noEmit
npm run build      # tsc --noEmit && vite build
npm run dev        # http://localhost:5173
```

- Unit tests: Vitest 3 + jsdom, files next to the modules (`src/**/*.test.ts`),
  config in `vitest.config.ts`.
- Browser cases were run against the dev server in Chromium at 1440 × 900 and
  390 × 844. Test data was injected through the file input (`DataTransfer`) and
  interactions used real input/change/key events.
- Reset between runs: `localStorage.clear()`, delete the
  `variant-pricing-table` IndexedDB database and reload.
- The Playwright suite (`e2e/smoke.spec.ts`) boots its own Vite dev server at
  `http://127.0.0.1:4173` and gives every test an empty browser profile, so
  IndexedDB tables and localStorage layouts never carry over.

## Results summary

| Suite | Cases | Passed | Failed |
| --- | --- | --- | --- |
| Automated (Vitest) | 309 | 309 | 0 |
| Automated browser smoke (Playwright, Chromium) | 15 | 15 | 0 |
| Browser — what-if preview (this pass, in the Playwright suite) | 1 | 1 | 0 |
| Browser — decision notes (this pass, in the Playwright suite) | 1 | 1 | 0 |
| Browser — undo across a reload (this pass, in the Playwright suite) | 1 | 1 | 0 |
| Browser — row insertion, templates and cross-table copy (this pass, in the Playwright suite) | 2 | 2 | 0 |
| Browser — per-cell refresh conflicts and protected/required fields (this pass, in the Playwright suite) | 2 | 2 | 0 |
| Browser — configurable table (earlier pass) | 13 | 13 | 0 |
| Browser — local persistence and per-table views (earlier pass) | 8 | 8 | 0 |
| Browser — schema, calculated columns, grouping, rules, views, refresh, Excel, backup, rows, editing (earlier pass) | 27 | 27 | 0 |
| Browser — screen-reader announcements and focus restore (earlier pass) | 9 | 9 | 0 |
| Browser — change log (earlier pass) | 7 | 7 | 0 |
| Browser — global adjustments (earlier pass) | 8 | 8 | 0 |
| Browser — data checks and export gate (earlier pass) | 8 | 8 | 0 |
| Browser — reverting logged history (earlier pass) | 8 | 8 | 0 |
| Browser — change-log durability and provenance (earlier pass) | 3 | 3 | 0 |
| Browser — range selection, copy-out and fill handle (this pass) | 4 | 4 | 0 |

---

## 1. CSV parsing and schema inference (`tableFromCsv`)

File: `src/table/import/tableFromCsv.test.ts`

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-IMP-01 | Build columns from a normal header row | Label/key/id triples per header; one row with values keyed by column | Pass |
| TC-IMP-02 | File name handling | `.csv` / `.CSV` stripped; empty name falls back to "Imported table" | Pass |
| TC-IMP-03 | Blank lines and invalid files | Blank rows dropped; header-only or empty file throws a readable error | Pass |
| TC-IMP-04 | Blank and repeated headers | Blank becomes "Column 1"; repeated labels get " (2)"; every key is unique | Pass |
| TC-IMP-05 | Whitespace and unicode headers | Labels are trimmed, other characters preserved | Pass |
| TC-IMP-06 | Plain number inference | `number` type and renderer; values stored as numbers | Pass |
| TC-IMP-07 | Currency inference | `currency`, two-decimal format, `$`/`€` and quoted thousands parsed | Pass |
| TC-IMP-08 | Percent inference | `percent`, numeric part stored (32.5), aggregate `avg` | Pass |
| TC-IMP-09 | Dates and mixed values | Date-like and mixed columns stay `text`; values preserved verbatim | Pass |
| TC-IMP-10 | Below the 90% numeric threshold | Column becomes `text`; non-numeric value preserved | Pass |
| TC-IMP-11 | All-empty column | Inferred as `text`; empty cells become `null` | Pass |
| TC-IMP-12 | Quoted CSV | Commas, doubled quotes and embedded newlines parsed correctly | Pass |
| TC-IMP-13 | Tab-separated input | Auto-detected; numeric inference still applies | Pass |
| TC-IMP-14 | One bad value in a mostly-numeric column | Column is `number`; bad cell kept as text, other cells numeric | Pass |
| TC-IMP-15 | Card-primary columns | Only the first four columns are `mobilePrimary` | Pass |
| TC-IMP-16 | Numeric column defaults | Right alignment, `numberRange` filter, `sum` (percent `avg`) aggregate | Pass |
| TC-IMP-17 | Sortable columns and widths | All sortable; widths clamped to 90–220 px; hideable | Pass |
| TC-IMP-18 | Row identity | Unique ids with a per-import prefix; imported rows are flat | Pass |
| TC-IMP-19 | Generic data placement | All display data sits in `row.values`, keyed by column key | Pass |
| TC-IMP-20 | Comma-decimal ERP file | 9 values read by the tolerant pass and reported; 1 unreadable value reported for `Price` | Pass |
| TC-IMP-21 | Per-column unreadable count | Summary says “1 value could not be read in Qty” | Pass |
| TC-IMP-22 | Decimal style per column | A comma-majority `Price` reads `1.234` as 1234, reports the style and marks the cell tolerant | Pass |

## 2. Delimited parsing and cell coercion (`parseDelimited`, `parseCellValue`)

File: `src/table/core/clipboard.test.ts`

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-PARSE-01 | Comma-separated rows | Header and data rows returned as string matrices | Pass |
| TC-PARSE-02 | Tabs present | Tab is used as the delimiter, commas kept inside cells | Pass |
| TC-PARSE-03 | Escaped quotes | `""` collapses to one quote inside a quoted cell | Pass |
| TC-PARSE-04 | Newline inside quotes | Kept inside the cell instead of splitting the row | Pass |
| TC-PARSE-05 | CRLF and blank rows | Normalised to LF; whitespace-only rows dropped | Pass |
| TC-PARSE-06 | Missing trailing newline | Final row still returned | Pass |
| TC-PARSE-07 | Currency coercion | Symbols, currency labels (`RF 1,234.50`), spaces and thousands separators stripped before parsing | Pass |
| TC-PARSE-08 | Percent coercion | `%` stripped, numeric part returned | Pass |
| TC-PARSE-09 | Empty/invalid numbers | Returns `undefined` for empty or non-numeric text | Pass |
| TC-PARSE-10 | Text coercion | Trims text; empty text returns `undefined` | Pass |

## 3. Derived row state (`isCellDirty`, counts)

File: `src/table/derive.test.ts`

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-DER-01 | Cell without an override | Not dirty | Pass |
| TC-DER-02 | Edited cell | Dirty after edit; clean again after undo | Pass |
| TC-DER-03 | Restoring the base value | Compares against base `values[key]`, not the previous edit | Pass |
| TC-DER-04 | Variant counting | Group plus all children counted | Pass |
| TC-DER-05 | Low-margin counting | Reads `values.avcMarginPct`; ignores missing/healthy rows | Pass |

## 4. CSV export

File: `src/table/export/csv.test.ts`

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-EXP-01 | Visible columns | Export uses visible labels and formats number/currency/percent values | Pass |
| TC-EXP-02 | Escaping | Commas, quotes and newlines quoted/escaped per RFC 4180 | Pass |
| TC-EXP-03 | Empty cells | Null/missing values export as empty fields | Pass |
| TC-EXP-04 | `exportable: false` | Excluded from header and rows | Pass |
| TC-EXP-05 | Edited values | Supplied value getter overrides base values | Pass |

File: `src/table/export/cells.test.ts` — the formatting every export path shares.

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-EXP-06 | Non-exportable columns | `exportable: false` dropped from the column list | Pass |
| TC-EXP-07 | Display text | Money carries its currency label and locale grouping (`RF 4.50` by default, `$ 4.50` for a USD column, `€ 1.234,50` for EUR/de-DE), percent `32.50%`, decimals honoured | Pass |
| TC-EXP-08 | Plain numbers | Rounded to two decimals unless the column sets its own scale | Pass |
| TC-EXP-09 | Blanks and collections | Blank → empty, ASIN list joined as `B1 \| B2`, object → its `name` | Pass |
| TC-EXP-10 | Number metadata | A numeric cell carries the raw number, its format, decimals, and the currency code a workbook needs | Pass |
| TC-EXP-11 | Text stays text | `0012` and `n/a` export as text; NaN as a blank | Pass |
| TC-EXP-12 | Data-file numbers | `cellText` keeps numbers bare, so a CSV re-imports | Pass |

## 4a. XLSX export

File: `src/table/export/xlsx.test.ts` — a real workbook, read back by `src/table/import/xlsx.ts`.

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-XLSX-00 | Column letters | 0 → A, 25 → Z, 26 → AA, 701 → ZZ | Pass |
| TC-XLSX-01 | Round trip | The reader returns the header and both rows with values intact | Pass |
| TC-XLSX-02 | Number formats | `<c r="C2" s="2"><v>4.5</v></c>` plus `"$"#,##0.00` (the fixture's USD column) and `0.00"%"` numFmts | Pass |
| TC-XLSX-03 | Text and hidden columns | Non-exportable column absent; text cells are escaped inline strings | Pass |
| TC-XLSX-04 | Parts and range | Content types, workbook, styles and sheet parts; `A1:D3` dimension and autofilter | Pass |
| TC-XLSX-05 | Empty view | Header-only workbook | Pass |
| TC-XLSX-06 | Edited values | The value getter's override is what lands in the cell | Pass |
| TC-XLSX-08 | Currency label | A currency column without a per-column locale exports the same symbol the grid shows — `"RF"#,##0.00` for the default RWF | Pass |
| TC-XLSX-07 | Percent cells don't scale | `32.5` lands as `<c r="D2" s="3"><v>32.5</v></c>`; no `formatCode="0.00%"` (Excel would read 3250.00%) — the literal `0.00"%"` format shows `32.50%` | Pass |

Checked once outside the suite: the generated file expands with PowerShell's ZIP reader into the
six expected parts with no CRC complaint, and the sheet and style XML match the cells above.

## 4b. Copy as table and print

File: `src/table/export/copyTable.test.ts`.

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-COPY-01 | Table shape | Header row plus values as displayed (`RF 4.50`), inside `thead`/`tbody` | Pass |
| TC-COPY-02 | Escaping | `&` and `<b>` escaped; non-exportable column absent | Pass |
| TC-COPY-03 | Alignment | Numeric cells carry the right-aligned style | Pass |
| TC-COPY-04 | Text fallback | Header row plus tab-separated displayed values | Pass |
| TC-COPY-05 | Print document | Escaped title, scope line, class-based table with every row | Pass |

Browser check (Playwright, Chromium, the 5-row `smoke.csv` fixture):

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-SMOKE-10 | Export menu, Excel, HTML, copy and print | The menu reports “5 rows”; **Download CSV** downloads `variant-pricing.csv`; **Download Excel** downloads `variant-pricing.xlsx` starting with `PK` and over 1 KB; **Download HTML** downloads `variant-pricing.html` as one document that starts with `<!doctype html>`, carries a `<style>` block and no `<script`, and holds the header plus 5 rows with `Alpha`; **Copy as table** reports “Copied 5 rows with headers and formatting.” and Chromium's clipboard holds a `text/html` table containing `SKU-1`; a `beforeprint` event builds `.dt-print` with 5 body rows and `Alpha` while `#root` is hidden in print media, and `afterprint` removes it | Pass |

## 4b2. HTML snapshot

File: `src/table/export/htmlSnapshot.test.ts` — the print document wrapped in one offline file.

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-HTML-01 | Document shape | Starts with `<!doctype html>`, carries the charset, an escaped `<title>` and the print heading, subtitle and table | Pass |
| TC-HTML-02 | Self-contained | A `<style>` block holds the table's rules; no `<script>`, `<link>` or `http(s)://` anywhere | Pass |
| TC-HTML-03 | Same cells as print | Values escaped, currency as displayed, numeric cells right-aligned, non-exportable column absent, read-only note present | Pass |

## 4c. Money formatting (`format`)

File: `src/table/format.test.ts` — the formatter cells, footer, announcements, copy/print and
XLSX all read.

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-FMT-01 | Currency and locale | `RF 4.50` by default, `$ 4.50` for USD, `€ 1.234,50` for EUR in `de-DE` | Pass |
| TC-FMT-02 | Decimals, grouping, blanks | `$ 7` at 0 dp, `$ 1,234.50` grouped, `$ -4.50` negative, `—` for blank/NaN | Pass |
| TC-FMT-03 | Bad input | An unknown currency keeps its code as the label; an invalid locale falls back to `en-US` | Pass |
| TC-FMT-04 | Defaults | `DEFAULT_CURRENCY` is `RWF`, `DEFAULT_LOCALE` is `en-US`, `fmtCurrency` delegates | Pass |
| TC-FMT-05 | Unsupported locale | `zz-ZZ` is well-formed but unsupported, so `isSupportedLocale` says no and the value falls back to `en-US` grouping (`$ 1,234.50`) instead of following the browser's own locale | Pass |

## 4c2. Change-since-baseline digest

Files: `src/table/core/baselineDigest.test.ts`, `src/table/state/baseline.test.ts`.

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-BASE-01 | Reading numbers | Finite numbers and numeric strings read; blanks, `RF 4.50`, `null`, booleans and `NaN` do not | Pass |
| TC-BASE-02 | Scope | Only entries after the mark count; earlier entries and “Before tracking” seeds are out | Pass |
| TC-BASE-03 | Cells, not changes | Three changes to two cells give 2 cells, 2 rows, 3 changes | Pass |
| TC-BASE-04 | Net per column | Per-cell deltas summed per column; up/down counted; columns ordered by absolute net | Pass |
| TC-BASE-05 | Non-numeric sides | Text and blank sides counted as “not summed”, left out of the net; numeric strings summed | Pass |
| TC-BASE-06 | Reversal | An edit plus its undo nets zero and is counted as one reversal | Pass |
| TC-BASE-09 | No-op commit | A logged commit with the same value on both sides is not a change | Pass |
| TC-BASE-07 | Set, store, clear | Mark written per table, read back, cleared; another table keeps its own | Pass |
| TC-BASE-08 | Damaged stored mark | Bad timestamp or bad JSON reads as no baseline; a missing name reads as `Unknown` | Pass |

## 4c3. Paste and import by header row

File: `src/table/core/headerDetect.test.ts`.

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-HDR-01 | Normalise | Trims, lower-cases and collapses punctuation to spaces | Pass |
| TC-HDR-02 | Header row kept | A first row of text headers scores highest, so index 0 is returned | Pass |
| TC-HDR-03 | Leading data row | A data row followed by a header row returns index 1 | Pass |
| TC-HDR-04 | No header | An all-numeric matrix returns 0 | Pass |
| TC-HDR-05 | Map by name | Matching and unknown headers map to column ids or `''` | Pass |
| TC-HDR-06 | Renamed header | `Unit Price` matches a column labelled `Unit price` | Pass |

Browser check (Playwright, Chromium):

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-SMOKE-18 | Structural undo survives reload | Adding a row, reloading the page, then pressing Ctrl+Z removes the added row and the count returns to 5 | Pass |
| TC-SMOKE-17 | Paste by header row | Pasting `sku\tprice` followed by `SKU-1\t999` reports “using the header row” and writes 999 into the price cell | Pass |
| TC-CMD-01 | Empty search | Every command is returned for a blank query | Pass |
| TC-CMD-02 | Search | A label word and a keyword both match | Pass |
| TC-CMD-03 | Every word | All query words must match; “export history” finds nothing | Pass |
| TC-CMD-04 | Ranking | A label start ranks above a keyword match; ties keep registry order | Pass |
| TC-CMD-05 | Disabled commands | A disabled command stays in the list | Pass |
| TC-A11Y-01 | Desktop table | The imported table has no serious or critical axe violation | Pass |
| TC-A11Y-02 | Command palette | The open palette has no serious or critical axe violation | Pass |
| TC-A11Y-03 | Phone card view | The card list has no serious or critical axe violation | Pass |
| TC-A11Y-04 | Phone action sheet | The open sheet has no serious or critical axe violation | Pass |
| TC-VIS-01 | Desktop grid | 1440 × 900 screenshot of the imported grid and toolbar matches the baseline | Pass |
| TC-VIS-02 | Filter bar | The active-search filter bar matches the baseline | Pass |
| TC-VIS-03 | Phone cards | 390 × 844 card list matches the baseline | Pass |
| TC-VIS-04 | Phone sheet | The open action sheet matches the baseline | Pass |
| TC-SCP-01 | Add preset | Name is trimmed and the preset is stored with its targets | Pass |
| TC-SCP-02 | Invalid preset | A blank name or no targets is refused | Pass |
| TC-SCP-03 | Replace by name | Saving the same name replaces the preset and keeps its id | Pass |
| TC-SCP-04 | Cap | Only the newest 20 presets are kept | Pass |
| TC-SCP-05 | Storage | Save/load/clear round-trip per table; malformed targets are dropped | Pass |
| TC-SCP-06 | Remove | The matching preset is removed; a missing id returns the same array | Pass |
| TC-SMOKE-22 | Saved scenario | Saving “Weekend cut” and reloading reopens its preview from Saved scenario…, with no write | Pass |
| TC-SMOKE-21 | Palette run | Ctrl+K opens it, typing “compact” and Enter sets compact density and closes it; Escape closes without running | Pass |
| TC-SMOKE-20 | Shared row template | Saving a row to the Shared tab shows “4 matched · 0 omitted”; the preview confirms every value matches, and the insert adds the row | Pass |
| TC-SMOKE-19 | Tolerant ERP import | Importing `erp.csv` shows “9 values needed a tolerant number read”, “Price uses comma decimals (1.234 reads as 1234)” and “1 value could not be read in Price”; the preview marks a tolerant cell in amber; the table is created | Pass |

## 4c4. Tolerant export numbers (`parseNumericValue`)

File: `src/table/core/numberParse.test.ts`.

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-ERP-01 | Strict forms | `$1,234.50` and `12.5%` read without the tolerant flag | Pass |
| TC-ERP-02 | Parentheses | `(12.5)` is negative; `(1.234,56)` is negative and tolerant | Pass |
| TC-ERP-03 | Comma decimal | `1.234,56` and `12,5` read as decimals, flagged tolerant | Pass |
| TC-ERP-04 | Space and apostrophe groups | `1 234,56` and `1'234.50` read correctly | Pass |
| TC-ERP-05 | Dot groups and trailing minus | `1.234.567` and `123-` read correctly | Pass |
| TC-ERP-06 | Leading ISO code | `RWF 12` reads as 12 | Pass |
| TC-ERP-07 | No guessing | `12 pcs`, `AB12`, `1234,567`, `1.23.45` and `n/a` are refused | Pass |
| TC-ERP-08 | Plain digits | `150` reads strict | Pass |
| TC-ERP-09 | Comma column style | `1.234` reads as 1234 and is tolerant; `12.5` is refused; dot style keeps `1.234` | Pass |
| TC-ERP-10 | Style from samples | Comma-majority samples pick `comma`; dot samples keep `dot` | Pass |

## 4d. What-if scenarios (`scenario`)

File: `src/table/core/scenario.test.ts` — the preview the Global Adjustments bar opens.

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-SCN-01 | Percent preview | Every row keeps its `from`/`to`/`delta`; the column totals are today's sum, the scenario sum, the delta and the percent change (`30 → 27.6`, `-2.4`, `-8%`) | Pass |
| TC-SCN-02 | No-op cells | A set to the same value changes nothing: no cells, no columns, no rows | Pass |
| TC-SCN-03 | Skipped cells | Blank and text cells are counted as skipped and never become `NaN` | Pass |
| TC-SCN-04 | Several columns | Two columns give four cells but two rows; each column keeps its own totals | Pass |
| TC-SCN-05 | Zero base | A delta against a zero total reports `null` percent instead of dividing by zero | Pass |
| TC-SCN-06 | Names | `What if: Price -8%, Cost +2` by default; a typed name is prefixed once and trimmed | Pass |
| TC-SCN-07 | Invalid value | A negative `set` value stays out of the preview and counts as skipped | Pass |

Browser check (Playwright, Chromium, the 5-row `smoke.csv` fixture):

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-SMOKE-11 | What-if preview | **What if** opens a dialog that says nothing is written yet; **Discard** leaves `101` in place; the same scenario named and applied writes one batch — the price cells become `100` and the toast reads “Applied What if: price -1” | Pass |

## 4e. Decision notes (`notes`)

File: `src/table/state/notes.test.ts` — the store behind the change log's notes and the row
badge.

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-NOTE-01 | Cleaning | Leading/trailing space trimmed, line breaks collapsed to one space, blank is empty, longer text cut at 280 characters | Pass |
| TC-NOTE-02 | Store | A note is per table; a blank write removes it instead of storing an empty note; it reads back after a module reload | Pass |
| TC-NOTE-03 | Resolution | A batch note is found through `batchKey`; a single-change note wins over its batch's; a row note is found by row id; an unbatched change has no batch note | Pass |
| TC-NOTE-04 | Bad data | Blank text, non-object entries and non-string text are dropped; `null` yields empty notes | Pass |
| TC-NOTE-05 | Duplicate | `copyTableNotes` moves row notes onto the new row ids and carries batch notes (their keys hold no table id) | Pass |
| TC-NOTE-06 | Clearing | Clearing the log drops batch and change notes and keeps row notes; clearing the table drops everything | Pass |
| TC-NOTE-07 | Delete and duplicate | A duplicated row keeps a copy of the note and its source keeps its own; deleting rows returns their notes and drops them; a row with no note returns nothing; the captured notes come back unchanged | Pass |
| TC-SNAP-07 | Backup | Snapshot version 3 carries all three kinds; a version 2 file restores with empty notes and stays version 3 | Pass |

Browser check (Playwright, Chromium, the 5-row `smoke.csv` fixture):

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-SMOKE-12 | Row and batch notes | One selected row gets a note from the bar; the status reads “Row note saved.”, a badge labelled “Row note: …” appears, and **Edit note** reopens the text. An adjustment's batch takes a note in the change log; the note line shows the text and author, and searching `raised` keeps the batch while a search for an unknown reason shows “No changes match these filters.” | Pass |
| TC-SMOKE-13 | Grouped query | Grouping by name shows the group line and its row; **Collapse all** hides the row and **Expand all** brings it back; a search keeps the matching row and its group and drops the other groups | Pass |
| TC-SMOKE-14 | Note lifecycle | A row note shows one badge; **Duplicate** gives two; deleting the copy leaves one; Ctrl+Z brings the row and its note back | Pass |
| TC-SMOKE-16 | Changes after a baseline | With no baseline the log offers **Set baseline**; after setting it the panel reads “No changes since this baseline.”; editing `101` to `111` then reopening the log shows “1 cell on 1 row in 1 column · price +10” | Pass |
| TC-SMOKE-15 | Grouped view counts each row once | On the demo grouped by its first column: the footer totals, the pager total, the Export menu label, the CSV data lines, the printed rows and “Apply to N rows” all read the same number (33); a group line has no selection checkbox | Pass |

## 5. Column layout state

File: `src/table/state/columnState.test.ts`

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-COL-01 | Default state | Order matches the dictionary; no overrides | Pass |
| TC-COL-02 | Stored order | Unknown ids dropped; columns missing from stored order appended | Pass |
| TC-COL-03 | Width/alignment/decimals | Overrides applied over defaults | Pass |
| TC-COL-04 | Pinned regroup attempt | Pinned columns keep their dictionary band | Pass |
| TC-COL-05 | Unpin | `pinned: 'none'` yields no pin | Pass |
| TC-COL-06 | Visibility | `defaultVisible: false` hidden; explicit override wins | Pass |
| TC-COL-07 | Reordering | `moveColumnBefore` / `moveColumnAfter` produce the expected order | Pass |
| TC-COL-08 | No-op moves | Same target or missing target returns the same state | Pass |
| TC-COL-09 | Persistence | Saved layout round-trips through localStorage | Pass |
| TC-COL-10 | Corrupt/old stored state | Malformed JSON or wrong version falls back to defaults | Pass |
| TC-COL-11 | Unknown stored ids | Overrides and order entries for missing columns are discarded | Pass |
| TC-COL-12 | Clear layout | Stored key removed | Pass |
| TC-COL-13 | Per-table layouts | Two scopes keep independent widths; the unscoped demo layout is untouched | Pass |
| TC-COL-14 | Scoped clear | Clearing one table's layout leaves the other table's key intact | Pass |

## 6. Edit history and overrides

File: `src/table/state/editHistory.test.ts`

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-EDT-01 | Record an edit | Override stored for that row/column only | Pass |
| TC-EDT-02 | Undo/redo | Undo commits the previous value; redo restores the edit | Pass |
| TC-EDT-03 | Undo a second edit | Falls back to the first edited value, not the base | Pass |
| TC-EDT-04 | Batch edit | One undo/redo step reverts/reapplies every cell | Pass |
| TC-EDT-05 | Empty batch | No entry created; undo is safe | Pass |
| TC-EDT-06 | Redo invalidation | A new edit clears the redo stack | Pass |
| TC-EDT-07 | Clear undo history | Committed overrides survive; undo stack is emptied | Pass |
| TC-EDT-08 | Persistence | Overrides stored under version 1 and reloaded on import | Pass |
| TC-EDT-09 | Malformed persisted overrides | Objects/arrays/unsafe entries dropped; valid values kept | Pass |
| TC-EDT-10 | Table override cleanup | Clearing one table's overrides keeps other rows' values and prunes its undo entries | Pass |
| TC-EDT-11 | Unknown table cleanup | Clearing a missing table id changes nothing | Pass |
| TC-EDT-12 | Refresh reset entry | Overrides dropped by a refresh undo/redo as one step | Pass |
| TC-EDT-13 | Reset with no overrides | No entry; the edit underneath stays on top of the stack | Pass |
| TC-EDT-14 | Structural entry in the same log | Undo reverses a column-layout change, then the cell edit beneath it; redo replays both in order and labels each step | Pass |
| TC-EDT-15 | Drag coalescing | Two structural changes with one merge key share a single entry: undo restores the pre-drag layout, redo the final one | Pass |
| TC-EDT-16 | Structural cleanup | Clearing a table drops its scoped structural entries even when it has no overrides | Pass |
| TC-EDT-17 | Row override helpers | Selecting, copying (duplicate row) and dropping (delete row) overrides by row id touches only those rows | Pass |
| TC-EDT-18 | Undo after a reload | The edit still shows, undo restores the previous value and redo re-applies it | Pass |
| TC-EDT-19 | Per-table stored stacks | Undo in one table touches only its rows; switching tables loads the other's stack | Pass |
| TC-EDT-20 | Stored cap | 25 recorded steps leave the newest 20 on disk, and exactly those 20 undo after a reload | Pass |
| TC-EDT-21 | Structural steps | A layout step is not stored; after a reload only the cell edit beneath it is undoable | Pass |
| TC-EDT-22 | Malformed stored stack | Bad values, a structural entry and a non-object entry are dropped; the valid step survives | Pass |
| TC-EDT-23 | Table cleanup | Clearing a table's overrides removes its stored stack | Pass |
| TC-EDT-24 | Explicit clear | `clearUndoHistory` empties the stored copy and keeps committed values | Pass |
| TC-EDT-25 | Reset after a reload | A refresh reset reloads as one “Refresh edits” step that undo/redo reverses | Pass |

## 6b. Edit navigation (`findEditTarget`)

File: `src/table/core/editNavigation.test.ts`

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-EDN-01 | Tab from a read-only column | Lands on the next editable column | Pass |
| TC-EDN-02 | Tab across two editable columns | Advances one editable column at a time | Pass |
| TC-EDN-03 | Tab at the last editable column | No target (the cursor stays put) | Pass |
| TC-EDN-04 | Enter down a column with a group row below | Skips the group row, lands on the next variant | Pass |
| TC-EDN-05 | Enter / Tab onto a calculated or read-only column | Never targeted; null at the page edge | Pass |
| TC-EDN-06 | A caller-supplied gate (locked protected column) | Tab skips the refused column and lands on the next writable one | Pass |

## 6c. Per-table view state

File: `src/table/state/viewState.test.ts`

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-VIEW-01 | Empty scope | Clean sort/filter/search, default 50-page size, default expansion | Pass |
| TC-VIEW-02 | Scoped isolation | Two table scopes keep their own sort/filter/search/page size; the demo key is untouched | Pass |
| TC-VIEW-03 | Invalid page size | Unsupported stored value falls back to 50 | Pass |
| TC-VIEW-04 | Version 2 migration | Sorting/filters/search/density survive; page size defaults to 50 | Pass |
| TC-VIEW-05 | Scoped clear | Clearing one table's view leaves the other intact | Pass |

---

## 7. Browser scenarios (dev server, Chromium)

### TC-UI-01 — Demo grid renders
- **Precondition:** clean localStorage, `/` at 1440 × 900.
- **Steps:** load the app.
- **Expected:** title "Variant pricing"; 8 group rows; 23 columns (5 pinned); first group expanded (15 rows in view); formatted currency/percent cells.
- **Result:** Pass (8 rows collapsed, 15 initially, 23 columns, 5 pinned).

### TC-UI-02 — Expand/collapse all
- **Steps:** click "Expand all", then "Collapse all".
- **Expected:** variants appear under groups; collapse returns to 8 group rows; no overlap or blank rows.
- **Result:** Pass (8 → variants rendered → 8; virtualised row count varies with viewport).

### TC-UI-03 — Sort cycle
- **Steps:** click the Price header sort button three times.
- **Expected:** descending → ascending → unsorted (`aria-sort` none), first rows reorder accordingly.
- **Result:** Pass (`$22.10…` desc, `$20.34…` asc, then none).

### TC-UI-04 — Global search
- **Steps:** type `Jiangmen` in search; observe chip and totals; clear.
- **Expected:** only vendor rows; "Search: Jiangmen" chip; totals scope the filtered rows; clearing restores all rows.
- **Result:** Pass (2 rows, both Jiangmen; chip present; totals for 2 filtered rows).

### TC-UI-05 — Inline text edit and undo
- **Steps:** double-click the first group's style cell; enter "Bamboo blend"; Enter; Ctrl+Z.
- **Expected:** committed text, amber dirty cell, undo restores the original and clears dirty.
- **Result:** Pass ("Bamboo blend / Heavy duty" dirty → "Cotton blend / Heavy duty" clean).

### TC-UI-06 — Create a raw table from messy CSV
- **Steps:** Import CSV → New table → file with duplicate `Name`, blank header, quoted comma and numeric/currency/percent columns.
- **Expected:** preview shows typed columns; creating sets the file name as title, renders labels "Name", "Name (2)", "Column 3", formats currency/percent, and keeps quoted text intact.
- **Result:** Pass (8 columns; `$4.50`, `32.50%`, "Ships, boxed"; 8 of 8 columns visible).

### TC-UI-07 — Number edit on an imported table
- **Precondition:** a 4-row `supplier-prices.csv` (Name, Qty, Unit price, Margin, Ship date, Notes) was created from the dialog.
- **Steps:** double-click Qty of the first row; enter 20; Enter; Ctrl+Z.
- **Expected:** dirty cell, totals update (`Σ Qty 173 → 181`), undo restores value and totals.
- **Result:** Pass (dirty, totals 181, undo back to 12 / 173).

### TC-UI-08 — Update-mode import
- **Steps:** Import CSV → Update current rows → `id,purchaseCost` with `g0,31.50` and `g1,13.10`; apply; undo.
- **Expected:** auto-mapped Purchase cost column, "2 cell changes across 2 matched rows", both cells update and turn dirty, status toast, undo restores both values.
- **Result:** Pass ($31.50/$13.10 dirty → $23.44/$12.75 clean).

### TC-UI-09 — Reject a header-only file
- **Steps:** Import CSV → choose a file with headers but no data.
- **Expected:** alert "The file needs a header row and at least one data row."; "Create table" disabled.
- **Result:** Pass.

### TC-UI-10 — Phone cards for an imported table
- **Precondition:** 390 × 844, reload then import the messy file.
- **Expected:** one card per row; first data column is the card title; next primary fields visible; remaining fields behind "Show N more fields"; totals strip reflects filtered rows; 44 px controls; no horizontal page overflow.
- **Result:** Pass (2 cards; title "Widget A"; 3 primary + 4 in disclosure; totals Qty 20 / $16.50 / avg 25.25%; checkbox, value and summary 44 px; no overflow).

### TC-UI-11 — Phone card edit and undo
- **Steps:** tap Qty on the first card; enter 15; Enter; Ctrl+Z.
- **Expected:** value and totals update, then undo restores both.
- **Result:** Pass (15 / Σ23 → 12 / Σ20).

### TC-UI-12 — Pagination
- **Precondition:** `/?rows=200`.
- **Steps:** set Rows/page to 25; Next; Previous.
- **Expected:** 2 pages, page 2 starts at row 26, pager text and first row update, Previous returns to page 1.
- **Result:** Pass (page 1 of 2 → row 26, page 2 start `g25` → back).

### TC-UI-13 — Column visibility, persistence and reset
- **Steps:** Columns → uncheck "Show Vendor name" → close; reload; Columns → Reset.
- **Expected:** 22 of 23 columns after hiding, persists across reload, reset restores all 23 and clears filters.
- **Result:** Pass (22 + no vendor header after reload; 23 after reset).

### Browser console
- **Expected:** no errors or failed requests during the scenarios.
- **Result:** Pass (only Vite HMR/connection debug messages; no error entries).

---

## 8. Local persistence and the table list (browser, this pass)

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-PER-01 | Importing a CSV saves the table | Import creates the table, sets it as last opened, and the Tables button shows a count of 1 | Pass |
| TC-PER-02 | Reload reopens the table, its layout and edits | After hiding the Notes column and editing Qty to 20, reload shows the same file, 4 of 5 columns, Qty 20 marked dirty | Pass |
| TC-PER-03 | Table list reopens tables | List shows the demo and the saved import with row/column/date metadata; opening the demo restores 23 columns and clears the last-table pointer, reopening the import restores 4 columns and the edit | Pass |
| TC-PER-04 | Deleting a saved table cleans up | Delete removes the record, its scoped column layout and its cell overrides; the demo becomes current, Tables shows 0, and a reload still shows the demo | Pass |
| TC-PER-05 | Demo remains editable | A demo purchase-cost edit still marks the cell dirty and undo restores the value after the persistence changes | Pass |
| TC-PER-06 | A new saved table starts clean | With search, sort, filter and 25/page set on table `alpha`, importing `beta` opens with empty search, no sort, no filter and 50/page | Pass |
| TC-PER-07 | Each table restores its own view | Reopening `alpha` restores search `Widget 1`, Qty descending, Status `Active` (6 rows) and 25/page; reopening `beta` is still clean | Pass |
| TC-PER-08 | Views survive reload and delete cleans them | Reloading on `beta` keeps it clean while `alpha` still restores its view; deleting both removes their scoped view keys but leaves the demo's global view | Pass |

## 9. Schema, calculations, grouping and re-import (automated, this pass)

| File | IDs | Coverage |
| --- | --- | --- |
| `src/table/compute/expression.test.ts` | TC-EXP-01..08 | precedence, refs/labels, unary, divide-by-zero, function set, syntax errors, fill without mutation, caller resolver |
| `src/table/import/xlsx.test.ts` | TC-XLSX-01..06 | cell refs, entities, shared/rich strings, sparse rows, sheet list/rels, stored zip read end to end |
| `src/table/import/refreshTable.test.ts` | TC-REF-01..08 | update/add/keep/unchanged stats, changed-cell list with before/after values, optional new columns, blank rows, remembered mapping, missing data, repeated file keys, key values shared by several rows |
| `src/table/state/editHistory.test.ts` | TC-EDT-12..17 | refresh resets overrides as one undoable step; a reset with no overrides is a no-op; structural changes share the log, drags coalesce, table cleanup prunes scoped entries |
| `src/table/storage/snapshot.test.ts` | TC-SNAP-01..05 | id cloning with children, override remap, full JSON round-trip, invalid backups, unique ids |
| `src/table/state/columnState.test.ts` | TC-COL-15/16 | schema overrides + calculated columns, per-table persistence of calculations and rules |
| `src/table/state/viewState.test.ts` | TC-VIEW-06/07 | grouping round-trip/v3 migration, named views isolation and malformed entries |
| `src/table/derive.test.ts` | TC-DER-07 | numeric and contains rules |

## 10. Browser checks (this pass)

All at 1440 × 900 against the dev server, with clean localStorage and IndexedDB.

| ID | Case | Result |
| --- | --- | --- |
| TC-NEW-01 | CSV import preview shows inferred types and a clean data-quality report | Pass |
| TC-NEW-02 | Create table from the import | Pass (title `stock`, 3 rows, 3 columns) |
| TC-NEW-03 | Add calculated column `Price * Qty` as currency | Pass (Line total: $20 / $60 / $20) |
| TC-NEW-04 | Group by Qty | Pass (groups 2, 3, 1; group rows keep the expand control) |
| TC-NEW-05 | Highlight rule Price > 15 red | Pass (2 tinted cells, badge 1) |
| TC-NEW-06 | Save and apply a named view | Pass (search `B` cleared on apply; group and calculated column retained) |
| TC-NEW-07 | Refresh saved table from a new CSV | Pass (1 updated, 1 added, 2 kept, 1 edited cell refreshed; calculated column, rule, group and view retained) |
| TC-NEW-08 | Grouped totals count leaves once | Pass (Price $144, Qty 13, Line total $313) |
| TC-NEW-09 | Duplicate a saved table | Pass (`stock copy`, 4 rows; calculated column and rules copied, view fresh) |
| TC-NEW-10 | Restore a JSON backup | Pass (renamed table opened, row id remapped, saved edit restored and marked dirty) |
| TC-NEW-11 | Edit column schema: rename Price and set currency | Pass (`Unit price`, `$ 99.00`, formatted total) |
| TC-NEW-12 | Reload after schema + view + rule changes | Pass (label/type, calculated column, grouping, rules and saved view all restored) |
| TC-NEW-13 | Import `.xlsx` with a title row and choose header row 2 | Pass (sheet read, header selector, 2 columns × 1 row) |
| TC-NEW-14 | Import a deflate-compressed `.xlsx` | Pass (`Name`/`Qty`, 1 row, `Widget`/`7`; DecompressionStream branch) |
| TC-NEW-15 | Phone cards at 390 px with grouping and a highlight rule | Pass (2 group headers `Group`, 8 `Product`, 25 `Variant` cards; Price < 21 field tinted rose; group header compact, cards 322–345 px, no horizontal overflow) |
| TC-NEW-16 | Phone cards grouped by a numeric column | Pass (group title shows the value, e.g. `1`, instead of the raw group id) |
| TC-NEW-17 | Refresh where an edited cell also changed, choosing "Keep my edits" | Pass (panel reads `A-1 · price: you set 15, file says 12`; the edit stayed on top and the cell kept the edited value; panel fits at 1440 px and 390 px) |
| TC-NEW-18 | Same refresh choosing the file's values, then Ctrl+Z | Pass (cell showed the file's value and the override was dropped; Ctrl+Z restored the edit and the totals returned to 73). Found and fixed: cells kept showing the cached TanStack accessor value after an undo, so `TableRow`/`MobileCardList` now read the override directly |
| TC-NEW-19 | Refresh from a file that repeats a key, with the edited cell among them | Pass (warning `1 repeated key in the file (A-1). The last row with a key wins.`, one conflict line showing the file's final value, data-quality summary now visible in refresh mode) |
| TC-NEW-20 | Update current rows from a file with a text value in a numeric column | Pass (`1 cell changes across 2 matched rows · 1 value skipped (not valid for their column)`) |
| TC-NEW-21 | Refresh a saved table whose own rows share a key value | Pass (table imported from `SKU,Name,Price` with `A-1` twice; refresh dialog warned `1 key value matches more than one row in this table (A-1). Only the last matching row is updated; check the key column.` at 1440 px and 390 px, no overflow) |
| TC-NEW-22 | Structural undo: hide a column, then Ctrl+Z / Ctrl+Shift+Z | Pass (Columns panel `Show Size` off → toolbar `22 of 23 columns · 4 pinned`; Ctrl+Z restored `23 of 23 columns · 5 pinned`, checkbox re-checked, toast `Undid “Column layout” · Ctrl+Shift+Z to redo.`; Ctrl+Shift+Z hid it again with `Redid “Column layout”.`) |
| TC-NEW-23 | Reset columns clears layout and view, then Ctrl+Z restores both | Pass (with search `Cotton`, comfortable density, group by Styles and `Show Size` off → `Reset`: search blank, compact density, no grouping, `23 of 23 columns`; Ctrl+Z restored the search, density, grouping and the hidden column, toast `Undid “Reset columns” · Ctrl+Shift+Z to redo.`; Ctrl+Shift+Z cleared them again with `Redid “Reset columns”.`) |
| TC-NEW-24 | Add row, then undo/redo | Pass (saved 3-row table gains a leading select column; `+ Row` → `4 rows`, toast `Added a blank row · Ctrl+Z to undo.`; Ctrl+Z → `3 rows`; Ctrl+Shift+Z → `4 rows` with `Redid “Add row”.`; Ctrl+Z → `3 rows`) |
| TC-NEW-25 | Duplicate and delete rows with the new selection column | Pass (select `A-1` → `Duplicate` → `4 rows` with `A-1` twice, toast `Duplicated a row · Ctrl+Z to undo.`; Ctrl+Z → `3 rows`; `Delete` asks `Delete 1 row?` → `2 rows`; Ctrl+Z → `3 rows` with `Undid “Delete row”`. Footer totals were scoped to the 1-row selection (Σ 10) and read Σ 60 after clearing it) |
| TC-NEW-26 | Row edits persist | Pass (`+ Row` → `4 rows`, reload reopens the saved table with the blank fourth row and totals unchanged) |
| TC-NEW-27 | Duplicate and delete several selected rows | Pass (`rows.csv` with 4 rows; Shift-select `A-1` + `A-2` → `2 selected`; `Duplicate` → `6 rows`, toast `Duplicated 2 rows · Ctrl+Z to undo.`; Ctrl+Z → `4 rows` with `Undid “Duplicate 2 rows”`; `Delete` → `Delete 2 rows?` → `2 rows`; Ctrl+Z → `4 rows` with `Undid “Delete 2 rows”`) |
| TC-NEW-28 | Row actions on phone cards at 390 px | Pass (4 cards with `Select A-1`…`Select A-4`; Shift-select two → `2 selected`; `Duplicate` → 6 cards, undo → 4; `Delete` → `Delete 2 rows?` → 2 cards, undo → 4; page had no horizontal overflow) |
| TC-NEW-29 | Grouping stops when its column is hidden or a view restores it hidden | Pass (group by `Name` → 11 grid rows incl. 4 group headers; untick `Show Name` in Columns while grouped → `Group rows by` resets to `None`, 7 rows, `4 of 5 columns`, toast `Grouping cleared: the group column is no longer visible.`; apply saved view `By name` while `Name` is hidden → still `None`, same toast, grouping not restored) |
| TC-NEW-30 | Editing contract: invalid keeps the editor, Tab/Enter commit and move, Escape reverts | Pass (Enter on `Qty` row 1 → `99` committed and the editor reopened on row 2 with its value, focus in the input; `Tab` in that editor committed and opened `Multiple (x)` in the same row, skipping the read-only colour cell; `Escape` after typing `55` closed the editor with the cell unchanged at `1`; clearing the value and pressing Enter left the editor open with `aria-invalid=true` and the `Enter a number` message painted above the next row; ArrowRight inside the editor kept the grid's active cell on `rwMultiple`) |

## 12. Screen-reader support (this pass)

Automated: `src/table/a11y/announce.test.ts`. Browser cases ran on the dev server
in Chromium; announcement text was read from the table's live regions after each
action (the live regions are the same elements a screen reader reads).

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-A11Y-01 | Polite message | Written into the polite region after the repeat gap | Pass |
| TC-A11Y-02 | Assertive message | Routed to the assertive region only | Pass |
| TC-A11Y-03 | Repeated message | An identical message is spoken again (region cleared first) | Pass |
| TC-A11Y-04 | Empty/unregistered | Blank messages ignored; no region is a no-op, not a crash | Pass |
| TC-A11Y-05 | First and multi-sort wording | "Sorted by Price $, ascending." / "… , sort 2 of 2." | Pass |
| TC-A11Y-06 | Direction flip and removal | "Sorted by Price $, descending." / "Sorting removed from Price $." | Pass |
| TC-A11Y-07 | Unchanged state | No announcement | Pass |
| TC-A11Y-08 | Column width wording | Rounded pixel width | Pass |
| TC-A11Y-09 | Commit wording | Currency formatted, row label included, unchanged value called out | Pass |
| TC-A11Y-10 | Cancel wording | "Edit cancelled. Price $ unchanged." | Pass |
| TC-A11Y-11 | Value/row naming | Percent formatting, `blank`, `style · size` labels, id fallback | Pass |
| TC-A11Y-12 | Row height wording | "Row height 60 pixels." | Pass |
| TC-A11Y-13 | Sort announcement in the app | Clicking Qty: "Sorted by Qty, descending."; shift-clicking Price: "Sorted by Price $, descending, sort 2 of 2."; both `aria-sort` states correct | Pass |
| TC-A11Y-14 | Column resize announcement | ArrowRight on the handle: 92 → 100 px, "Price $ column 100 pixels wide."; pointer drag announces once at pointerup (62 → 88 px) | Pass |
| TC-A11Y-15 | Row height announcement | ArrowDown: 56 → 60, "Row height 60 pixels." | Pass |
| TC-A11Y-16 | Commit announcement | Editing Qty to 23: "Qty for Cotton blend · 16 oz set to 23." | Pass |
| TC-A11Y-17 | Cancel and focus restore | Escape closes the editor, "Edit cancelled. Qty unchanged.", focus returns to the grid and `aria-activedescendant` is the edited cell | Pass |
| TC-A11Y-18 | Invalid input | Empty number keeps the editor open and focused, `role="alert"` message "Enter a number" linked with `aria-describedby` | Pass |
| TC-A11Y-19 | Live regions exposed | Polite (`status`) and assertive (`alert`) regions are 1 px visually hidden but rendered, `aria-atomic="true"` | Pass |
| TC-A11Y-20 | Grid instructions | `aria-describedby="dt-grid-help"` resolves to the keyboard-help text | Pass |
| TC-A11Y-21 | Commit-and-move focus | Enter opens the next row's editor with focus in it and `aria-activedescendant` advanced | Pass |
| TC-A11Y-22 | NVDA / VoiceOver pass | A real screen-reader session over navigation, announcements and focus order | Not run — no screen reader on this machine |

## 11. Performance budget (measured, earlier pass)

Instrument: `window.__tablePerf`, the React Profiler probe in
`src/perf/tableProfiler.tsx`. Dev build, Chromium, `/?rows=10000`, 23 columns,
50 rows per page. Timings are React render + commit work (not layout or paint).

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-PERF-01 | Scroll commit cost before the pass | Median 25.2 ms, p95 30.4 ms per scroll-driven commit | Baseline |
| TC-PERF-02 | Scroll commit cost after extracting `VirtualBody` | Median 5.1 ms, p95 7.8 ms; frames no longer re-render toolbar/header/footer | Pass |
| TC-PERF-03 | Cell edit commit cost before | Largest commit 122 ms (row model rebuilt for the whole dataset per edit) | Baseline |
| TC-PERF-04 | Cell edit commit cost after | Largest commit 22–27 ms at 10k rows | Pass, still above the 16 ms budget at 10k rows |
| TC-PERF-05 | Edit while sorted | Editing Qty to 999 under a descending sort moves the row to the first row | Pass |
| TC-PERF-06 | Undo after edit | Footer total reverts (2454 → 2452) and the status names the undone step | Pass |
| TC-PERF-07 | Keyboard navigation scrolls into view | 30 × ArrowDown → `scrollTop` 1270 px, active cell inside the viewport | Pass |
| TC-PERF-08 | Mount cost vs dataset size | 248 ms at 10k rows, 67 ms at 206 variants — scales with the row model | Open (by design of client-side pagination) |
| TC-PERF-09 | Column virtualisation | Not added: 23 visible columns is below the ~40-column threshold | N/A |

Note: the preview tab used for these runs was backgrounded, where Chromium
suspends `requestAnimationFrame` and `scroll` events, so compositor frame rate
could not be sampled. Scroll frames were driven by dispatching `scroll` on the
grid, which reaches the same virtualiser → React render path.

## 13. Change log (this pass)

Automated coverage is in `src/table/state/auditLog.test.ts` (11 cases) and
`src/table/storage/snapshot.test.ts` (v1 compatibility + audit round trip).

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-AUD-01 | Cell edit | One entry with table, row id/label, column id/label, old → new, source `edit`, actor, timestamp | Pass |
| TC-AUD-02 | Undo and redo | Each recorded as its own entry with the values reversed | Pass |
| TC-AUD-03 | Bulk apply | One entry per changed cell, source `bulk`, all sharing the batch description | Pass |
| TC-AUD-04 | Table isolation and clear | Separate logs per table; clearing one leaves the other and removes its stored key | Pass |
| TC-AUD-05 | Reload | Entries persist through a module reload from the versioned key | Pass |
| TC-AUD-06 | Cap | Oldest entries fall off; exactly `AUDIT_CAP` (1,000) remain | Pass |
| TC-AUD-07 | Local name | Name is trimmed, stamped on new entries, blank resets to “Local user” | Pass |
| TC-AUD-08 | Duplicate / restore | Table id and row ids are remapped when copying a log | Pass |
| TC-AUD-09 | Stored payload | Malformed entries and `__proto__` row ids are dropped on load | Pass |
| TC-AUD-10 | CSV export | RFC 4180 quoting, “Before tracking” for untimed entries, source label included | Pass |
| TC-AUD-11 | Refresh reset | Entry records the dropped override → the refreshed file value | Pass |

Browser checks (Chromium, imported 3-row CSV, dev server):

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-AUD-B1 | Edit a price cell | Stored entry has row label “Cotton”, column “Price”, 10 → 11.5, source `edit`, actor “Local user”; badge shows the count | Pass |
| TC-AUD-B2 | Undo the edit | Value returns to 10 and a second entry (11.5 → 10, source `undo`) is stored | Pass |
| TC-AUD-B3 | Open Change log | Dialog lists newest first with time, who, row, column, old → new and source; all 9 source options present | Pass |
| TC-AUD-B4 | Per-row history | Selecting one row adds History; opening it filters the log and names the row in the summary | Pass |
| TC-AUD-B5 | Seed existing edits | Clearing the stored log and reloading creates one “Before tracking” entry (at 0, 10 → 13, source `baseline`) | Pass |
| TC-AUD-B6 | Duplicate a table | The copy gets its own log with table and row ids remapped to the new table | Pass |
| TC-AUD-B7 | Delete a table | Its change-log key is removed and the app returns to the demo | Pass |

Not covered in the browser pass: the Change log CSV download (unit-tested
formatter; the download itself needs a file grant) and the dialog’s Escape key and
focus order. Bulk logging is covered by TC-AUD-03; the bulk-adjust path itself was
broken at the time of that pass and is now covered by §14.

## 14. Global adjustments (this pass)

File: `src/table/core/adjustment.ts`, `src/table/core/adjustment.test.ts`

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-ADJ-01 | Rounding | Two decimals by default, five for multiplier-style columns | Pass |
| TC-ADJ-02 | Percent change | 10 → 9.5 at −5%, 19.99 → 21.49 at +7.5% | Pass |
| TC-ADJ-03 | Amount change | Adds and subtracts, rounded to the column precision | Pass |
| TC-ADJ-04 | Set | Writes the value regardless of the current cell, including empty cells | Pass |
| TC-ADJ-05 | Column precision | A multiplier column keeps five decimals | Pass |
| TC-ADJ-06 | Non-numeric cells | Relative ops skip null, empty and NaN instead of writing NaN | Pass |
| TC-ADJ-07 | Invalid values | Percent ≤ −100 and negative set are refused | Pass |
| TC-ADJ-08 | Validation messages | “enter a number”, percent floor and negative-set messages | Pass |
| TC-ADJ-09 | Default op | Currency/percent default to %, plain numbers to set | Pass |
| TC-ADJ-10 | Target columns | Only editable, visible, numeric columns; text, computed and read-only renderers excluded | Pass |
| TC-ADJ-11 | Batch description | “Price -5%”, “Price +2”, “Multiple = 1.15” | Pass |
| TC-ADJ-12 | Hidden columns | A hidden numeric column is not offered | Pass |

Browser checks (Chromium, dev server, a new 5-column CSV: SKU, Product, Price,
Qty, Cost):

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-ADJ-B1 | Open Adjust on an imported table | The bar lists Price, Qty and Cost only — the text columns are not adjustable | Pass |
| TC-ADJ-B2 | Apply Price −10% and Qty = 7 | 10/20/30 → 9/18/27, Qty 2/3/4 → 7, footer totals 54 / 21 / 24; six overrides stored | Pass |
| TC-ADJ-B3 | Change log entry | Six entries share the batch “Global adjustment: Price -10%, Qty = 7”, source `bulk` | Pass |
| TC-ADJ-B4 | Undo | Ctrl+Z restores all six cells in one step; toast names the adjustment | Pass |
| TC-ADJ-B5 | Empty apply | “Enter a value for at least one column”, no edit written | Pass |
| TC-ADJ-B6 | Invalid percent | −150 on Price shows “Price: a percent change must be above -100”; the value is left untouched | Pass |
| TC-ADJ-B7 | Selection scope | With one row selected the button reads “Apply to 1 row”, only that row's Cost 4 → 3, and the footer follows the selection | Pass |
| TC-ADJ-B8 | Demo bar | The demo offers its 10 editable numeric columns and excludes computed/read-only ones | Pass |

Not covered: the >50-row confirmation (native `window.confirm`, which the automated
session cannot answer); the threshold itself is unchanged from the earlier bar.

## 15. Data checks and the export gate (this pass)

File: `src/table/core/integrity.ts`, `src/table/core/integrity.test.ts`, plus the
column-state round trip (`TC-COL-17`) and the snapshot round trip (`TC-SNAP-03`).

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-INT-01 | Operators | `<`, `≤`, `>`, `≥`, `=` (with float tolerance) and `≠` | Pass |
| TC-INT-02 | Column comparison | Price 9 < Cost 11 is reported with both values in the message | Pass |
| TC-INT-03 | Failing side | A comparison that does not hold produces no issue | Pass |
| TC-INT-04 | Blank / non-numeric | Missing or text values are skipped, never flagged | Pass |
| TC-INT-05 | Fixed number | `Margin < 20` flags 12.5 and passes 25; severity comes from the rule | Pass |
| TC-INT-06 | Row order | Issues for one rule follow row order | Pass |
| TC-INT-07 | Duplicates | Every occurrence of a repeated key is reported, case and spacing ignored | Pass |
| TC-INT-08 | Clean unique column | Empty values and unique keys are not reported | Pass |
| TC-INT-09 | Summary | Errors, warnings, distinct rows and per-rule counts | Pass |
| TC-INT-10 | Rule text | `Price < Cost`, `Price ≥ 5`, `SKU unique` | Pass |
| TC-INT-11 | Value formatting | Two decimals of signal, trailing zeros dropped | Pass |
| TC-INT-12 | Stored rules | Valid rules load, severity defaults to error | Pass |
| TC-INT-13 | Invalid stored rules | Removed columns, self-comparison, bad operator and a missing target are dropped | Pass |
| TC-INT-14 | Column lists | Control columns excluded; comparisons limited to numeric types | Pass |
| TC-INT-15 | Persistence | Checks save/load per table; a rule for a removed column is dropped on load | Pass |

Browser checks (Chromium, dev server, imported 4-row CSV: SKU, Product, Price, Cost,
with one repeated SKU):

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-INT-B1 | Add `Price < Cost` (error) | Badge shows 2, panel lists A-2 and A-3 with values, two red row markers | Pass |
| TC-INT-B2 | Export CSV with errors | Gate appears: “Export paused: 2 data-check errors”, the rule row and count, focus on Back to table | Pass |
| TC-INT-B3 | Escape the gate | Dialog closes and no export runs | Pass |
| TC-INT-B4 | Warning severity | A duplicate-SKU warning reports 2 issues and an amber badge, and Export CSV does **not** gate | Pass |
| TC-INT-B5 | Reload | The check, badge and row markers come back from the table-scoped column state | Pass |
| TC-INT-B6 | Edited values | Editing Price 10 → 1 raises the badge 4 → 5 and adds a third red marker | Pass |
| TC-INT-B7 | Gate follows edits | The gate then reads “3 data-check errors” | Pass |
| TC-INT-B8 | Back to table | Closes the gate and leaves the table unchanged | Pass |

The CSV download itself was not captured (it needs a download grant), the phone-card
chip was not viewed at 390 px, and the >50-row confirmation path is unrelated here.

## 16. Reverting the change log (this pass)

Files: `src/table/core/revert.ts`, `src/table/core/revert.test.ts`,
`src/table/components/AuditLogDialog.tsx`, `src/table/state/auditLog.ts`.

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-REV-01 | Value equality | Blanks equal each other; numbers compare with a tolerance; string vs number differs | Pass |
| TC-REV-02 | Clean batch | Each entry becomes an edit current → recorded old value, with labels | Pass |
| TC-REV-03 | Already back | A cell holding the old value is counted, not re-edited | Pass |
| TC-REV-04 | Conflict | A cell changed again since is recorded as a conflict and still planned | Pass |
| TC-REV-05 | Float noise | 0.1 + 0.2 against 0.3 is not a conflict | Pass |
| TC-REV-06 | Missing targets | Entries whose row or column is gone are counted and skipped | Pass |
| TC-REV-07 | Read-only targets | Columns that are no longer editable are counted and skipped | Pass |
| TC-REV-08 | Mixed batch | Edits, unchanged, conflicts and missing are counted in one pass | Pass |
| TC-REV-09 | Empty batch | An empty plan with zero counts | Pass |
| TC-REV-10 | Batch key | Timestamp + label groups one append pass; repeated labels stay apart | Pass |
| TC-REV-11 | Batch eligibility | Timed labelled changes are revertible; single-cell and “Before tracking” entries are not | Pass |
| TC-REV-12 | Grouping | Batches group in log order with their entries | Pass |

Browser checks (Chromium, dev server, imported 3-row CSV, bulk `Price −10%` as one
batch, then a page reload to drop the undo stack):

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-REV-B1 | Reopen the log after reload | A batch header “Global adjustment: Price −10% · 3 changes” with an enabled **Revert batch** | Pass |
| TC-REV-B2 | Confirm summary | “Revert 3 cells from …?” with no conflict line, plus the note that the reversal is logged | Pass |
| TC-REV-B3 | Revert the batch | Prices return 9/18/27 → 10/20/30, footer 60, status “Reverted 3 cells.” | Pass |
| TC-REV-B4 | Logged reversal | Three new entries with source `Revert`, batch “Revert: Global adjustment: Price −10%”, 9 → 10 and so on; `Revert` appears in the source filter | Pass |
| TC-REV-B5 | Undo the reversal | Ctrl+Z restores 9/18/27 in one step | Pass |
| TC-REV-B6 | Drifted cell | After editing A-1 to 5, the same batch warns “1 cell was changed again since (e.g. A-1 · Price)” | Pass |
| TC-REV-B7 | Filtered batch | A search that hides part of the batch disables **Revert batch** with “Clear the search or source filter…” | Pass |
| TC-REV-B8 | Single change | Row **Revert** reads “Revert 1 cell from “Price on A-1””, applies, and repeating it shows “1 already shows the recorded value” with the button disabled | Pass |

Not covered: reverting below the 1,000-entry cap (old entries are no longer stored), a
batch containing rows deleted since (unit-tested only), and the phone layout of the log
dialog.

## 17. Change-log durability and provenance (this pass)

Automated coverage is in `src/table/state/auditLog.test.ts` (14 cases; 12–14 added here).
TC-AUD-06 also asserts that five displaced entries are parked and that the eviction
notice reports the count; TC-AUD-10's CSV header now ends `Batch,File,Key`.

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-AUD-12 | Import provenance | File, file key, target key, file rows and changed rows reach the entry, are trimmed, survive a reload, and describe as “spring prices.csv · matched SKU → SKU · 40 file rows · 1 row changed”; the CSV line carries the file and `SKU → SKU` | Pass |
| TC-AUD-13 | Cap archive | Two entries beyond the cap are parked in `variant-pricing-table.audit-overflow.v1:<tableId>`, survive a reload, and `clearAuditOverflow` removes them and the key | Pass |
| TC-AUD-14 | Malformed provenance | A stored entry whose provenance has a non-string file is dropped; a valid one is kept | Pass |

Browser checks (Chromium, imported 3-row CSV, dev server):

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-DUR-B1 | Import with a file name | Batch header “Import “import-provenance.csv” · 2 changes” with “import-provenance.csv · matched SKU → SKU · 2 file rows · 2 rows changed” beneath it | Pass |
| TC-DUR-B2 | Overwrite refresh | Batch “Refresh “refresh-provenance.csv”” with “… · 2 rows changed · 1 new column”; the log records the conflict it overwrote | Pass |
| TC-DUR-B3 | Reach the 1,000 cap | With 1,000 stored entries one edit moves the oldest to the archive: status “Change log full: 1 older change was moved to its archive — download it from Change log.”, header “1000 of 1000 changes kept · at the limit”, amber archive banner with **Download dropped** / **Discard**, and one overflow entry whose batch is the displaced seeded entry | Pass |

Not covered: the **Download dropped** file itself (a Blob download the browser session does
not capture; it uses the same unit-tested CSV formatter) and reaching 1,000 entries through
the UI — the stored log was seeded directly in `localStorage` for TC-DUR-B3.

## 18. Range selection, copy-out and the fill handle (this pass)

Automated coverage is in `src/table/core/selection.test.ts` (11 cases). The pure module owns
the rectangle maths, TSV serialisation and the fill plan; the grid only turns a plan into
`CellEdit`s.

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-SEL-01 | Rectangle from anchor → focus | A reversed anchor/focus pair normalises to row 1–4, column 2–6 | Pass |
| TC-SEL-02 | Single cell | One position is a 1×1 rectangle that contains only itself | Pass |
| TC-SEL-03 | Extend by axis | `down` grows `rowEnd`, `right` grows `columnEnd`, count 0 is unchanged | Pass |
| TC-SEL-04 | TSV shape | Cells joined by tabs, rows by newlines, nulls as empty, booleans as text | Pass |
| TC-SEL-05 | TSV quoting | Tabs, newlines and quotes inside a value are quoted and quotes doubled | Pass |
| TC-SEL-06 | Object values | Objects serialise as JSON (`{name,hex}` competitor-style values) | Pass |
| TC-SEL-07 | Series fill | 1,2,3 + 2 → 4,5; 10,20 + 3 → 30,40,50 | Pass |
| TC-SEL-08 | Repeat and lone number | Text repeats cyclically; a single number is copied, not incremented | Pass |
| TC-SEL-09 | Per-column fill | Each column continues its own series, so a mixed block fills column-wise | Pass |
| TC-SEL-10 | Fill right and float drift | Rows fill to the right from their own values; 0.1,0.2 → 0.3,0.4 | Pass |
| TC-SEL-11 | Empty plans | No source or zero count returns an empty plan | Pass |

Browser checks (Chromium, imported 4-row CSV `sku,price,qty`, dev server):

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-SEL-B1 | Shift+click a range | A-1 and A-2 `price` cells carry `dt-range`, and the fill handle sits on the focus cell's column | Pass |
| TC-SEL-B2 | Ctrl+C block copy | A 2×2 selection (sku+price, A-1/A-2) serialises to `A-1\t10\nA-2\t20`; the status line reports the copied block size | Pass |
| TC-SEL-B3 | Drag-fill down | Dragging the handle from `price` 10 to A-3 previews 20 and 30, then writes 10 into A-2/A-3 (both marked dirty), status “Filled 2 downward cells.”, footer sum follows, log batch “Fill down” with source `fill`; Ctrl+Z restores 20/30 | Pass |
| TC-SEL-B4 | Drag select + fill right | Dragging across three `price` cells selects 10/20/30 (`aria-rowindex` 5 handle), dragging right into `qty` previews 1/2/3 and writes 10/20/30, status “Filled 3 rightward cells.”; Ctrl+Z restores, Escape removes the range and handle | Pass |

Not covered in that pass: the OS clipboard (it had no clipboard permission, so `writeText` was
stubbed and the TSV captured in-page — TC-SMOKE-07 now reads the real clipboard), a physical
mouse drag (pointer events were dispatched at the target cells' coordinates — TC-SMOKE-04 now
drags the handle with a real mouse), the “already hold these values” message, and fill up/left
(not implemented).

## 19. Automated browser smoke suite (this pass)

File: `e2e/smoke.spec.ts`, config `playwright.config.ts`. Each test starts from an empty
browser profile and imports the 5-row fixture `e2e/fixtures/smoke.csv`
(`sku,name,price,qty` → `SKU-1…5`, `101/202/303/404/999`, `3/5/7/9/11`) unless it works on
the demo table. `npm run test:e2e` starts a Vite dev server on port 4173.

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-SMOKE-01 | Import a CSV | The 5-row file becomes the open table (“smoke”, “5 rows · 4 columns imported from CSV”), marked *Saved locally*, with `SKU-1`, `Alpha`, `101`, `Echo`, `999` rendered | Pass |
| TC-SMOKE-02 | Edit → undo | Double-click the `name` cell, type `Alpha X`, Enter commits and reopens the next editor; Escape closes it, Ctrl+Z restores `Alpha` | Pass |
| TC-SMOKE-03 | Paste from the clipboard | After a real clipboard write of `111\t4`, Ctrl+V on the `101` cell sets price 111 and qty 4 and removes 101 | Pass |
| TC-SMOKE-04 | Fill handle drag | Shift+click `101` → `404`, then a real mouse drag of the handle onto `999` writes 505, reports “Filled 1 downward cell.” and removes 999 | Pass |
| TC-SMOKE-05 | Refresh a saved table | “Refresh saved table” with `smoke-updated.csv` previews the diff and **Update table** replaces price 303 with 350 | Pass |
| TC-SMOKE-06 | Adjustments bar | `price` **± 10** applied to 5 rows gives 111/212/313/414/1009, status “Applied to 5 rows — Ctrl+Z to undo” | Pass |
| TC-SMOKE-07 | Copy-out with a real Ctrl+C | Shift+click a 2×2 range (`price`/`qty`, rows 1–2), press `Ctrl+C`: the status reports “Copied 2 rows × 2 columns as TSV.” and Chromium's clipboard reads back `101\t3\n202\t5` | Pass |

Not covered by the suite: grid keyboard navigation, column resize, pagination, the phone card
view, and the `window.confirm`/`window.prompt` paths. It runs Chromium only (Playwright's
headless shell), so there is no cross-browser or real-device coverage.

## 20. Per-cell refresh conflicts, protected columns and required fields (this pass)

Automated coverage: `src/table/import/refreshConflicts.test.ts` (6 cases),
`src/table/columns/editable.test.ts` (3), `src/table/core/validate.test.ts` (4),
`src/table/state/columnState.test.ts` TC-COL-18, and TC-EDN-06 in
`src/table/core/editNavigation.test.ts`.

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-CFL-01 | Conflict set | Only changed source cells that also carry an edit are conflicts, with your value and both sides | Pass |
| TC-CFL-02 | Inherited keys | A row id such as `constructor` is not mistaken for an override | Pass |
| TC-CFL-03 | Grouping | Conflicts group per row in file order | Pass |
| TC-CFL-04 | Keep default | A keep default drops nothing and counts every conflict as kept | Pass |
| TC-CFL-05 | Overwrite default | An overwrite default drops every conflict, preserving the pre-refresh value | Pass |
| TC-CFL-06 | Per-cell picks | Explicit picks beat the default both ways; counts and dropped cells follow | Pass |
| TC-GOV-01 | Unprotected column | Always writable, locked or not | Pass |
| TC-GOV-02 | Protected column | Writable only while unlocked | Pass |
| TC-GOV-03 | Read-only column | A calculated protected column stays unwritable even when unlocked | Pass |
| TC-GOV-04 | Required blank | Blank input fails for text and numeric rules with “This field is required” | Pass |
| TC-GOV-05 | Optional blank | Clearing an optional cell commits `null` | Pass |
| TC-GOV-06 | Parse and trim | Text is trimmed, numbers are parsed | Pass |
| TC-GOV-07 | Junk and range | Non-numeric and out-of-range input keep the editor open | Pass |
| TC-COL-18 | Persistence | `lock` and `req` survive the layout round trip, and dictionary defaults survive too | Pass |
| TC-COL-19 | Money resolution | A currency column takes the table's `currency`/`locale`; a per-column code wins; non-currency columns are untouched; an unusable stored code or locale falls back to `RWF`/`en-US` | Pass |

Browser checks (Playwright, Chromium, the 5-row `smoke.csv` fixture):

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-SMOKE-08 | Per-cell refresh conflict | Edit price 303 → 400, refresh from `smoke-updated.csv`: “1 edited cell also changed in this file”, “Keeping 1”; **File** on that cell flips it to “Keeping 0”; **Update table** shows 350 and the status “Refreshed “smoke” — replaced 1 of your edits · Ctrl+Z to undo.” | Pass |
| TC-SMOKE-09 | Protected and required | Mark `price` lock and `name` req in the Columns panel: the headers show a lock and an asterisk, double-clicking 303 reports “… is protected — use Unlock columns …” and opens no editor, **Unlock columns** lets 303 become 400, and a blank `Charlie` commit shows “This field is required” while Escape leaves `Charlie` | Pass |

Not covered: undoing a per-cell drop (it is the existing logged `Refresh` reset path, unit-tested
in `editHistory`), the phone-card lock path (same predicate, not driven at 390 px), Ctrl+D /
paste / fill on a locked protected column (each is gated by the same `isColumnWritable` check the
editor test exercises), and a refresh that writes under a protected column while it is locked
(deliberately still a source-data sync).

## 21. Row insertion, row templates and cross-table copy (this pass)

Automated coverage: `src/table/core/rowInsert.test.ts` (9 cases) and
`src/table/state/rowTemplates.test.ts` (6).

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-INS-01 | Insert above one row | The blank row lands directly before it and takes the next free `<tableId>-rN` id | Pass |
| TC-INS-02 | Insert below a multi-row selection | One blank row per selected row, after the last selected row | Pass |
| TC-INS-03 | Non-contiguous selection | Above uses the first selected index, below the last; every selected row adds one blank | Pass |
| TC-INS-04 | Ids not in the table | Rows unchanged, no inserted ids, index -1 | Pass |
| TC-INS-05 | Nested row ids | The next number counts children, so an inserted id cannot collide | Pass |
| TC-INS-06 | Template capture | One value per real column, blanks as `null`, calculated columns excluded | Pass |
| TC-INS-07 | Template insert | Template keys map onto the current schema; keys the table no longer has are ignored | Pass |
| TC-INS-08 | Cross-table transfer | Only target keys are copied, rows get the target's id prefix and numbering, matched/skipped are reported | Pass |
| TC-INS-10 | Shared template match | Stored keys that are current columns are matched; unknown keys and calculated columns are omitted | Pass |
| TC-INS-09 | No shared columns | Nothing matches, every source key is reported skipped, the new row is empty | Pass |
| TC-TPL-01 | Add a template | Name trimmed, newest first, supplied id/createdAt kept | Pass |
| TC-TPL-02 | Invalid adds | Blank names and duplicate ids are refused and the array is returned unchanged | Pass |
| TC-TPL-03 | Cap | Only the newest 20 templates are kept | Pass |
| TC-TPL-04 | Per-table storage | Save/load/clear round-trip, one table's templates never leak into another | Pass |
| TC-TPL-05 | Malformed payloads | Bad JSON, a wrong version and non-cell values are dropped; valid entries survive | Pass |
| TC-TPL-06 | Remove | The matching template is removed; a missing id returns the same array | Pass |
| TC-TPL-07 | Shared storage | A shared template loads for every table while a table list stays local; clearing one list leaves the other | Pass |
| TC-TPL-08 | Malformed shared payload | An empty shared template is dropped, not fatal | Pass |

Browser checks (Playwright, `e2e/smoke.spec.ts`, 5-row fixture):

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-ROW-B1 | Save a template, insert it, then insert a blank row above | Prompt names the template; inserting it grows the table to 6 rows with a second `Alpha`; Insert above on row 2 grows it to 7 and reports “Inserted a blank row above” | Pass |
| TC-ROW-B2 | Copy a row between tables | Importing a second 4-column table, selecting its changed `350` row and using Copy to table… appends it to `smoke` (6 rows, `350` and `101` present) and reports 1 row with 4 columns matched | Pass |

Not covered: the template/insert paths on the phone card view, copy into a table with
no shared columns through the UI, and undoing a cross-table copy (it has no undo).

## 22. Persisted undo stack per table (this pass)

Item 26. The in-memory stack holds up to 50 steps; each table also keeps its newest 20
cell-edit and refresh-reset steps in `variant-pricing-table.undo.v1:<tableId>`, validated on
read and size-guarded, and opening a table swaps in its stored stack instead of clearing the
one on screen.

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-EDT-18 | Undo after a reload | The edit still shows, undo restores the previous value and redo re-applies it | Pass |
| TC-EDT-19 | Per-table stack | Undo in one table touches only its rows; switching tables loads the other's stack | Pass |
| TC-EDT-20 | Stored cap | 25 recorded steps leave the newest 20 on disk, and exactly those 20 undo after a reload | Pass |
| TC-EDT-21 | Structural steps | A layout step is not stored; after a reload only the cell edit beneath it is undoable | Pass |
| TC-EDT-22 | Malformed stored stack | A wrong version, a structural entry and a non-cell value are dropped; the valid step survives | Pass |
| TC-EDT-23 | Table cleanup | Clearing a table's overrides removes its stored stack | Pass |
| TC-EDT-24 | Explicit clear | `clearUndoHistory` empties the stored copy and keeps committed values | Pass |
| TC-EDT-25 | Reset after a reload | A refresh reset reloads as one “Refresh edits” step that undo/redo reverses | Pass |

Browser check (Playwright, Chromium, 5-row fixture):

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-UNDO-B1 | Edit, reload, undo | “Alpha Lost” survives the reload; `Ctrl+Z` returns the cell to “Alpha” | Pass |

Not covered: redo after a reload (it starts empty by design), structural steps across a
reload, and the undo stack on the phone card view. A step larger than the 160 KB storage
budget is dropped from the stored copy rather than from memory.

## 23. Identity, append-only chain and sync outbox (this pass)

Item 27, client half. Identity is a provider seam; every log entry carries the identity id
and a SHA-256 position in a chain; a durable outbox queues entries only once a transport is
configured. No server exists, so nothing in this section makes a network request.

| File | ID | Case | Expected | Result |
| --- | --- | --- | --- | --- |
| `auditHash.test.ts` | TC-HASH-01 | Published vectors | `""`, `"abc"` and the quick-brown-fox string match the standard SHA-256 digests | Pass |
| `auditHash.test.ts` | TC-HASH-02 | UTF-8 and padding | Non-ASCII, emoji and the 55/56/64-byte padding boundaries match vectors from Node's crypto | Pass |
| `auditHash.test.ts` | TC-HASH-03 | Payload coverage | Every recorded field (identity, values, source, batch, provenance) changes the hashed text | Pass |
| `auditHash.test.ts` | TC-HASH-04 | Chaining | The previous hash is part of the result; genesis is 64 zeros | Pass |
| `identity.test.ts` | TC-IDN-01 | Default | Local id, `Local user`, unverified | Pass |
| `identity.test.ts` | TC-IDN-02 | Upgrade | The pre-identity display name is adopted once | Pass |
| `identity.test.ts` | TC-IDN-03 | Stamping | A new entry carries `actorId: local` and the local label | Pass |
| `identity.test.ts` | TC-IDN-04 | Session provider | Verified id/label replace the local name; a later local rename does not change it; detaching restores local | Pass |
| `identity.test.ts` | TC-IDN-05 | Broken provider | A throwing or empty provider falls back to the local identity instead of stamping a verified blank | Pass |
| `identity.test.ts` | TC-IDN-06 | Local label | Trimmed, capped at 80 characters, clearable | Pass |
| `identity.test.ts` | TC-IDN-07 | Opaque session id | `google-oauth2|1029384756` is kept verbatim and stamped on entries | Pass |
| `auditLog.test.ts` | TC-AUD-15 | Chain across a reload | Seq 1–2, each `prevHash` links, `verifyAuditChain` ok with the stored head | Pass |
| `auditLog.test.ts` | TC-AUD-16 | Edited entry | Verification fails with reason `hash` at the edited entry's id; the stored value is still shown | Pass |
| `auditLog.test.ts` | TC-AUD-17 | Removed entries | Dropping the newest fails on `head`; dropping a middle entry fails on `seq` at the following entry | Pass |
| `auditLog.test.ts` | TC-AUD-18 | Pre-chain payload | Version 1 entries load into a valid chain from genesis | Pass |
| `auditLog.test.ts` | TC-AUD-19 | Cap evictions | 1,003 appended entries leave 1,000 and a chain that still verifies (`dropped: 3`) | Pass |
| `auditLog.test.ts` | TC-AUD-20 | Duplicate table | The copy is re-sealed at genesis with its own hash and verifies | Pass |
| `auditLog.test.ts` | TC-AUD-21 | Seed entries | “Before tracking” entries stamped `Unknown`/`unknown`, not the current user, and still verify | Pass |
| `auditLog.test.ts` | TC-AUD-10 | CSV | Header gains `Who ID` and `Hash`; the exported hash is 64 hex characters | Pass |
| `outbox.test.ts` | TC-SYNC-01 | No transport | Nothing queued or stored; flush reports “No sync transport is configured.” | Pass |
| `outbox.test.ts` | TC-SYNC-02 | Queue and flush | Appended entries are queued and persisted (version 1); a fully accepting push empties the queue and stamps `lastSyncedAt` | Pass |
| `outbox.test.ts` | TC-SYNC-03 | Partial acceptance | Only the unaccepted entries stay queued | Pass |
| `outbox.test.ts` | TC-SYNC-04 | Failed push | The queue is kept and the error is recorded in memory and on disk | Pass |
| `outbox.test.ts` | TC-SYNC-05 | Reload | A queued entry is still pending after a fresh module load | Pass |
| `outbox.test.ts` | TC-SYNC-06 | Table cleanup | Clearing a table empties the queue and removes its stored key | Pass |
| `outbox.test.ts` | TC-SYNC-07 | Log cleanup | Clearing the change log drops its unsent entries so they cannot be uploaded later | Pass |

Not covered: no browser test drives a session provider or a live transport (there is no
server to talk to), the head is not anchored outside the browser, and a rewrite that
recomputes the whole chain is not detected.

## 24. Row-source query engine and manual pagination

Item 28. `src/table/core/rowSource.ts` filters, sorts and pages `TableRow[]` without
TanStack's model, behind the `RowSource` contract a server implements. The ungrouped view
runs on it; the grouped view stays on TanStack's models.

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-RS-01 | Text filter | Case-insensitive substring; blank cells never match | Pass |
| TC-RS-02 | Number range | Bounds inclusive; blanks and text excluded; min-only and max-only work | Pass |
| TC-RS-03 | Enum filter | Compares the cell's string form (so numeric columns work); an empty selection is a no-op | Pass |
| TC-RS-04 | Search | Reads values, tags, style notes, size text and competitor ASINs; control columns excluded | Pass |
| TC-RS-05 | Numeric sort | Ascending and descending; blanks last in both; the source array is not reordered | Pass |
| TC-RS-06 | Text sort | Natural order ("Item 2" before "Item 10"), case-insensitive, blanks last | Pass |
| TC-RS-07 | Multi-sort | Sorts apply in order and ties keep the dataset's own order | Pass |
| TC-RS-08 | Paging | `total`/`pageCount`, out-of-range pages clamp to the last page, page size 0 guarded, empty result is `pageCount: 0` | Pass |
| TC-RS-09 | State translation | Grid filters/sorts become typed filters; unknown columns and empty values are dropped; a reversed range is read as written | Pass |
| TC-RS-10 | Local source | `count()` and `page()` agree; both resolve | Pass |
| TC-RS-11 | Edited values | A value resolver applies committed edits to filters and sorts | Pass |
| TC-RS-12 | Descendant matching | With `matchesDescendants` a group is kept for a matching child (search and filter); without it the group is dropped | Pass |
| TC-RS-13 | Flat pipeline | One walk: collapsed shows parents only; open parents interleave their children at any depth (depth 1, 2…); a filter prunes children but not the parent it kept visible; the page slices the list while the whole visible list stays available | Pass |
| TC-RS-14 | Whole result vs page | `selectRows` returns every match in sorted order (blanks last), `queryRows` reports the same total and slices the page | Pass |
| TC-RS-15 | View groups | Groups bucket the rows the query kept, in first-seen order with `Blank` last; one group row per value with a stable id, `variantCount` and the column's own type; expanded shows group, then its rows; collapsed shows group rows only; no group column means no groups | Pass |
| TC-RS-16 | Grouped vs flat | A golden matrix of nine queries (search, range, enum, single and mixed sorts) returns the same rows in both views once the group lines are removed; each group's members are the query's own selected list; the price sum over both results is equal | Pass |

Measured on this machine with `window.__rowSourceBench` (23 generated columns, search plus
a range filter, two sorts, 50 rows per page) and `__tablePerf` on the real grid:

| Measurement | 10k rows | 50k rows | 100k rows |
| --- | --- | --- | --- |
| One page through the row source (median / p95) | 12.5 / 23.6 ms | not run | 143 / 161 ms |
| Mount before the switch | 212.6 ms | 1,089.3 ms | not run |
| Mount after the switch (flat view, manual pagination) | 65.2 ms | 131.5 ms | not run |

Browser checks after the switch (dev server, 50k rows): row count unchanged at 12,129;
Expand all gives 50,007 rows with `aria-level` 1/2, Collapse all returns to 12,122; sorting
by Price $ orders the rendered page descending; searching “cotton” gives 7,577 rows; the
pager reads “1–50 of 12122”; switching Group to Styles still renders grouped rows and back
to None restores the flat view. No console errors.

Not covered: the grouped view still builds TanStack's whole model (by design), so grouping a
six-figure table pays the old mount cost. The phone card layout was not re-checked by hand
after the switch. Three deliberate differences from TanStack (blank cells in a range filter,
stringified enum matching, blank placement in sorts) are now the behaviour on the flat path.

## 25. Phone action sheet, sheet dialogs and the phone pass

Item 30. The toolbar's action row, the dialogs and pagination at iPhone metrics, in
`e2e/phone.spec.ts` (Playwright `phone` project: iPhone 13 viewport, touch and DPR).

| ID | Case | Expected | Result |
| --- | --- | --- | --- |
| TC-PHONE-01 | Toolbar is a sheet | Closed: one “Actions” button, `Adjust` hidden, no page-level sideways scroll. Open: the sheet is full width and flush with the bottom edge, holding `Adjust`, `Import CSV` and `Columns`, with `Adjust` at least 44 px tall; Escape closes it and the controls go with it; the Columns panel opens as a bottom sheet, full width of the table shell and anchored low | Pass |
| TC-PHONE-02 | Sheet import and cards | The Import dialog is a bottom sheet (full width, flush with the bottom edge); creating a table from the 5-row fixture leaves cards (`list`, no `grid`); Next page is at least 44 px tall; `.dt-scroll` reports `overscroll-behavior: contain` on Chromium | Pass |
| TC-PHONE-03 | Grouped cards count rows once | The demo grouped from the Actions sheet shows group cards with no checkbox; the other cards each have one, and their count matches the totals label and the pager total | Pass |

With WebKit installed (`npx playwright install webkit`) the same spec runs on Safari's engine:
`PHONE_WEBKIT=1 npx playwright test --project=phone-webkit`. Both cases pass there too, except that
this WebKit build reports no `overscroll-behavior` support, so that one assertion is annotated
instead of asserted. The everyday suite stays Chromium-only; the project is opt-in.

Not covered: a real iOS Safari / Android Chrome device pass. The soft keyboard, rubber-band
scrolling, home-indicator insets, browser chrome and real finger gestures cannot be reproduced in
emulation, and the phone action sheet is a disclosure panel (no focus trap) rather than a modal.

## Known gaps

- Backup download (Blob URL) was not captured in the browser pass; restore was
  verified with a hand-built snapshot, and snapshot serialisation is unit-tested.
- The change log is browser-local and holds the newest 1,000 changes per table.
  Its “who” is a local display name unless a session identity provider is plugged
  in (none is configured here), the hash chain is tamper-evident rather than
  tamper-proof, and clearing a log is permanent — it is not on the undo stack.
- The unit test reads a stored (uncompressed) zip; the deflate/`DecompressionStream`
  branch was verified in the browser (TC-NEW-14) but has no unit fixture.
- Rename uses `window.prompt`, which the automated browser session cannot drive;
  duplicate, delete, backup and restore were exercised.
- CSV export downloads are unverified (a Blob download is not captured by the test
  browser). Clipboard read/write needs a permission grant: copy-out is now checked against
  Chromium's real clipboard (TC-SMOKE-07) and paste against a real clipboard write
  (TC-SMOKE-03).
- Range selection and the fill handle are desktop-grid features (the phone card view has
  neither); ranges reset on page, filter or sort changes, and a fill drag only extends down
  or right.
- Row actions (add, duplicate, delete) only work on saved imported tables; the
  built-in demo stays read-only. New row ids are appended as `<tableId>-rN` and
  rows are not renumbered after a delete, and only the newest 20 cell/reset undo steps
  survive a reload (layout and row-structure steps do not).
- Undo (Ctrl+Z / Ctrl+Shift+Z) covers cell edits, refresh resets and column
  layout changes (order, width, visibility, pin, group, schema, rules). View
  changes are not recorded one by one; `Reset columns`, which clears layout and
  view together, is a single entry that restores both. Row selection changes and
  table-level actions (create, delete, duplicate, rename, restore) are not
  undoable.
- Browser checks used two viewport sizes (1440 × 900 desktop and 390 × 844
  phone) in Chromium; there was no cross-browser or real-device testing.
- Screen-reader support is verified through the accessibility tree and the live
  regions' text, not by a real screen reader: NVDA and VoiceOver were not run
  here, so announcement timing and verbosity still need a manual session.
- On phones the toolbar remains a single horizontally scrolling strip.
- Grouping is cleared (with a status message) when its column is hidden, removed
  or restored hidden by a saved view; it is not re-enabled automatically when
  that column is shown again.
- Imported tables persist in IndexedDB and layouts/views in localStorage for
  this browser profile only. The JSON backup is the portable/export path; there
  is no cross-device sync.
- Refresh matches rows by a chosen key value (default `SKU`); it does not merge
  by multiple keys, and cells that fail numeric parsing are kept as text.
  Conflicts with your edits are reviewed per cell (TC-SMOKE-08), but repeated
  file keys and key values shared by several rows are only reported: the last
  match still wins rather than being rejected.
- Protected columns (`lock`) are a session unlock, not per-user permissions:
  anyone in this browser can unlock them. A file refresh still replaces the
  source values underneath a locked protected column, and an update import skips
  locked columns (the dialog says how many). Required fields (`req`) are checked
  when a cell is edited; imports and exports do not refuse blank required cells.
