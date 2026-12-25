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

## What is not built yet

- The admin screens still talk to the Google Apps Script backend. The new logic is not wired into the admin panel or customer portal yet.
- No Supabase project is connected. The migration has only been run on a throwaway in-memory database.
- Hosted multi-studio mode (studio found by web address) needs the front end to call `studio_for_host` and a Supabase client.
- Sending messages (WhatsApp, email) is not automated; reminders produce the text and a `wa.me` link.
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
