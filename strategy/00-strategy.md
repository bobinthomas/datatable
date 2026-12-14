# Strategy: from configurable grid to product (12 Dec 2026)

Goal: a profitable niche tool with meaningful ARR. Named rival: AG Grid.
Evidence: five research reports (`10`–`14` in this folder), a repo review, and one code probe.
Figures marked *unverified* come from aggregators or unchecked sources.

---

## 1. The answer in one paragraph

**Lead with the component: a React data grid built around data safety.** Its headline is
*refresh and reconcile*: re-import a supplier or ERP file over a table people have already
edited, and review each conflicting cell. Behind it sit undo, revert, what-if previews and an
audit trail. Keep the pricing workbench as the flagship demo, and test it with **distributors
and retailers who buy from many suppliers, using your own contacts**. Don't build it as a
Shopify app: that corner is already crowded with $5–20/month tools.

This **reverses my earlier recommendation**, which was to lead with the workbench. The research
below changed it.

---

## 2. What the evidence says

### The grid market has money in it, and nobody competes on data safety
- AG Grid: about **£23.8M revenue in 2024 (+33%) with 37 staff** *(unverified, Endole)*. Bryntum
  (backed by Adelis Equity) took a majority stake in Nov 2025. Enterprise costs **$999 per
  developer**.
- AG Grid charges for features **we already have**: range selection, fill handle, row grouping,
  aggregation, set filters, tree data, Excel export, a server-side row model.
- Every new entrant since 2023 (Highcharts Grid Pro, CoreUI, Syncfusion's standalone grid, Ace
  Grid, Simple Table) **competes on price, size or framework coverage. None competes on data safety.**
- No vendor ships a lasting audit log, revert after commit, a what-if preview of bulk edits, or
  conflict review on refresh. AG Grid's undo keeps 10 steps and is cleared by any sort or filter;
  MUI's is Premium-only and keeps 30.
- **The window is closing:** AG Grid has added **BatchEdit** (pending cells, then commit or
  cancel all; Enterprise only). That's the first step toward our niche.
- Developer complaints are about bundle size ("easily the biggest dependency"), basics like
  row grouping being paid, licence-key friction, and painful upgrades.

### Import is a paid category, and re-importing has no competitor
- Flatfile, OneSchema (*reported* $20–39k a year), Dromo ($599/month) and CSVBox ($16–165/month)
  all **stop once the file is submitted**. Grid vendors only offer do-it-yourself import recipes.
- **No vendor found** reconciles a re-imported file against rows people have since edited
  *(inferred from absence)*. That's the weekly ERP-export cycle, and our refresh conflict review
  already does it.

### Price-change pain is real, but the Shopify version is saturated
- The most frequent pain is **passing supplier cost changes through to prices**: "We manually check each invoice
  line against the cost in Shopify… price rises slip through" (UK retailer, ~100 suppliers,
  Nov 2026); "supplier drops an .xlsx mid-week, columns renamed again… leading-zero SKUs /
  barcodes are cooked" (Sep 2026).
- The failure people mention is **the undo**: "a revert only restored about a quarter of their
  store"; Hextom reviewers report "20+ days to restore".
- Timing: 91% of distributors raise prices when costs rise, with a **two-week lag** before the
  new price reaches customers (NAW-Baird 2Q26); 2027 input costs are expected to rise 6.4%.
- **But:** the Shopify path from supplier file to margin to price already has 8+ apps, mostly
  priced at $5–20/month and nearly all with zero reviews: 821Lab Price List Importer,
  MarginSentry, CostSentry, MarginPin, Sheetbreaker, SkuAlign, CostRift, Easy COGS. Several
  already do mapping, margin floors, approve-before-write and one-click undo of a whole sheet.
  The Shopify Community has more founders posting than merchants.
  → **A Shopify app would be one of a dozen, at a price that can't reach your ARR goal.**
- The open space is **above** that: distributors and retailers buying from many suppliers who run
  an ERP or point-of-sale system alongside their store, with **B2B price levels**, several people
  editing, and repeat files. That's where NetSuite users say "no indication that a price in a
  Price Level had changed" *(snippet)*.

### Keep these two signals separate
- **Costly** incidents (€23k, £17.7k): Amazon sellers who **typed a price wrong**. A different
  segment and a different job.
- **Frequent** pain: **retailers and distributors with many suppliers** handling cost files.
- **Weak evidence:** formal approvals and audit demand (SOX). These are hypotheses for the
  interviews, not things to build yet.

---

## 3. Why the component leads (and what would flip it)

| | Component (data-safety grid) | Workbench (distributors) |
|---|---|---|
| Competition | Open: no vendor positions on data safety | Shopify end crowded; distributor end open but sales-heavy |
| Distance from today's code | Packaging, docs, licensing | Server, roles, ERP and Shopify connectors, onboarding |
| Customers for ~$500k ARR | ~300–600 teams at ~$1–1.5k a year | ~40–80 at ~$6–12k a year |
| Selling | Self-serve; content and SEO | Calls, pilots, integrations |
| Risk | Developers may not pay for safety features | Heavy integration work and a long sales cycle for one person |

**What would flip it:** if 3 or more distributor or retailer interviews end in a paid pilot offer
while the developer landing page gets fewer than 100 signups, switch the lead to the
workbench, aimed at distributors, publishing via CSV and ERP export with Shopify as one target.

The two paths share one engine, so neither test wastes work. The workbench is the component's
best demo.

---

## 4. Positioning

**Component headline:** *The React data grid for data where mistakes cost money.*
1. **Refresh and reconcile.** Re-import this week's ERP or supplier file over edited data;
   review each conflicting cell; leading zeros and renamed columns handled. *(Lead with this:
   no competitor.)*
2. **Preview, then commit.** What-if bulk edits showing today → after → Δ.
3. **Undo that works.** Batch revert from the change log; undo survives a reload.
4. **In the box:** range selection, fill handle, grouping, aggregation, Excel export.

**Pricing (to test):** free MIT core (grid, sort, filter, edit, virtual scrolling). Pro about
$399–599 per developer per year (audit, revert, what-if, import and reconcile, range and
fill). App-wide or OEM $3–8k a year. Offer a flat team price, since per-developer licensing
is a known complaint.

### Don't say "tamper-evident" yet
The change log's hash chain is computed and stored **in the same browser** as the entries.
Anyone with devtools can rewrite entries and re-seal it. It catches accidental and naive
edits; it becomes evidence only once the chain's head is anchored on a server
(`src/table/sync/`). Until then say **"an append-only change log that detects edits"**.

---

## 5. Fix first: leading zeros are lost on import (confirmed)

`parseNumericValue('00123456')` returns `123456`, and `detectType` in
`src/table/import/tableFromCsv.ts` marks a column as a number when ≥90% of its samples parse.
So a barcode, EAN or zero-padded SKU column is imported as a **number, and its leading zeros
are lost**. This is exactly the buyer's complaint ("leading-zero SKUs / barcodes are cooked").

Fix: treat a column as an identifier (text) when values have leading zeros, are long digit
runs (≥8 digits, e.g. EAN/UPC), or the header looks like an identifier (SKU, barcode, EAN,
UPC, GTIN, code, part no). Report it in the import's list of guesses. Then it becomes a demo
moment: *"open that file in Excel and your barcodes break; open it here and they don't."*

---

## 6. Revised 90-day plan

### Weeks 1–2: test (and one fix)
- [ ] Fix the leading-zero import bug (§5), with unit and end-to-end tests.
- [ ] Remove `dev.log`, `dev-server.log` and `.dev.pid` from the repo; freeze new roadmap items.
- [ ] **Component test:** landing page + 60-second video (refresh-and-reconcile first) →
      Show HN, r/reactjs, TanStack Discord, plus one technical write-up.
- [ ] **Workbench test:** 10 interviews with distributors or retailers buying from many
      suppliers, **from your own contacts first** (the Shopify Community is full of founders).
      Script: `01-interview-kit.md`.

### Week 3: decide (thresholds in §3)

### Weeks 4–12, component path
- Extract `src/table/` into an npm package with a typed public API; storage adapters instead of
  hard-wired IndexedDB and localStorage; a theming API.
- Free/Pro split, plus a licence key with a watermark.
- Docs site with live examples; a "refresh and reconcile" guide; a "Migrating from AG Grid" guide.
- Launch: Product Hunt, Show HN, a comparison page.
- **Day 90:** published, 500+ GitHub stars, 10 paying teams.

### Weeks 4–12, workbench path (if it flips)
- Server (Supabase or Workers + D1), sign-in, workspaces; the chain's head anchored on the server.
- Supplier file profiles (saved mappings per supplier), SKU reconciliation, margin rules,
  B2B price levels.
- Publish: CSV / ERP export first; Shopify bulk API as one target (feasibility: `11-…`).
- Approvals **only if** interviews confirm them.
- **Day 90:** 2 paying pilots completing a full supplier-cost cycle.

### Every week
3+ conversations with users or prospects. One metric. No features without a user or a test result behind them.

---

## 7. Open risks
- AG Grid extends BatchEdit toward audit and revert → ship before it does; differentiate on refresh and reconcile.
- Developers don't pay for safety features → the landing test measures this before building.
- One-person bandwidth → do one path at a time after week 3.
- Reddit couldn't be searched; check r/shopify, r/reactjs and r/FulfillmentByAmazon by hand.

## Sources
Detailed notes with URLs: `10-research-csv-import.md`, `11-research-shopify-feasibility.md`,
`12-research-pricing-market.md`, `13-research-pain-evidence.md`, `14-research-grid-market.md`.
The supplier-cost Shopify apps came from the App Store: apps.shopify.com/821lab-price-updater,
/marginsentry, /costsentry, /marginpin-dev, /sheetbreaker, /price-review-readonly, /easy-cogs.
