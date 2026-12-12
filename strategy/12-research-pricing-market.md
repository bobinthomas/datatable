# Research: the pricing software market (Dec 2026)

Source: research agent, web search. Items marked unverified come from aggregators or unchecked sources.

## Enterprise suites (have approval workflows; expensive; slow to set up)
- Pricefx: implementation $100k–1.5M; subscription $100k–3.5M a year (its own figures). Claims rollouts in as little as 3 months. Has price-list approval workflows.
- PROS: about 8 months to implement; Zilliant about 7 months (G2). Neither publishes prices. One study cites $812.7k over 3 years, but its source page is unclear (unverified).
- Vendavo: $75–200k a year, 4–8 months (low-quality source, unverified).
- Competera: mid-size to enterprise retail; quote only; claims integration in up to 8 weeks.

## Monitoring and repricing tools (driven by competitors' prices, not supplier costs)
- Prisync: $99 / $199 / $399 a month for 100 / 1k / 5k products (other listings conflict).
- Omnia Retail: from €399 (billing period not stated). **Has a "Price Approval Flow"**: changes over a threshold wait in a pending dashboard.
- Quicklizard, Wiser, Feedvisor, Minderest: quote only. Price2Spy: published tiers conflict. RepricerExpress: $64–949 a month (Amazon and eBay).

## Shopify bulk-edit apps (cheap; have undo; no approvals)
| App | Price | Rating |
|---|---|---|
| Hextom Bulk Product Edit | free to ~$50 a month, revert window 30–180 days | 4.9 / 1,235 |
| Matrixify | free to ~$200 a month | 4.9 / 1,980 |
| SparkLayer (B2B price lists) | free to $499+ a month | 4.8 / ~330 |
| Bulk Price Editor Pro | price not captured | 4.5 / 162 |
| PriceSafe, Editback | ~$9–20 a month, rollback / undo | 0 reviews (new) |

Complaints from pages filtered to low ratings:
- Hextom: "It's 20+ days to restore based on App issue that deleted variants" (Feb 2025); "found 29 items… only deleted 11" (Feb 2026)
- Matrixify: "Very hard to use" (May 2026); couldn't import products and variants from a supplier file (Nov 2025)
- Bulk Price Editor Pro: "makes mistakes"; scheduled changes deleted
**Pattern:** reliability at scale, restores that fail or are slow, and trouble mapping supplier files.

## Approvals, audit trails and revert
- Approvals: only Pricefx (enterprise) and Omnia (dynamic pricing). **No Shopify app or native Shopify feature was found for approving price changes.** Teams patch it together with n8n plus Slack, or by snapshotting rows before publishing.
- Tamper-evident (hash-chained) audit trail: none found anywhere.
- Some recent Shopify community threads may be other founders testing the same idea (the agent's inference).

## Timing: tariffs and cost increases
- Boston Fed (2025): importers planned to pass about two-thirds of tariff costs on within a year.
- Omnisend (Nov 2025): 39% of small US e-commerce businesses raised prices because of tariffs.
- NAW-Baird (2Q26): 91% of distributors raise prices when their cost of goods rises. Costs changed in 3 places that quarter while pricing changed once, with a typical **two-week lag** between a cost increase and the customer price update.
- Bain (2025, via MDM, not checked against the original): only 55% of B2B companies say their price increases keep up with costs.
- Distribution Strategy (Dec 2026): expects 6.4% input-cost and 5.1% selling-price increases in 2027.

## Agent judgment
- The gap: **repricing driven by supplier cost files, with approval.** Import a messy supplier file → map it to SKUs → apply a margin rule → show the impact → approve → publish → revert the batch.
- A price tier of about $150–600 a month, between the Shopify apps ($10–200) and the enterprise suites ($100k+).
- The tamper-evident trail is a selling point, not the core need. Buyers need "who approved what, and roll it back."
- Risks: Shopify undo features are cheap to copy; Omnia could move down-market; ERP publishing means many custom integrations (so start with Shopify plus CSV); possible competing founders.

Key URLs: pricefx.com/learning-center/how-much-does-pricing-software-cost, g2.com/compare/pros-vs-zilliant, capterra.com/p/153451/Prisync/pricing, help.omniaretail.com/price-approval-flow, apps.shopify.com/bulk-product-edit/reviews?ratings%5B%5D=1, apps.shopify.com/excel-export-import/reviews?rating=2, apps.shopify.com/pro-bulk-price-editor/reviews?rating=3, bostonfed.org/publications/current-policy-perspectives/2025/who-pays-for-tariffs, omnisend.com/blog/tariffs-2025, mdm.com/article/featured/featured-main/research-your-costs-changed-in-3-places-during-2q26-your-pricing-changed-once, distributionstrategy.com/2026/12/distributors-face-higher-supplier-prices-in-2027
