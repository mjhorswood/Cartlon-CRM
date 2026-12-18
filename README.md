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

### Move-in and move-out checklists

These are built from Carlton's *"All centres new licensee checklist in and out"* sheet. Steps keep the sheet's numbers, and the templates live in `convex/lib/checklists.ts`.

- **Move in:** adding a licence for a new licensee starts the 18-step move-in checklist. Step 1 (agree terms) is ticked automatically.
- **Move out:** on the licence's *Move out* tab, choose *Licensee gives notice* and enter the notice date and leaving date to start the move-out checklist. If the licensee changes their mind (step 20), *Withdraw notice* removes it.

What happens automatically:

| What | How |
|---|---|
| Due dates | Each step is due a set number of days before or after the move-in date, or the notice or leaving date. Change the licence start date and open steps move with it. |
| Site-specific steps | Car parking and permits (14–15) apply only at sites with parking, and door signs via K & S (17) only where switched on, both under **Settings → Sites**. Other sites skip them automatically. |
| Order rules | A step can't be ticked until the steps it depends on are done. For example, no key handover or inventory (16) until the licence is signed (3) and the second check (12) is done. The second check waits for steps 1–11. |
| Keys warning | A red banner shows until the licence is signed. |
| Invoices | Deposit and fee invoices record *date issued* and *date paid*, and show *Awaiting payment* until paid. |
| Pre-filled emails | One click opens a ready-written email: WiFi set-up or cancellation to IT (Martin), adding or removing a licensee with the site's front-door entry contact (which includes the phone number from step 9), and the welcome / house-rules email to the licensee. |
| Notice check | When notice is given, the leaving date is checked against the licence's notice period and the result is noted on step 19. |
| Diary note | The "still leaving?" check (20) is due 2 weeks before the leaving date. The deposit assessment (22) is due within 7 days of vacating. |
| Dashboard | *Tasks due this week* lists overdue and upcoming steps across all licences. The licence table shows each open checklist's progress. |
| Finishing | Expiry reminders stop once notice is given. Completing the move-out checklist archives the licence. |

One step was added to the sheet: **Return deposit**, after Toby's assessment, with a date-paid field.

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
  sites.ts         list / create / update site settings
  settings.ts      IT contact & head office email
  checklists.ts    move-in / move-out checklists, notice, task updates
  lib/checklists.ts  checklist templates & rules (+ tests)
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
- **Who did what:** once log-in exists, record which member of staff ticked each step.
- **Sending emails from the app:** checklist emails currently open in the user's own email program (mailto links). They could be sent directly, and IT tickets raised automatically.
- **Email reminders:** reminders appear in the app only. Emails could go out through Resend (or similar) from a Convex action called by the daily check.
- CSV import of existing licences and CSV/Excel export.
- Rent reviews and break clauses, deposit amounts, and document uploads (signed licence PDFs) using Convex file storage.
