# Research: the commercial data grid market (12 Dec 2026)

Source: research agent, web search. Reddit was blocked, so there are no Reddit quotes. Items marked unverified are reported, not confirmed.

## Pricing
| Vendor | Price | Recent changes |
|---|---|---|
| AG Grid | Community is MIT. Enterprise $999 per developer, perpetual, with 1 year of updates. Bundle $1,498 (sources conflict: $1,598 / $1,198). Every front-end developer needs a licence; customer-facing use goes through sales. | Launched AG Studio (subscription analytics) in 2026; merged with Bryntum in Nov 2025 |
| MUI X | Pro $299, Premium $599 per developer per year | Moved to per-application licensing in Apr 2026 |
| Handsontable | Quote only, priced by end users | Moved from per-developer to per-end-user around Nov 2026 (unverified) |
| Syncfusion | Grid SDK $959 per developer per year; free under $1M revenue and ≤5 developers | Grid sold on its own since 2026 |
| DevExtreme | $899.99 per developer per year | |
| KendoReact | $649 / $749 / $1,199 per developer | |
| Glide Data Grid | MIT; last release Feb 2024 | Releases stalled |
| TanStack Table | MIT, headless, 28.8k GitHub stars, active | |

## Paid-only in AG Grid Enterprise
Row grouping and aggregation, pivoting, tree data, master/detail; set, multi and advanced filters; **range selection and fill handle**; clipboard; rich select; **BatchEdit**; the server-side row model; Excel and PDF export; formulas; find; notes; AI toolkit; side bar, tool panels, menus, status bar.
Our grid already has most of that list: range selection, fill handle, grouping, aggregation, value-list filters, tree data, Excel export, a server-side row source.

## Audit trail, revert, preview, import: nobody ships them
- AG Grid BatchEdit (Enterprise): pending cells shown, then commit or cancel all at once; one undo step; no per-cell revert. **It's the nearest feature, and a sign AG Grid is moving this way.**
- AG Grid undo: 10 steps; sorting, filtering or any data update clears it; no history or audit API.
- MUI undo: Premium only, 30 steps, discarded when filters, page or grouping change.
- Import: AG Grid has only a recipe using SheetJS, with no header mapping or checks.
- **No vendor found** with a lasting audit log, revert after commit, what-if preview, or conflict review on refresh.

## Developer complaints
- "Massive size of library, easily the biggest dependency in bundle." HN, Jan 2025 https://news.ycombinator.com/item?id=42792162
- "pretty elementary features like row grouping part of the enterprise version." https://news.ycombinator.com/item?id=42784540
- "The licence is pricey and the learning curve does not look quite easy." https://news.ycombinator.com/item?id=42782641
- "each local deployment would warrant a new license." Plotly forum, Dec 2024
- "upgrade is disaster!" GitHub #9910; licence-key problems in GitHub issues #7411, #7413, #16375 (Dec 2026)

## AG Grid's scale
- Bryntum (backed by Adelis Equity) took a majority stake in Nov 2025.
- Revenue around £23.8M in 2024 (+33%) with 37 staff (Endole, unverified); £17.9M in 2023. Says it has "hundreds of thousands of developers".

## New entrants, 2023–2026
Highcharts Grid Pro (Nov 2025); CoreUI Data Grid ($217 per developer, no grouping or tree data yet); Syncfusion's standalone grid; Ace Grid ($249 / $699); Simple Table (MIT). **All of them compete on price, size or framework coverage. None competes on data safety.**

Key URLs: ag-grid.com/license-pricing, ag-grid.com/react-data-grid/modules, ag-grid.com/react-data-grid/cell-editing-batch, ag-grid.com/react-data-grid/undo-redo-edits, mui.com/pricing, mui.com/blog/2026-MUI-X-price-changes, handsontable.com/pricing, syncfusion.com/sales/products, js.devexpress.com/Buy, telerik.com/kendo-react-ui/pricing, open.endole.co.uk/insight/company/07318192-ag-grid-ltd, coreui.io/compare/ag-grid-alternative
