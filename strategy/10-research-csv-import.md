# Research: embeddable CSV import tools (Dec 2026)

Source: research agent, web search. Items marked unverified are reported, not confirmed.

## Pricing
- Flatfile (company renamed Obvious in 2025; the product kept the name): Portal free for 50 files a month, then $2 per file plus $2.50 per million rows (search snippet, page didn't render, unverified). Enterprise, data-migration focus.
- OneSchema: sales-gated; Starter caps uploads at 1,200 files a year. Reported ~$38.6k (according to its competitor Dromo) or ~$19.9k average (Cledara), both unverified. FileFeeds re-runs transforms on recurring files; it doesn't diff against existing rows.
- Dromo: Professional $599 a month for 250 imports, then $3 per import; Enterprise custom.
- CSVBox: free tier, then $16 / $39 / $82 / $165 a month (yearly billing). Indie developers and small businesses.
- Impler: MIT-licensed; cloud plans free / $35 / $75 a month (unverified).
- nuvo (now Ingestro): base fee plus usage, unpublished. Its review screen is built on Handsontable.
- UseCSV: free tier, then $49 / $199 / $499 a month (unverified).
- ImportCSV, HelloCSV: free or open source.

## Gap
- Importers stop at "submit"; their review grid is temporary. Grid vendors (AG Grid, Handsontable) document only do-it-yourself parsing.
- No embeddable importer was found with refresh plus per-cell conflict review against data the user has since edited. This is inferred from absence; not every vendor's docs were read.

## Developer sentiment (Hacker News)
- "their pricing is just out of whack for what it does": https://news.ycombinator.com/item?id=27131780
- "no indie/startup dev ever bought it" (self-hosted importer): same thread
- "Flatfile and OneSchema solve this but won't show pricing publicly"; one team rebuilt its importer several times over six months: https://news.ycombinator.com/item?id=45040323
- "the breakeven point on time would be years": https://news.ycombinator.com/item?id=41465735
- No usable Reddit threads found.

## Agent judgment
- A credible niche: refresh and reconciliation of repeated ERP exports has no direct competitor, but first-time import is a commodity (CSVBox, free open source).
- Price it as a developer licence against grid licences, not usage-based SaaS: ~$300–600 per developer per year as an add-on; ~$999–1,500 per year bundled with the grid; $3k–8k a year app-wide / OEM.
- Market it on refresh and reconciliation, not first import.

Source URLs: flatfile.com/pricing/portal, pricingsaas.com/companies/flatfile, oneschema.co/pricing, dromo.io/blog/hidden-cost-oneschema-pricing, cledara.com/marketplace/oneschema, docs.oneschema.co/docs/getting-started-filefeeds, dromo.io/pricing, csvbox.io/pricing, g2.com/products/impler/pricing, getnuvo.com/pricing, handsontable.com/customers/nuvo, saasworthy.com/product/usecsv/pricing
