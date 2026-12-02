# StorePro Schema V2 (Study Point first)

Status: implemented as Supabase migrations in `supabase/migrations/`, 2026-10-04. Supersedes the library part of `docs/archive/supabase-schema.sql` (older, per-tenant customers, slug-based RLS, no ledger). Based on `STOREPRO_DATABASE_ARCHITECTURE.md` with the fixes listed in section 6, and on what `dash.html`, `enroll.html` and `scripts/library-apps-script.js` actually do today.

Phase 1 = study point (membership engine). Fast food (delivery + takeaway) is Phase 2 and adds tables without changing these.

## 1. Tables (23) and relationships

```
tenants ─┬─ tenant_configs (1:1)   tenant_secrets (1:1, no client access)   tenant_branding (1:1)
         ├─ tenant_counters         per-tenant numbering: MEM-, ENR-yyyy-, REC-yyyy-, CMP-
         ├─ tenant_users ── auth.users          roles: owner | manager | staff
         ├─ tenant_customers ── customers       customers = global, phone only
         │        ├─ customer_kyc (1:1)         father, DOB, aadhar_last4, photo refs, preparation, exam
         │        └─ consent_records            DPDP consent log
         ├─ categories ─ catalog_items         kind: plan | addon | product | service
         │                    └─ plan_shifts ── shifts   (empty = plan valid for all shifts)
         ├─ shifts   (S1..S4 + one FULL)       resources (seats S1..S40, attributes.half_shift_exempt)
         ├─ memberships ──(renewed_from_id)──> memberships        (one row per enrolment or renewal)
         │        └─ seat_assignments ── resources + shifts        (occupancy, exclusion-constrained)
         ├─ transactions ─ transaction_lines                       (append-only lines)
         │        └─ payments                                      (append-only ledger, payments + refunds)
         └─ complaints, reminder_log, audit_logs
```

Every child table carries `tenant_id` and references its parent with a **composite FK** `(tenant_id, id)`, so a row can never point at another tenant's parent.

## 2. How the study point maps onto it

| Study point concept | Where it lives |
|---|---|
| Student (name, phone, email) | `customers` (phone only) + `tenant_customers` (name, email, notes) |
| KYC (father, DOB, Aadhaar, photos, preparation, exam) | `customer_kyc`; Aadhaar stored as last 4 digits only |
| Plan ("Morning 1 Month") | `catalog_items` kind `plan`, `duration_days`, `is_locked`; `plan_shifts` restricts shifts |
| Library Pass | `catalog_items` kind `addon`, `attributes.role = "library_pass"`; becomes a transaction line |
| Shift S1..S4, Full Day | `shifts`; Full Day = `is_full_day`, conflicts with every shift |
| Seat S1..S40 | `resources` (real rows, not generated in the browser) |
| Seat occupied / pending | `seat_assignments` row per (seat, shift, date range); FULL expands to one row per shift |
| BlockedSeats | `seat_assignments` with `kind='block'`, one mechanism for blocks and bookings |
| HalfShiftSeats | `resources.attributes.half_shift_exempt` |
| Enrolment / renewal | one `memberships` row each, chained by `renewed_from_id` |
| Fee, discount, TotalPaid | `transactions` + `transaction_lines` (item / discount) + `payments` rows; due = total - net paid, from `v_transaction_balances` |
| Member list, expiring, fee due | `v_member_directory` (`display_state`, `days_left`, `due_amount`) |
| 26th-25th revenue cycle | `tenant_configs.billing_cycle_start_day` + `get_cycle_revenue()`; no snapshot table needed |
| Members_Archive | not needed: history is never overwritten; `deleted_at` hides a row |
| LastReminderSent | `reminder_log` |
| Complaints sheet | `complaints` |
| Shared 4-digit PIN | Supabase Auth user + `tenant_users` role |

## 3. API surface (all writes go through functions)

Anonymous (the public enrol and complaint pages): `public_get_store(slug)`, `public_get_seat_map(slug, from, to)`, `public_submit_enrollment(slug, payload)`, `public_submit_complaint(slug, payload)`. They return no personal data. The slug may also be the tenant's `subdomain`.

Staff (JWT, role checked inside): `staff_enroll_member`, `renew_membership`, `approve_membership`, `reject_membership`, `reassign_seat`, `extend_membership`, `set_membership_deleted`, `block_seat` / `unblock_seat` (owner, manager), `record_payment`, `record_refund` (owner, manager), `get_cycle_revenue`.

Staff can read everything for their tenant through RLS (`v_member_directory`, `v_transaction_balances`, tables). Staff cannot write ledger tables, `memberships` status/dates or `seat_assignments` directly.

Payload keys for enrolment: `name, father_name, phone, dob, email, aadhar, photo_ref, aadhar_photo_ref, preparation, exam_details, notes, plan_item_id, shift_code, seat_code, start_date, expiry_date*, library_pass, idempotency_key`; staff-only (*): `expiry_date, discount, paid_amount, payment_mode, payment_reference, status`. Errors come back as `{ok:false, error:"seat_unavailable" | "plan_locked" | "missing_student_photo" | ...}`.

Settings JSON in `tenant_configs.settings`: `public` is returned to anonymous pages (enrolment field rules, Library Pass labels, maintenance mode); `private` is staff only (`require_approval`, `pending_hold_hours`, reminder config). Secrets such as the SMS API key belong in `tenant_secrets` (service role only), and ideally Supabase Vault.

## 4. Config key mapping (Config tab -> new home)

| Config keys | New home |
|---|---|
| ShopName, Tagline, LogoURL, BrandColor | `tenants.name`, `tenant_branding` |
| Currency, Timezone | `tenants.currency`, `tenants.timezone` |
| UPI | `tenant_configs.upi_id` |
| Phone, WhatsApp, Address, Timing, GoogleReviewLink | `tenant_configs.business_details` |
| EnableShifts, ShiftCount, Shift{n}Label/Time, EnableFullDay, FullDayLabel/Time | `shifts` rows (a tenant without shifts gets a single shift `ALL`) |
| LockedShifts, RecommendedShift | `shifts.is_locked`, `shifts.is_recommended` |
| SeatCapacity, SeatPrefix | `resources` rows |
| BlockedSeats | `seat_assignments` kind `block` |
| HalfShiftSeats | `resources.attributes.half_shift_exempt` |
| RequireApproval | `settings.private.require_approval` |
| RequireStudentPhoto/FatherName/DOB/Email/Aadhar | `settings.public.enrollment_fields` (`required`, `optional`, `hidden`) |
| LibraryPass* | `catalog_items` addon + `settings.public.library_pass_mode` |
| MaintenanceMode/Message | `settings.public.maintenance_mode`, `maintenance_message` |
| Reminder*, SMS*, WhatsAppTemplate, EmailTemplate | `settings.private.reminders`; keys in `tenant_secrets` |
| ArchiveAfterDays, ShowHistory | not needed |
| DashboardPIN | replaced by Supabase Auth |

## 5. Members sheet -> Postgres (import mapping)

| Members column | Target |
|---|---|
| MemberID | `memberships.member_code` (keep the legacy `MEM-<base36>` value) |
| EnrolledAt | `memberships.created_at` |
| Name, Email | `tenant_customers.name`, `.email` |
| Phone | `customers.phone` via `app.normalize_phone()`; unparseable rows go to a reject report |
| FatherName, DOB, Preparation, ExamDetails | `customer_kyc` |
| Aadhar | last 4 digits only into `customer_kyc.aadhar_last4`; the full number is dropped |
| PhotoURL, AadharPhotoURL | `customer_kyc.photo_ref`, `.aadhar_photo_ref` (Cloudinary URLs as-is for now; move to a private Storage bucket later) |
| Plan | match `catalog_items.name`; snapshot into `memberships.plan_name` / `plan_price` |
| StartDate, ExpiryDate | `memberships.start_date`, `.expiry_date` (date, inclusive) |
| Seat, Shift | `resources.code`, `shifts.code`, then `app.allocate_seats()` |
| TotalPaid, PaymentDate | one `payments` row (`paid_at` = PaymentDate, else StartDate; mode `other`, notes `legacy import`) |
| Discount | one `transaction_lines` row, kind `discount` |
| Status | Pending -> pending; Active -> active (expired if ExpiryDate is past); Deleted -> `deleted_at` set; Rejected -> rejected |
| LastReminderSent | one `reminder_log` row |
| Notes | `memberships.notes` (the `[Library Pass opted]` marker becomes a Library Pass line) |
| EnrollmentMode | `memberships.enrollment_mode` (Walk-in -> `walk_in`) |
| Members_Archive rows | older `memberships` rows with `renewed_from_id` chained by phone + date order |

Import order: tenants, config, shifts, resources, plans, customers, kyc, memberships, transactions and lines, payments, assignments. Run the import as a service-role script (it bypasses RLS) and import one tenant at a time. Triggers on `payments` and `transaction_lines` stay active, so the import must insert lines before payments and never overpay. Expect some legacy rows to be rejected where a seat/shift clash exists in the sheet; the exclusion constraint will surface them, which is the point.

## 6. Changes from `STOREPRO_DATABASE_ARCHITECTURE.md`

| Problem in the original | Fix |
|---|---|
| RLS enabled on 12 tables, policies on 3 | Policies, grants and `revoke` on every table; anon has no table access, only the public functions |
| `tenant_id` not enforced on children | Composite FKs everywhere |
| Global `customers` held name and email, readable across tenants | Global table holds phone only; name and KYC are per tenant; RLS on membership in `tenant_customers` |
| "Immutable" ledger was not enforced | `payments` and `transaction_lines` reject UPDATE and DELETE; transactions cannot be deleted; overpayment and over-refund blocked under a row lock |
| One allocation row per seat and shift, no dates, no shift overlap | `seat_assignments` with a `daterange` and a GiST exclusion constraint; FULL expands to all shifts; expiry frees the seat by date alone |
| Allocation not linked to the purchase | `seat_assignments.membership_id`, `transactions.membership_id` |
| Expiry job ran without a tenant context | `app.expire_memberships()` and `app.release_expired_holds()` run as the owner role (pg_cron) |
| No auth model | `tenant_users` on Supabase Auth, three roles |
| No numbering | `tenant_counters` with `next_counter()` |
| Stored `payment_status` could drift | Derived in `v_transaction_balances` |

Legacy behaviours deliberately fixed: payments are no longer one overwritten number and a renewal can no longer wipe them; pending enrolments hold a seat for `pending_hold_hours` (default 48) instead of forever; an expired member no longer holds the seat; seat conflicts are checked in the database, not against a stale sheet read; the full Aadhaar number is no longer stored.

## 7. Operations

Schedule with pg_cron (Supabase dashboard -> Database -> Cron):

```sql
select cron.schedule('expire-memberships', '10 0 * * *', 'select app.expire_memberships()');
select cron.schedule('release-holds', '*/15 * * * *', 'select app.release_expired_holds()');
```

Run migrations with `supabase db push`; seed local dev with `supabase db reset` (uses `supabase/seed.sql`). Create the first owner: sign up through Supabase Auth, then `insert into tenant_users (tenant_id, user_id, role) values (..., ..., 'owner')` as service role.

Tests: `supabase/tests/schema.test.mjs` applies every migration plus the seed to an in-memory Postgres (PGlite) with stubbed Supabase roles and runs 63 checks (tenant isolation, anon limits, seat conflicts, ledger immutability, renewal, holds). Run with `npm i @electric-sql/pglite` in that folder, then `node schema.test.mjs`. It is not a substitute for one run against a real Supabase project before go-live.

## 8. Known gaps and decisions for later

1. **The 50% occupancy rule** (an empty seat is restricted to Full Day above 50% occupancy) is application logic. `public_get_seat_map` returns the data it needs; the database only guarantees no double booking. Move it into `public_submit_enrollment` if you want it enforced server-side.
2. **Adding a shift after FULL members exist**: existing FULL assignments do not cover the new shift. Write a one-off backfill when a tenant adds a shift.
3. **Abuse control** on the anonymous functions (spam enrolments) needs a CAPTCHA or an Edge Function with rate limiting in front. The 48h hold limits the damage but does not prevent it.
4. **Photos and ID proofs**: today's Cloudinary unsigned uploads are public. Move to a private Supabase Storage bucket with signed URLs before onboarding more tenants (DPDP).
5. **Customer erasure**: financial rows reference customers with `ON DELETE RESTRICT`. Erasure should anonymise `tenant_customers` and `customer_kyc` in place.
6. **Reminders**: `reminder_log` records sends; the sender itself (SMS, email, WhatsApp links) becomes an Edge Function. The old single fixed offset (`ReminderHoursBefore`) can become a list of thresholds (7, 3, 1 days).
7. **Phase 2 (fast food)**: add `order_details` (delivery or takeaway, address, kitchen status), `order_status_events`, option groups, and `tax_rates`; reuse `catalog_items`, `transactions`, `payments`, `resources` (delivery zones optional).
8. **Frontend**: `dash.html` and `enroll.html` still talk to Google Sheets. Cutting them over is a separate piece of work, best done by replacing `sendCmd` and the gviz reads behind one adapter and migrating one tenant at a time.
