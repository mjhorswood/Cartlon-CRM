# Carlton Enterprises CRM

Licence management for Carlton Enterprises: every licence (the contract with a client company for a room in one of the sites Carlton manages) along with reminders before each licence ends.

**Stack:** TypeScript, React (Vite) and [Convex](https://convex.dev) as the backend and database.

## What it does

- **Licences** store the company name, site/building, floor, room, rental (amount and how often it's charged), start and end dates, plus an optional contact name/email and notes.
- **Sites** (buildings) are stored once and picked from a list. You can add a new site straight from the licence form.
- **Statuses** are worked out from the dates: *Upcoming*, *Active*, *Expiring soon* (within 2 months) or *Expired*.
- **Reminders:** each licence has reminder offsets in days before its end date. The default is `60, 30, 7` (two months, one month and one week before). You can change them per licence.
  - A Convex cron job (`convex/crons.ts`) runs every morning and raises any reminders that are due. If a day is missed, it catches up the next time it runs.
  - Reminders are also checked straight after a licence is created or edited.
  - Changing a licence's end date (a renewal) replaces its open reminders, so the new date gets a fresh set.
  - Reminders show at the top of the dashboard until someone dismisses them.
- Licences can be **archived** rather than deleted.

## Getting started

```bash
npm install
npm run dev
```

The first `npm run dev` asks you to log in to Convex and create a project. It writes `VITE_CONVEX_URL` to `.env.local` and regenerates `convex/_generated`.

Other scripts:

```bash
npm test          # unit tests for the date / reminder logic
npm run typecheck # typecheck frontend and Convex functions
npm run build     # production build of the frontend
```

To deploy, run `npx convex deploy` for the backend, then host the `vite build` output on any static host (Vercel, Netlify, etc.).

## Project layout

```
convex/
  schema.ts        tables: sites, licences, reminders
  licences.ts      list / get / create / update / archive
  sites.ts         list / create
  reminders.ts     daily check, per-licence check, list open, dismiss
  crons.ts         daily reminder schedule (07:00 UTC)
  lib/dates.ts     pure date logic shared with the frontend (+ tests)
src/
  App.tsx                     dashboard: stats, reminders, searchable table
  components/LicenceForm.tsx  create / edit modal
  components/LicenceTable.tsx
  components/RemindersPanel.tsx
```

## Not built yet / suggested next steps

- **Log-in:** the app currently has no authentication. Add [Convex Auth](https://labs.convex.dev/auth) (or Clerk) before putting real client data in it.
- **Email reminders:** reminders appear in the app only. Emails could go out through Resend (or similar) from a Convex action called by the daily check.
- CSV import of existing licences and CSV/Excel export.
- Rent reviews and break clauses, deposit amounts, and document uploads (signed licence PDFs) using Convex file storage.
