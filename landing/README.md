# Landing page: component test

A static page (`public/index.html`) plus one Cloudflare Pages Function
(`functions/api/waitlist.js`) that stores early-access sign-ups in KV.
Live at https://ledgergrid.pages.dev (Pages project `ledgergrid`, deployed 2026-12-12).

## Before publishing
- [ ] Replace the working name **Ledgergrid** (title, meta tags, header, comparison
      table, footer), and check the name and domain are free.
- [ ] Re-check the AG Grid comparison against their current docs.
- [ ] Optional: add a "Try the live demo" link once the app build is deployed.

## Run locally
```bash
cd landing && npx wrangler pages dev public --kv WAITLIST
```
Open the printed URL and submit the form. Sign-ups go to a local KV store.

## Deploy (Cloudflare Pages)
`wrangler.toml` names the project, the output folder and the `WAITLIST` KV
binding (namespace `432b68eb416c4fcfb8bce1df36a8be64`), so no dashboard step is
needed. To publish a change:
```bash
cd landing && npx wrangler pages deploy --branch main --commit-dirty=true
```
Turn on Web Analytics for the project in the dashboard to count visitors (no cookies).

## Read sign-ups
```bash
cd landing
npx wrangler kv key list --binding WAITLIST --remote
npx wrangler kv key get "signup:someone@example.com" --binding WAITLIST --remote
```

## Measuring the test (14 days, see ../strategy/00-strategy.md)
Pass: 200+ sign-ups, and 10+ "What are you building?" answers naming an
internal or back-office editing tool. Tag each post's link with
`?utm_source=hn|reddit|discord&utm_campaign=launch` so sign-ups show their source.
