# Interview kit: validation weeks 1–2

Goal: by the end of week 2, know whether pricing teams (workbench) or developers (component)
feel enough pain to pay. **Talk about their past, not our future.** No pitching until the last
5 minutes.

---

## A. Pricing-team interviews (workbench)

### Who to find (30 names → 10 calls)

- Titles: Pricing Manager/Analyst, Merchandiser, Category Manager, E-commerce Manager,
  Head of Trading, Commercial Manager, Ops Manager at a distributor/wholesaler.
- Companies: **distributors, wholesalers and retailers buying from 10–100 suppliers** who run
  an ERP or point-of-sale system (NetSuite, Business Central, Sage, Epicor, a POS) alongside any
  online store; 2k–50k SKUs with variants; B2B price levels a plus. **Not** Shopify-only small
  merchants: that corner already has 8+ supplier-cost apps at $5–20/month.
- Sources, in order: your own variant-pricing contacts → their referrals → LinkedIn search →
  NetSuite and Business Central communities. Avoid relying on the Shopify Community: it's full of
  founders running the same interviews.

### Outreach message (LinkedIn / email, < 90 words)

> Hi {name}, I'm building a tool for teams who update prices across thousands of variants,
> especially when supplier costs move. I'm not selling anything yet. I'm trying to learn how
> teams like yours handle it today. Would you give me 20 minutes this week or next? In
> return I'll share what I learn from ~10 teams about how they handle cost increases and
> price approvals.

Follow-up after 4 days, once: "Bumping this in case it got buried. Even 15 minutes helps."

### Script (20 min)

**Warm-up (2 min)**
1. What's your role, and how many products/variants do you look after?
2. Who else touches prices? (count people, roles)

**Last time it happened (10 min): dig for specifics, dates, numbers**
3. Walk me through the last time a supplier raised costs. What arrived, in what format?
   What did you do, step by step? How long did it take?
4. Where do prices live? (Excel, ERP, Shopify, PIM…) How do changes get from one to the other?
5. Who approves a price change? How? (email, Slack, meeting, nobody)
6. Tell me about the last time a wrong price went live. How did you find out?
   What did it cost? How did you fix it?
7. If someone asked "why is this SKU at £24.99 and who decided that?", how would you answer?

**Workarounds and spend (4 min)**
8. What tools or scripts have you tried for this? What do you pay? Why did you stop?
9. If you could wave a wand over this process, what would change first?

**Approval hypothesis (1 min).** Research found weak evidence for this; test it, don't assume it.
9b. Has a price change ever needed sign-off from someone else? What happened when it didn't get it?

**Demo, only now (3 min)**
Show: a supplier file with **renamed columns, SKUs that no longer exist and leading-zero
barcodes** → reconcile against your edited table (conflict review) → what-if "hold 35%
margin" → impact preview → apply → change log → revert the batch.
(Needs the leading-zero import fix first: see `00-strategy.md` §5.)
10. Where would this fit in your week? What's missing for you to use it on Monday?

**Close (1 min)**
11. If this existed in 2 months, would you pilot it? Would you pay ~$300/month for it?
12. Who else should I talk to?

### Score each call right after (fill the tracker)

| Signal | Strong | Weak |
|---|---|---|
| Frequency | Cost/price changes monthly or more | Once a year |
| Cost of failure | Named a £/$ loss or angry customer | "Never really happens" |
| Workaround effort | Hours per cycle, macros, multiple people | Five minutes in Shopify admin |
| Approval need | Someone must sign off | One person decides alone |
| Commitment | Asked "when?", offered pilot/payment, gave intros | "Interesting, send me info" |

**Pass:** 3+ of 10 show strong on Commitment plus at least two others.

---

## B. Developer test (component)

### Landing page copy

**Headline:** The React data grid for data where mistakes cost money.

**Sub:** Spreadsheet-grade editing with an audit trail, what-if previews, batch revert and a
real CSV/Excel import built in. Bring your own backend.

**Three blocks (lead with the one no competitor has):**
1. **Refresh and reconcile.** Re-import this week's ERP or supplier file over data your users
   already edited, and review each conflicting cell. Renamed columns, ERP number formats and
   leading-zero codes handled.
2. **Preview before you commit.** Bulk adjustments show today → after → Δ before anything
   changes.
3. **Undo that actually works.** An append-only change log that detects edits; revert any
   batch in one click, even after a reload. (Don't say "tamper-evident" until the chain's
   head is anchored on a server.)

**Comparison row:** range selection, fill handle, row grouping, aggregation, Excel export: in
the box, where AG Grid charges for Enterprise. Plus audit, what-if and import, which AG Grid
doesn't ship.

**CTA:** "Get early access". Email plus one question: *"What are you building with a grid?"*

### Where to post
- Show HN: "Show HN: A React data grid with an audit trail and what-if previews"
- r/reactjs (follow the self-promotion rules: lead with the technical write-up)
- TanStack Discord #showcase
- One technical post: "Building a tamper-evident audit log into a data grid"

### Pass criteria (14 days)
200+ signups, and 10+ answers naming an internal/back-office editing tool at a company.

---

## C. Tracker columns

`Name | Company | Segment | SKUs | Date | Frequency | Cost of failure | Workaround | Approval | Commitment | Best quote | Next step`
