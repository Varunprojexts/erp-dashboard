# Shree Balaji Manpower & Projects — Business Operations & Project ERP

A full-stack, real (not mocked) Business Operations and Project ERP
dashboard for an Indian GST-registered manpower-supply and
project-contracting company. Every screen reads and writes real rows in
Postgres — there is no demo/fake-data mode. See `ARCHITECTURE.md` for the
full design rationale and database plan, and `docs/OPTIONAL_INTEGRATIONS.md`
for integrations that are deliberately not wired in yet.

## Tech stack

Next.js 15 (App Router) + TypeScript, Tailwind + shadcn/ui, Recharts,
Supabase (Postgres, Auth, Storage, Realtime), React Hook Form + Zod,
`pdf-lib` for PDFs, PapaParse for CSV, deployed to Cloudflare Workers via
the OpenNext Cloudflare adapter. No feature depends on a paid third-party
API. Full detail in `ARCHITECTURE.md`.

## Prerequisites

- Node.js ≥ 22.19 and npm
- A [Supabase](https://supabase.com) project (free tier is enough), **or**
  the [Supabase CLI](https://supabase.com/docs/guides/cli) if you'd rather
  run Supabase locally in Docker
- The [Cloudflare Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/)
  (installed as a dev dependency — `npx wrangler` works without a separate
  install) if you intend to deploy

## Two different "local database" setups — don't mix them up

This repo has two completely separate things that both involve a local
Postgres database. Confusing them is the most likely setup mistake:

1. **`scripts/run_migrations.sh` + `erp_dev` (SQL validation only).**
   This runs the raw migration files in `supabase/migrations/` against a
   bare local PostgreSQL server, after first loading `scripts/local_shim_*.sql`
   — small shims that fake just enough of Supabase's `auth`/`storage`
   schemas for the migrations to apply outside Supabase. It is useful for
   checking a new migration applies cleanly and for testing RLS policies
   and SQL functions directly with `psql`. **The Next.js app is never
   pointed at this database** — it has no real Supabase Auth, so
   `admin.auth.admin.createUser()` and normal login simply don't work
   against it. Treat it as a SQL linter with a real database behind it,
   not a way to run the app.
2. **A real Supabase project (cloud or `supabase start` locally in
   Docker).** This is what the Next.js app actually talks to in every
   environment — dev, staging, production. It has real Auth, real
   Storage, real Realtime. This is the path in "Setting up the database"
   below.

## Setting up the database

1. Create a Supabase project (supabase.com → New Project), or run
   `supabase start` locally if you have the CLI and Docker installed.
2. Apply the migrations in `supabase/migrations/`, in order (`0001_core.sql`
   through the highest-numbered file), using whichever tool you're
   comfortable with:
   - Supabase CLI: `supabase db push` (cloud project) or
     `supabase migration up` (local `supabase start`), pointed at this
     repo's `supabase/migrations` folder.
   - Or paste each file's contents into the Supabase Dashboard's SQL
     Editor, in numeric order, one at a time.
3. **Do not run `scripts/local_shim_*.sql` against a real Supabase
   project** — it recreates `auth`/`storage` objects Supabase already
   provides, and running it there will conflict with the real thing. Those
   shims exist only for `scripts/run_migrations.sh` (see above).
4. Optionally review `supabase/seed.sql` before deciding whether to run it.
   It inserts sample organizations/customers/projects/etc. so the app
   isn't empty on first login, but it inserts its demo rows directly into
   `auth.users` with **no password set** — those specific demo logins will
   not work against real Supabase Auth. Skip it, or only take the
   non-`auth.users` inserts, if you want a clean slate with real logins
   from the start (see "Creating the first user" below).

## Environment variables

Copy `.env.example` to `.env.local` and fill in the values from your
Supabase project's Settings → API page:

```bash
cp .env.example .env.local
```

`.env.example` documents what each variable is for and which ones are
secret. In short: `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_ANON_KEY` are public; `SUPABASE_SERVICE_ROLE_KEY`
must never be exposed to the browser or committed anywhere.

## Running locally

```bash
npm install
npm run dev
```

Then open `http://localhost:3000`.

Other useful scripts (all in `package.json`):

- `npm run lint` / `npm run typecheck` — static checks
- `npm run test` — Vitest unit tests; `npm run test:calc` runs the
  calculation tests directly with `tsx` if Vitest itself won't run in your
  environment
- `npm run db:migrate:local` — runs `scripts/run_migrations.sh` (the SQL
  validation path described above, not the app's real database)

## Creating the first user, then the other four

There are 5 internal users in v1, all full-access (see `ARCHITECTURE.md`
assumption #2 — the `role` column exists for future restriction but
nothing is role-gated yet). Bootstrapping looks like this:

1. **First user, via the Supabase Dashboard** (there's no sign-up page in
   the app on purpose — this is an internal tool, not a public product):
   Authentication → Users → Add User, enter their email and a password,
   and check "Auto Confirm User". A `profiles` row is created
   automatically for this first user only (see `fn_handle_new_auth_user`
   in `supabase/migrations/0020_security_and_permissions.sql`) — it defaults their role to
   `admin` and their organization to whichever organization was created
   first (either from `seed.sql` or one you insert into `organizations`
   yourself). Log in with that email/password at `/login`.
   Also turn off "Allow new users to sign up" in the Supabase
   Authentication settings: the app never needs it. Later users added from
   the Dashboard get no profile and so no access; use step 2 instead.
2. **The remaining four, from inside the app**: once logged in, go to
   **Settings → Users** and use "Add user" — enter their email, display
   name, role, and a temporary password (8+ characters), and share the
   password with them directly (there's no email delivery in this build;
   see `docs/OPTIONAL_INTEGRATIONS.md`'s Email section). This calls the
   `createUser` Server Action in `src/app/(app)/settings/actions.ts`,
   which uses the Supabase service-role key to create their `auth.users`
   row and their `profiles` row in the same organization, with the role
   you picked.

## Deployment (Cloudflare Workers)

The app deploys as a Cloudflare Worker via the OpenNext Cloudflare
adapter, chosen over Vercel because Vercel's free tier is non-commercial
use only (see `ARCHITECTURE.md` §1).

1. `npx wrangler login` (one-time, authorizes Wrangler against your
   Cloudflare account).
2. Set secrets — **never put these in `wrangler.toml`**, which is
   committed:
   ```bash
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
   npx wrangler secret put NEXT_PUBLIC_SUPABASE_ANON_KEY
   npx wrangler secret put NEXT_PUBLIC_SITE_URL
   ```
   (`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_APP_NAME` are already in
   `wrangler.toml`'s `[vars]` block since neither is sensitive — edit that
   file directly if your Supabase URL or company name differs.)
3. Deploy:
   ```bash
   npm run cf:deploy
   ```
   This runs `opennextjs-cloudflare build` then `... deploy`, which builds
   the Next.js app, adapts it for the Workers runtime, and pushes it via
   Wrangler. `npm run cf:preview` builds and runs the Workers build
   locally first if you want to sanity-check it before a real deploy.
4. Point your domain at the Worker (Cloudflare Dashboard → Workers →
   your worker → Triggers → Custom Domains), and update
   `NEXT_PUBLIC_SITE_URL` to match.

`compatibility_flags = ["nodejs_compat"]` is already set in
`wrangler.toml`, which is what lets Node built-ins like `Buffer` (used by
the PDF-generation routes in `src/app/api/pdf/*`) work on Workers without
any special edge-runtime code.

## Backup / restore

Supabase Cloud projects are backed up automatically (frequency depends on
plan); for a manual backup, Project Settings → Database → Backups, or
`supabase db dump` with the CLI. Because every important delete in this
app is a soft delete (`archived_at`, not `DELETE` — see `ARCHITECTURE.md`
§2.2), restoring from a recent backup should rarely be needed for
day-to-day mistakes; it's a whole-project disaster-recovery step.

## Troubleshooting

- **"This account does not have access" at login**: the user is deactivated,
  or has no `profiles` row. Add or reactivate them from Settings → Users.
  For the very first user, make sure at least one row exists in
  `organizations` before creating them, or no profile is created.
- **"Add user" in Settings fails**: confirm `SUPABASE_SERVICE_ROLE_KEY` is
  set correctly in your environment (it's required for that action — see
  `src/lib/supabase/admin.ts`) and that you're not accidentally pointed at
  the SQL-validation-only local database described above (it has no real
  Auth Admin API to call).
- **A migration fails partway through**: migrations are numbered and meant
  to be applied strictly in order; if one fails, fix the underlying issue
  and re-run from that file onward rather than skipping it.
- **PDF download shows a 404**: the PDF routes (`src/app/api/pdf/*`) 404
  when the record isn't found for your organization (RLS-scoped) — check
  you're logged in as a user in the same organization as the record.

## Project structure

```
src/app/(auth)/...       login / password reset
src/app/(app)/...        every module (customers, projects, employees,
                          attendance, payroll, finance, inventory,
                          vendors, quotations, invoices, reports,
                          settings, ...) — each with queries.ts (server-only
                          reads), actions.ts (Server Actions), and page.tsx
src/app/api/pdf/...       PDF generation Route Handlers
src/lib/                  Supabase clients, validation schemas, PDF kit,
                          CSV helpers, calculations, integrations
supabase/migrations/      the entire database schema, in order
supabase/seed.sql         optional sample data
scripts/                  local SQL-validation tooling only (see above)
docs/OPTIONAL_INTEGRATIONS.md   integrations not wired in yet, and where
                                 each would plug in
ARCHITECTURE.md           full architecture, database plan, module
                          boundaries, and explicit assumptions
```
