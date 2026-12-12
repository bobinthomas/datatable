# Research: pushing prices to Shopify (plus NetSuite and Business Central), Dec 2026

Source: research agent, checked against shopify.dev. Verdict: feasible. Use bulk operations to read and write, and expect last-write-wins conflicts.

## Shopify Admin GraphQL (api_version 2026-10)
- Read: `bulkOperationRunQuery` over products → variants { id sku price compareAtPrice inventoryItem { unitCost } }, returned as JSONL. Cost needs read_products or read_inventory, and on stores with staff permissions also the "View product costs" permission.
- Write: `productVariantsBulkUpdate(productId, variants[])` takes price, compareAtPrice and cost. One product per call, at most 250 variants.
- Bulk write: stagedUploadsCreate → upload a JSONL file (one line per product) → bulkOperationRunMutation → the `bulk_operations/finish` webhook. Not subject to normal rate limits; file ≤100 MB; must finish within 24 h; up to 5 at once per shop; errors come back per line.
- Rate limits (points per second restored): Standard 100, Advanced 200, Plus 1,000, Enterprise 2,000.
- Rough timing (unverified): 10k variants takes ~4–7 min synchronously on Standard, under 1 min on Plus; a bulk operation takes ~10–30 min.
- Markets and B2B: Catalog → PriceList (a percentage adjustment, plus fixed per-variant prices that override it). `priceListFixedPricesAdd` / `priceListFixedPricesDelete`, 250 per call. The screen must show a base price plus per-market overrides.

## Keeping in sync and conflicts
- Webhooks: products/update (includes prices), inventory_items/update (for cost; whether it fires on cost changes is unverified), bulk_operations/finish. No price-list webhook was found, so re-read on a schedule.
- Deduplicate on X-Shopify-Webhook-Id; treat webhooks as hints and reconcile with a scheduled bulk re-read. Our own writes echo back as webhooks.
- Last write wins (no optimistic locking found). Repricers, ERP connectors and Shopify Flow can overwrite our prices, and we can overwrite theirs.
  **Mitigation:** re-read just before publishing, compare against the snapshot taken at approval, and skip or flag variants that changed in between. This maps directly onto the existing refresh conflict review and audit trail. It's a selling point.

## App Store
- Shopify's billing is required (Shopify App Pricing, or the legacy Billing API).
- Revenue share: 0% on the first US$1M of lifetime App Store revenue, then 15%.
- Review requires OAuth with session tokens, App Bridge, an embedded app, minimal permission scopes, a screencast, the mandatory GDPR webhooks, and GraphQL only.
- "Built for Shopify" badge: 50+ paid installs, 5+ reviews; at the 75th percentile LCP ≤2.5 s, CLS ≤0.1, INP ≤200 ms; Polaris-style UI.
- Bulk mutations must be enabled for Dev Dashboard apps, and access lapses after 31 days without a bulk operation.
- Cloudflare Workers: stream-parse the JSONL results (128 MB memory limit); run long jobs on Queues, Workflows or Durable Objects. D1 is fine for snapshots and the audit log.

## ERPs
- NetSuite: the REST item pricing sublist (price level × currency × quantity); concurrency is limited per account (429); there's no bulk API, so it means queued calls or SuiteScript / CSV import. Difficulty: medium-high.
- Business Central: API v2.0 items expose unitPrice and unitCost; price-list lines may need a custom AL page. 6,000 requests per 5 minutes, 5 at once, $batch of up to 100. 50k updates is ≥500 batches, under an hour. Difficulty: medium.

Unverified: all timings, the review timeline, cost webhooks, the missing price-list webhook, the lack of locking, NetSuite's concurrency limit, BC price-list coverage.
Key URLs: shopify.dev/docs/api/admin-graphql/latest/mutations/productVariantsBulkUpdate, shopify.dev/docs/api/usage/bulk-operations/imports, shopify.dev/docs/apps/build/apis/graphql-admin/rate-limits, shopify.dev/docs/apps/build/markets/build-catalog, shopify.dev/docs/apps/launch/billing, shopify.dev/docs/apps/launch/distribution/revenue-share, shopify.dev/docs/apps/launch/built-for-shopify/requirements, learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/administration/operational-limits-online
