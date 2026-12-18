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

### Interested parties

**Interested** in the top menu lists people enquiring about a room, before anything's agreed. Only a name is needed to start. You can add the contact details, the site, floor and room they want, the fee quoted, when they want to start and for how long, how they found Carlton, notes, and a **follow-up date**. The list is sorted by follow-up date. Follow-ups that are due are highlighted, and the dashboard shows how many there are.

- **✓ Agreed: create licence** opens a new licence filled in from the enquiry. The end date comes from the start date and the term. Saving it creates the licence, marks the enquiry as agreed (with a link to the licence) and starts the move-in checklist, with "Agree terms" already ticked.
- **Not proceeding** closes the enquiry, with an optional reason. It can be reopened later.
- The **Agreed** and **Not proceeding** tabs keep the history.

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

### Licence agreement: ready to issue?

The fields come from the standard *Licence agreement for the supply of office facilities* (Austen House draft, 2026). The licence's **Details** tab shows what's still missing, and checklist step 2 (*Issue licence*) can't be ticked until it's all filled in.

| Agreement wording | Where it comes from |
|---|---|
| Parties (1): licensor name, company no., registered office | Settings → Licensor details |
| Parties (2): licensee name, company no., registered office | Licence |
| *Building*: name, address, Land Registry title | Settings → Sites |
| *Property: Office xx* | Licence → room |
| *Licence Fee*: £x plus £y VAT per month, total £z | Licence fee (ex VAT) + "plus VAT" tick box, calculated |
| *2 months deposit of £* | Deposit (one-click "use 2 months") |
| *WIFI £35.00 + £7.00 VAT = £42.00* | WiFi package tick box |
| *Licence Fee Commencement Date* | Licence |
| *Licence Period* from … / clause 4.1(a) end | Start date / end date |
| Clause 4.1(c) eight weeks' notice | Notice period (weeks), default 8 |
| Clause 5.1(a) notices: attention of, email, backup email | Settings → Licensor details |
| Signature block: signed by or on behalf of | Licence → signed for the licensee by |

When notice is given, the earliest leaving date is the later of *notice + notice period* and the end date, because the agreement says notice can't shorten the agreed term.

Under **Admin → Sites**, *Add / complete Carlton's 4 sites* creates Austen House (AH), Chiltern House (CH), Dorney House (DH) and St Martin's House (SMH) with the checklist rules. *Fill blanks from the standard agreement* (under **Admin → Settings**) adds the licensor details. Neither button overwrites anything already entered.

One step was added to the sheet: **Return deposit**, after Toby's assessment, with a date-paid field.

## Getting started

```bash
npm install
npm run dev
```

The first `npm run dev` asks you to log in to Convex and create a project. It writes `VITE_CONVEX_URL` to `.env.local` and regenerates `convex/_generated`.

To sign in during development, add `CONVEX_SITE_URL` (the backend's HTTP actions address, e.g. `http://127.0.0.1:3221`) to `.env.local` so Vite forwards `/api/auth` to it, and set the dev backend's `SITE_URL` to `http://localhost:5173`.

Other scripts:

```bash
npm test          # unit tests for the date / reminder logic
npm run typecheck # typecheck frontend and Convex functions
npm run build     # production build of the frontend
```

## Deploying to a self-hosted Convex backend

### Quick way: `deploy.sh`

On the server, in the project folder:

1. Copy `.env.example` to `.env.local` and fill in `CONVEX_SELF_HOSTED_URL` and `CONVEX_SELF_HOSTED_ADMIN_KEY`.
2. Create `.env` with the two public addresses (the script asks for them if they're missing):
   ```
   VITE_CONVEX_URL=https://carlton-convex.example.com
   SITE_URL=https://crm.example.com
   ```
3. Run it, the first time with your email so it invites you as the first admin:
   ```bash
   ./deploy.sh --admin you@example.com
   ```

After that, `./deploy.sh` on its own pulls the latest code, runs the tests, deploys the backend, rebuilds the website container and checks it all answers. It's safe to run again: it never replaces the sign-in secret or signing key once they exist, and the starting data never overwrites anything. `./deploy.sh --help` lists the options.

The manual steps below are what the script does.

### Manual steps

Staff sign in with an email address and password. Accounts are by invitation only (see **Sign-in and security** below), and the auth settings must be in place **before** the first deploy, or the deploy fails on purpose.

Run these on any machine with Node 20+ that can reach the Convex server:

1. Set up the environment file. Copy `.env.example` to `.env.local` and fill it in. Get the admin key on the server with `docker compose exec backend ./generate_admin_key.sh`.
2. Set the two sign-in settings on the Convex backend (once). `SITE_URL` is the public address of the **website**, not of Convex:
   ```bash
   npx convex env set BETTER_AUTH_SECRET "$(openssl rand -hex 32)"
   ```
   ```bash
   npx convex env set SITE_URL https://crm.example.com
   ```
   And a placeholder for the signing key, which step 5 replaces (Convex won't deploy while it's unset):
   ```bash
   npx convex env set JWKS none
   ```
3. Install and deploy:
   ```bash
   npm install
   npm run deploy
   ```
   This pushes the schema, functions and the daily reminder cron to your Convex backend. It also builds the website into `dist/`, pointed at that backend.
4. Load the starting data (the four sites and the licensor details from the standard agreement). This is safe to run again because it never overwrites anything:
   ```bash
   npm run seed
   ```
5. Fix the sign-in signing key, so the backend never has to fetch it over the network, then deploy again so it's used:
   ```bash
   npx convex run auth:rotateKeys | npx convex env set JWKS
   ```
   ```bash
   npm run deploy
   ```
6. Run the website in Docker (see below).
7. Invite the first administrator. This only works while there are no users at all:
   ```bash
   npx convex run members:bootstrapInvite '{"email":"you@example.com"}'
   ```
   It prints a link. Open it, choose a name and a password of at least 12 characters, and you're in. Invite everyone else from **Users** in the app.

### Website container

The website is a static React app served by nginx in a container (`Dockerfile`, `docker-compose.yml`). People's browsers connect **directly** to the Convex backend for data, so the backend needs a public HTTPS address on your reverse proxy, and that address is built into the site.

Sign-in requests (`/api/auth/…`) go to the website's own address, and its nginx forwards them to the Convex backend's HTTP actions port (`127.0.0.1:3221`, set with `CONVEX_SITE_UPSTREAM`). That keeps the session cookie first-party and unreadable by scripts. The container uses the host's network for this but listens on `127.0.0.1` only.

1. Create `.env` next to `docker-compose.yml`:
   ```
   VITE_CONVEX_URL=https://carlton-convex.example.com
   WEB_PORT=3230
   # Optional: where the Convex HTTP actions port is on this server (default below)
   CONVEX_SITE_UPSTREAM=http://127.0.0.1:3221
   ```
2. Build and start it. It listens on `127.0.0.1:3230` only:
   ```bash
   docker compose up -d --build
   ```
3. Publish both through the reverse proxy. Convex uses WebSockets, so the upgrade headers matter:
   ```nginx
   # Website
   server {
     listen 443 ssl;
     server_name crm.example.com;
     location / {
       proxy_pass http://127.0.0.1:3230;
       proxy_set_header Host $host;
       # Needed: the sign-in rate limits work per visitor IP address
       proxy_set_header X-Forwarded-For $remote_addr;
       proxy_set_header X-Forwarded-Proto https;
     }
   }

   # Convex backend (Carlton instance on 3220)
   server {
     listen 443 ssl;
     server_name carlton-convex.example.com;
     location / {
       proxy_pass http://127.0.0.1:3220;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection "upgrade";
       proxy_set_header Host $host;
       proxy_read_timeout 3600s;
     }
   }
   ```
   In the Convex backend's own compose settings, set `CONVEX_CLOUD_ORIGIN` to that public URL, then restart it.

After code changes: `git pull`, `npm run deploy` (backend), then `docker compose up -d --build` (website). If the Convex URL changes, rebuild the website.

Re-run `npm run deploy` after every change. In the Convex dashboard (self-hosted: usually port 6791), the **Schedules → Crons** page should show the daily "licence reminders" job.

`npm run dev` also works against the self-hosted backend for development. Use a separate backend for testing if you can, because `dev` pushes code live.

## Sign-in and security

Modelled on the AYC InfoHub security brief, with two-factor sign-in left for later.

- **Sign-in:** email and password through Better Auth, running inside the Convex backend. Passwords must be 12–128 characters. Sessions last a day (refreshed while in use). Sign-in, sign-up and password changes are rate-limited per IP address.
- **Invitation only:** there's no open sign-up. An admin invites someone from **Admin → Users**, which makes a single-use link valid for 7 days. Only a hash of the link's token is stored, and the token sits after `#` in the link so it never reaches server logs. Unknown, used, cancelled and expired links all give the same answer.
- **One guard on every function:** every query and mutation checks the session, that it hasn't expired, and that the person is still a member, before doing anything. It fails closed: missing settings stop the deploy rather than running unprotected. The only functions open to signed-out visitors are "who am I" and "is this invite link valid".
- **Roles:**

  | Role | Can |
  |---|---|
  | Admin | everything, plus users, settings, site settings and the activity log |
  | Staff | add and edit licences, run checklists, dismiss reminders |
  | Read only | view everything, change nothing |

  Roles are checked on the server. Removing someone or changing their role takes effect immediately, and removing someone signs them out everywhere. The last admin can't be removed or demoted.
- **Activity log:** sign-ins, invites, role changes, removals and every change to licences, checklists, reminders, sites and settings are recorded with who did it and when. Admins see it under **Admin → Activity log**, and each site's page shows the changes made to it.
- **Website headers:** strict Content-Security-Policy (scripts only from the site itself, connections only to the site and its Convex backend), HSTS, no framing, no camera/microphone/location.
- **Forgotten passwords:** there's no email sending yet, so an admin removes the person and invites them again.
- **Not included yet:** two-factor sign-in (`REQUIRE_TWO_FACTOR` in `convex/access.ts` is where it switches on), email sending, and an IP allow-list.

`convex/security.test.ts` checks the guard: signed-out, expired, non-member and wrong-role callers are all refused, and invites, removals and role changes behave as described.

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
  App.tsx                     header, navigation and page routing
  lib/router.tsx              small path router (real page addresses)
  pages/DashboardPage.tsx     licences: stats, reminders, tasks, searchable table
  pages/InterestedPage.tsx    interested parties (enquiries) before a licence
  pages/AccountPage.tsx       your account, change password
  pages/admin/                admin section (admins only): overview, users,
                              sites list + a page per site, settings, activity log
  components/LicenceForm.tsx  create / edit modal
  components/LicenceTable.tsx
  components/RemindersPanel.tsx
```

## Not built yet / suggested next steps

- **Two-factor sign-in** (authenticator app), and password reset by email.
- **Who ticked each step** shown on the checklist itself (it's already in the activity log).
- **Sending emails from the app:** checklist emails currently open in the user's own email program (mailto links). They could be sent directly, and IT tickets raised automatically.
- **Email reminders:** reminders appear in the app only. Emails could go out through Resend (or similar) from a Convex action called by the daily check.
- CSV import of existing licences and CSV/Excel export.
- Rent reviews and break clauses, deposit amounts, and document uploads (signed licence PDFs) using Convex file storage.
