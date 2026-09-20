# Optional integrations

None of these are required for the app to work. Every core feature in the
spec — CRM, projects, attendance, payroll, inventory, quotations/invoices,
reports — runs entirely on Supabase + this codebase with no paid third-party
API. This file lists the integrations a real deployment will eventually
want, and exactly where each one plugs in, so adding it later never means
re-modeling data or touching business logic elsewhere.

## Email

**Status: stub function exists, called from nowhere yet.**
`src/lib/integrations/email.ts` exports `sendEmail(payload)`, which today
just `console.log`s what it would have sent and returns `{ sent: false }`.
"Send" on a quotation (`fn_send_quotation`) or invoice (`fn_issue_invoice`)
only assigns the real document number and flips status — it does not call
this. To go live: implement `sendEmail` with a real provider (Resend, AWS
SES, Postmark — any of them work over plain HTTP, so none need a Node SDK
that would fight Cloudflare Workers' runtime), add the provider's API key
as a secret (`wrangler secret put`), and call `sendEmail` from the
quotation/invoice "Send"/"Issue" Server Actions, attaching the PDF from
`src/lib/pdf/*`.

## WhatsApp / SMS

**Status: not started — no stub file.** Useful for attendance reminders,
overdue-payment nudges, or sending a customer their quotation link. Would
plug in the same way as email: a `src/lib/integrations/whatsapp.ts` (or
`sms.ts`) exporting a `sendMessage()` function, called from the same
Server Actions that already know when a document is sent/an invoice goes
overdue. Twilio, Gupshup, and Meta's own WhatsApp Business Cloud API are
the common choices for an Indian business; all are billed per-message, so
this is deliberately not wired in by default.

## Maps / geocoding

**Status: not started.** Would matter if a future version needs to
auto-fill city/state from a pincode, or show project/customer locations on
a map. `customers`/`projects`/`vendors` already store address fields as
plain text columns — a geocoding call would only ever need to populate
those, not change the schema.

## OCR (document data extraction)

**Status: not started.** Would let an uploaded GST invoice/PO/receipt in
Documents auto-fill a purchase order or expense form instead of manual
entry. The `documents` table already stores a `related_table`/`related_id`
pointer, so an OCR step would slot in as a background job triggered after
upload, writing its extracted fields back through the existing
`purchase_orders`/`expenses` Server Actions — never a new data path.

## Biometric attendance import

**Status: not started.** The `attendance` table's `check_in_method` column
already anticipates this (`manual` vs a future `biometric` value). Real
biometric hardware (ESSL, eSSL-compatible devices, etc.) usually exports a
daily CSV/log file; the shared CSV tooling in `src/lib/csv/to-csv.ts` (used
today for exports) would need a companion *import* parser that maps device
punch records to `attendance` rows via `employee_code`, feeding the same
`fn_*` attendance functions any manual entry already uses — so double
bookings, overlaps and approvals stay governed by the same rules.

## Accounting software export (Tally / Zoho Books / QuickBooks)

**Status: not started.** `financial_accounts` and `account_transactions`
already model a basic ledger; a real export would map those (plus
invoices/expenses/payroll) to each accounting product's own import format
(Tally's XML, or a mapped CSV for Zoho/QuickBooks). Because GST is already
split into CGST/SGST/IGST on every invoice, the numbers needed for a tax
filing or an accountant's ledger already exist — this integration is
purely a formatting/export step, not a new calculation.

## Bank reconciliation

**Status: not started.** Would mean importing a bank statement (CSV/OFX,
depending on the bank) and matching rows against `account_transactions` by
amount + date, flagging anything unmatched. `financial_accounts` already
has a running `current_balance` cache maintained transactionally, so a
reconciliation feature would read against that rather than needing new
cached totals.
