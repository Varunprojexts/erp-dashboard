# Architecture, Database Plan, Module Boundaries, Assumptions

This restates the build plan before implementation, as the master prompt requires.

## 1. Final architecture

| Concern | Choice | Why |
|---|---|---|
| Frontend framework | Next.js 15 (App Router) + TypeScript | Server components for fast, secure-by-default data loading; Server Actions for mutations without hand-built API boilerplate. |
| UI | Tailwind CSS + shadcn/ui (Radix primitives) | Accessible, unstyled primitives + utility CSS = high-density professional look without a component-library lock-in. |
| Charts | Recharts | Lightweight, composable, good defaults for the "meaningful not decorative" charts required. |
| Database | Supabase PostgreSQL | Real relational integrity, RLS, transactional functions, generous free tier. |
| Auth | Supabase Auth (email + password) | Individual logins, built-in session handling, integrates with RLS via `auth.uid()`. |
| File storage | Supabase Storage, private buckets, signed URLs | No file is ever public; every read goes through a time-limited signed URL. |
| Realtime | Supabase Realtime, used narrowly | Today's staffing counts and the notification bell only — not blanket realtime, to keep the system easy to reason about. |
| Forms/validation | React Hook Form + Zod | One Zod schema per entity, reused for client validation *and* server-side validation in Server Actions (defense in depth, per spec). |
| Tables | TanStack Table (headless) + a shared `DataTable` component | Server-side pagination/sorting/filtering against Postgres, one implementation reused by every module. |
| PDF generation | `pdf-lib` (pure JS, no native deps) | Works in edge/serverless runtimes with no headless-browser dependency; one shared "document builder" helper draws the header/table/footer for quotations, invoices, salary slips, POs, and printable reports. |
| CSV import/export | PapaParse | Pure JS, works both in the browser (import preview) and on the server (commit + export). |
| Hosting | Cloudflare Workers via the OpenNext Cloudflare adapter (`@opennextjs/cloudflare`) | Commercial-use-compatible, low-cost, supports SSR/Server Actions with Node compatibility mode — chosen over Vercel because Vercel's free "Hobby" tier is non-commercial-use only, which this business would violate. |

Everything vendor-specific (Supabase client creation, storage, PDF, email stub) is isolated behind small wrapper modules in `src/lib/*` so a piece can be swapped later without touching feature code.

No feature in the required build depends on a paid third-party API. Every "optional integration" (email, WhatsApp, SMS, Maps, OCR, biometric import, accounting export, bank reconciliation) is a documented extension point, listed with where it would plug in at `docs/OPTIONAL_INTEGRATIONS.md`. Email has an actual stub function today (`src/lib/integrations/email.ts`, called from nowhere yet, a no-op that logs); the rest are documented as extension points only — no stub file exists for them yet, since a stub with no caller adds a file without adding real value.

## 2. Database plan

PostgreSQL, normalized, UUID primary keys (`gen_random_uuid()`), every table timestamped (`created_at`, `updated_at` via trigger), `created_by`/`updated_by` referencing `profiles`, `archived_at` for soft delete on records that must never disappear, `organization_id` on every operational table.

### 2.1 Table groups (superset of the spec's minimum list)

- **Org & identity**: `organizations`, `company_settings`, `profiles`, `document_number_sequences`
- **CRM**: `leads`, `sales_activities`, `customers`, `customer_contacts`
- **Commercial documents**: `quotations`, `quotation_items`, `invoices`, `invoice_items`, `payments`, `payment_allocations`, `customer_advances`, `advance_applications`, `credit_notes`, `credit_note_items`
- **Projects**: `projects`, `project_milestones`, `project_progress_updates`, `project_funding_allocations`, `project_staffing_requirements`
- **Workforce**: `employees`, `employee_skills`, `employee_documents`, `employee_wage_history`, `project_assignments`, `assignment_history`
- **Attendance & payroll**: `attendance`, `payroll_periods`, `payroll_entries`, `payroll_adjustments`, `employee_advances`, `employee_advance_repayments`
- **Finance**: `expense_categories`, `expenses`, `recurring_expense_templates`, `financial_accounts`, `account_transactions`
- **Procurement & inventory**: `vendors`, `purchase_orders`, `purchase_order_items`, `purchase_receipts`, `purchase_receipt_items`, `inventory_items`, `inventory_movements`, `maintenance_records`
- **Documents**: `documents`, `document_versions`
- **Operational**: `tasks`, `notifications`, `audit_logs`

That is 47 tables — a superset of the spec's minimum list (the spec's list is included in full; extra tables exist because the spec's business rules need them: e.g. `employee_wage_history` so a past payroll run still reflects the rate that was actually in force, `assignment_history` so a transfer never overwrites the past, `credit_notes` because the spec asks for "credit notes or recorded adjustments").

### 2.2 Design rules applied throughout

- **No duplicate stored totals without a defined recalculation rule.** Two patterns are used, and every cached column's comment says which one applies:
  1. *Read-time views* for anything cheap to compute at this scale (≤ a few thousand rows/table): `v_project_financials`, `v_customer_receivables`, `v_company_overview`, `v_inventory_reconciliation`.
  2. *Transactionally-maintained cache columns* for values read very often (e.g. `invoices.amount_paid`, `invoices.balance_due`, `customer_advances.balance`, `inventory_items.quantity_on_hand`). Each is only ever written by one SQL function (`fn_recalc_invoice_totals`, etc.), called at the end of every mutation that can affect it, and there's a reconciliation view that recomputes it from first principles so drift is detectable.
- **Money never silently disappears or duplicates.** Contract value, planned budget, company allocation, customer advance, invoice revenue, payment received, and actual cost are separate columns/tables, never conflated (spec §9). `project_funding_allocations` and `account_transactions` of type `transfer` are explicitly excluded from the expense/revenue views.
- **Nothing important can be hard-deleted through the app.** Financial and workforce tables have no `DELETE` grant for the `authenticated` role at all — only `archived_at`. A handful of pre-commit/draft rows (quotation line items while still in Draft, lead notes) allow real deletes.
- **Transactional functions (`SECURITY DEFINER` `plpgsql` functions, each one `BEGIN…COMMIT` as a single statement so Postgres gives atomicity for free) guard every multi-step or balance-sensitive operation**: recording a payment and allocating it, applying an advance, finalizing payroll, issuing/returning/consuming inventory, assigning a worker (with overlap check), converting a lead/quotation into a project, bulk attendance entry, generating the next document number.
- **RLS**: every table policy-checked on `organization_id = (select organization_id from profiles where id = auth.uid())`. No anonymous access anywhere. All five users get the same `role = 'admin'`, but the column and an (currently permissive) policy structure exist so Owner/Accountant/HR/Site Supervisor can be introduced later by tightening policies, not by re-modeling tables.
- **Audit trail**: a generic `audit_logs` table plus an `fn_audit_row()` trigger attached to every important table, capturing actor, action, old/new JSONB diff, and timestamp. Actions that need a human-entered reason (reopening approved attendance, cancelling an issued invoice, overriding a stock/assignment conflict) go through a dedicated function that writes an explicit `audit_logs` row with that reason, in addition to the automatic diff.
- **Constraints do real work**: `daterange` + `EXCLUDE USING gist` prevents two *active* assignments for the same worker overlapping in time at the database level (not just in application code); `CHECK` constraints block negative amounts/quantities where inappropriate; a unique constraint blocks duplicate attendance per worker/date; generated/derived numeric columns are avoided in favor of the recalculation functions above.

## 3. Module boundaries (routes ↔ database)

```
src/app/
  (auth)/login, /forgot-password, /reset-password
  (app)/overview                        → v_company_overview, charts
  (app)/sales                           → leads, sales_activities
  (app)/customers[/[id]]                → customers, customer_contacts
  (app)/projects[/[id]/{overview,workers,attendance,progress,finance,
                          expenses,inventory,commercial,documents,activity}]
  (app)/employees[/[id]]                → employees, employee_*
  (app)/scheduling                      → project_assignments (day/week/month)
  (app)/attendance                      → attendance
  (app)/payroll[/[periodId]]            → payroll_periods, payroll_entries
  (app)/finance/{expenses,accounts}     → expenses, financial_accounts, account_transactions
  (app)/inventory                       → inventory_items, inventory_movements
  (app)/vendors[/[id]], /purchases      → vendors, purchase_orders
  (app)/quotations, /invoices           → quotations, invoices, payments
  (app)/documents                       → documents (company-wide view; also embedded per record)
  (app)/reports/*                       → report-specific views/queries
  (app)/activity-log                    → audit_logs
  (app)/settings/*                      → company_settings, expense_categories, trades, etc.
```

Every module follows the same internal shape: a server component `page.tsx` does the first authenticated read; a client `DataTable` handles pagination/sort/filter against a typed query function in `queries.ts`; mutations go through `actions.ts` Server Actions that validate with Zod, call a Postgres RPC (for anything transactional) or a plain typed insert/update (for simple CRUD), and rely on RLS as the last line of defense.

## 4. Phased delivery order

Unchanged from the spec — each phase's records must persist after refresh and reconcile before the next phase starts:

1. Auth, company settings, customers, employees, projects, assignments, project workspace shell.
2. Attendance, timesheets, expenses, project funding, company overview.
3. Mixed payroll, advances, deductions, labour-cost allocation.
4. Inventory, tools, vendors, purchases, documents.
5. Sales pipeline, quotations, GST invoices, customer advances, payments, receivables.
6. Reports, notifications, audit history, imports/exports, testing, deployment hardening.

## 5. Assumptions (please flag any that should change)

1. **Single organization in v1.** The schema is multi-org-ready (`organization_id` everywhere), but there's no org switcher in the UI and no multi-org membership table — each `profiles` row belongs to exactly one `organization_id`. Adding a second company later is a UI feature, not a schema migration.
2. **All five users share one `role = 'admin'`** with full read/write on their organization's data. The `role` column and policy structure are ready for Owner/Accountant/HR/Site Supervisor, but nothing is restricted by role yet, per spec.
3. **GST logic**: CGST+SGST when the project/invoice's place-of-supply state equals the company's home state, IGST otherwise; rates are configurable per line item against a settings-defined rate list (0/5/12/18/28% seeded as common slabs, editable). No live GSTIN-verification API is called (that's a paid external service) — GSTIN is only format-validated (regex + checksum digit).
4. **No outbound email/SMS/WhatsApp is actually sent.** "Send" on a quotation/invoice generates the PDF and marks status; the send action itself is a documented stub (`src/lib/integrations/email.ts`) so a real provider can be plugged in later without touching business logic.
5. **Financial year = April–March**, configurable in settings; document numbering (`INV/2026-27/0001` style) resets per financial year per document type.
6. **Payroll specifics are configurable, not hardcoded**: overtime multiplier, monthly payroll-day rule (calendar days vs. fixed 26/30), half-day handling, and statutory deductions (PF/ESI/PT/TDS) are all settings the accountant edits; none are pre-filled with current legal thresholds — they default to **off**.
7. **`inventory_items`** covers reusable tools, consumables, and assets as one table distinguished by `item_type`, matching the spec's own minimum-tables list (which names one `inventory_items` table); custodian-tracking vs. quantity-depletion behavior branches on that type in the transactional functions.
8. **Sensitive identity numbers** (Aadhaar/PAN) are stored but masked in list/table views (last 4 digits only) and shown in full only on the record's own detail view, still gated by RLS/auth. Column-level encryption is noted as a future hardening step, not implemented in v1.
9. **Realtime is used narrowly** (today's staffing counts, notification bell) rather than on every table, to keep the system predictable and inexpensive.
10. **Hosting**: Cloudflare Workers (OpenNext adapter) + Supabase Cloud is the primary target; a self-hosted Supabase (Docker) path is documented as a zero-monthly-cost alternative for development/testing.
11. **This build environment cannot reach the npm package registry** (network policy blocks `registry.npmjs.org` and CDN mirrors). Every line of application code is written to install and build normally wherever `npm install` *does* work (standard, pinned `package.json`). What *is* verified live in this environment is the database layer: a real local PostgreSQL 16 server runs the actual migrations, RLS policies, and transactional functions, loaded with the seed data, with reconciliation checked by SQL query — that is the part of the system least forgiving of a mistake and hardest to fix after the fact.
