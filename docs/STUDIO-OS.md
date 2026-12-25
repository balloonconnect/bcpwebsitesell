# Studio OS: selling version

This repo is the selling copy of the Balloon Connect Photography site. The original (`balloonconnect/bcpwebsite`) is untouched.
With no settings supplied, the site is identical to BCP's (all 20 pages compared against the original build).

## What exists in phase 1

| Area | Where | Notes |
| --- | --- | --- |
| Studio settings | `src/lib/studio/` | One settings object replaces the hard-coded BCP details. Set `NEXT_PUBLIC_STUDIO_CONFIG` (JSON) to change a studio. |
| Plans and limits | `src/lib/studio/plans.ts` | Starter, Studio, Pro, Trial, Own accounts. Feature switches, usage meter, grace period. Prices are proposals. |
| Setup wizard | `/setup` | Studio details, account checklist (Mail A, Mail B, Vercel, Supabase, Resend), copy-ready settings. |
| Database | `supabase/migrations/0001_studio_core.sql` | Studios, members and roles, orders, payments, expenses, invoices, favourites, audit log. Row level security, plan limits enforced in the database. |
| Feature logic | `src/lib/studio/features/` | Balance reminders, GST invoice and PDF, booking board, income vs expenses, staff roles, referrals, review requests, client favourites, backup and restore checks. |

All of the feature logic is covered by `npm run test:unit` (42 tests, including the SQL run on an in-memory Postgres).

## Phase 2: studio admin at /studio

Migration `0002_orders_payments_team.sql` moves orders, payments and the team into the database, with the rules enforced there (not only in the screens): one verified UTR per studio, no overpaying an order, bookings move one step forward at a time, plan limits, and the last owner cannot be removed.

`/studio` is the new admin app. Tabs: Bookings board, Payments (approve or reject proofs, record cash), Money (income against expenses), Reminders (balance and review requests as WhatsApp links), Invoices (GST invoice or receipt as PDF), Team (invite, remove), Plan and backup. Tabs a plan does not include show which plan unlocks them.

Open `/studio/?demo` to try it with sample data (`?demo=editor` or `?demo=frontdesk` for other roles). Demo data is in memory and nothing is saved. With `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` set, the same screens run on the real database, with email-code sign-in.

To start a studio on a new Supabase project: run `0001`, then `0002`, then fill in and run `supabase/seed-studio.sql`.

## What is not built yet

- No Supabase project is connected. Both migrations have only run on a throwaway in-memory Postgres, and the live API layer is only type-checked, so expect small fixes on the first real run.
- The old `/admin` panel and the customer payment portal still use the Google Apps Script backend. They are not yet moved to the new database functions.
- Hosted multi-studio mode (studio found by web address) needs the front end to call `studio_for_host`.
- Messages (WhatsApp, email) are not sent automatically; reminders give the text and a `wa.me` link.
- Restoring from a backup file is not automated; the file can be checked for validity.
- Prices, grace period, referral rewards and GST checks are proposals to confirm.
- Payments by card, e-sign contracts and a mobile app are later work.

## Two ways to run a studio

1. **Hosted plans:** one deployment, many studios, the studio is found by its web address. You hold the Vercel, Supabase and Resend accounts.
2. **Own accounts plan:** each studio has its own Vercel, Supabase and Resend accounts (Mail A), an admin login mail (Mail B), and a Vercel project that tracks this repo's `release` branch. Vercel Pro is required, because Hobby cannot add team members.

## Commands

```bash
npm run dev          # site
npm run test:unit    # logic and database tests
npm run test:e2e     # browser tests (needs Chrome; set CHROME_PATH)
```
