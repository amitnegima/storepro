# StorePro Development Guide (Study Point first, one step at a time)

Companion to `docs/database/STOREPRO_SCHEMA_V2.md` (what the schema is). This file is how we build on it: local setup, working rules, and the ordered steps. Do one step at a time; do not start the next until the current one meets its "Done when" list.

## 1. Local database

Needs PostgreSQL 15 or newer (15 is required for `ON DELETE SET NULL (column)`). Contrib extensions `btree_gist`, `pg_trgm`, `pgcrypto` ship with the standard Windows installer.

Files in `supabase/local/`:

| File | Purpose |
|---|---|
| `00_supabase_stubs.sql` | Creates the roles `anon`, `authenticated`, `service_role`, the `auth` schema with `auth.users`, `auth.uid()`, `auth.role()`, `auth.jwt()`, and Supabase-style default grants. Plain Postgres has none of these. |
| `dev-db.ps1` | Resets and migrates the local database. |

Commands (run from `supabase\local`, or pass the full path):

```powershell
$env:PGPASSWORD = '<your postgres password>'
.\dev-db.ps1 reset                       # drop + create storepro_dev, stubs, all migrations, seed.sql
.\dev-db.ps1 migrate                     # apply only migrations not yet applied
.\dev-db.ps1 status                      # applied migrations, table count
.\dev-db.ps1 psql                        # interactive session
.\dev-db.ps1 add-user -Email owner@balaji.test -Tenant shri-balaji-library -Role owner
```

Options: `-DbHost localhost -Port 5432 -User postgres -Database storepro_dev -Force`. `reset` refuses any database whose name does not end in `_dev` or `_test` unless `-Force` is given. Applied migrations are tracked in `dev.applied_migrations`; `migrate` never re-runs one, so after editing an already-applied file you must `reset`.

If PowerShell blocks the script ("running scripts is disabled", or Constrained Language Mode on a locked-down machine), run `powershell -ExecutionPolicy Bypass -File .\dev-db.ps1 reset`, or do the same steps by hand:

```bash
psql -U postgres -c "create database storepro_dev"
psql -U postgres -d storepro_dev -v ON_ERROR_STOP=1 -f supabase/local/00_supabase_stubs.sql
for f in supabase/migrations/*.sql; do psql -U postgres -d storepro_dev -v ON_ERROR_STOP=1 --single-transaction -f "$f"; done
psql -U postgres -d storepro_dev -v ON_ERROR_STOP=1 -f supabase/seed.sql
```

Acting as a user inside psql (this is how RLS behaves for the app):

```sql
select set_config('request.jwt.claim.sub', '<user uuid from add-user>', false);
set role authenticated;      -- or: set role anon;
select * from v_member_directory;
reset role;
```

Tests: `supabase/tests/schema.test.mjs` builds a throwaway database, applies everything and runs 63 checks.

```bash
cd supabase/tests && npm i @electric-sql/pglite pg
node schema.test.mjs                                          # in-memory Postgres, no server needed
PG_URL=postgresql://postgres:<pw>@localhost:5432/postgres node schema.test.mjs   # real server (creates and drops storepro_test_*)
```

Always run the real-server variant before merging a migration: it is the closer match to Supabase.

## 2. Working rules

1. **Migrations are append-only.** Never edit a migration that has been applied anywhere except your own local DB. A change is a new file named `YYYYMMDDHHMMSS_description.sql` in `supabase/migrations/`.
2. **Every new tenant table** gets: `tenant_id uuid not null`, a `unique (tenant_id, id)` if anything references it, composite FKs to its parents, RLS enabled, explicit policies, explicit grants (the default privileges revoke everything from `anon` and `authenticated`), and `tenant_id` first in its indexes.
3. **Writes that touch more than one table are functions** (`security definer`, `set search_path = ''`, role check on the first line via `app.assert_role`, a JSON result `{ok, error}` for expected failures). Execute is revoked from `public`/`anon`/`authenticated` and granted back explicitly at the end of the migration. Nothing in schema `app` is exposed to the API.
4. **Ledger tables are append-only.** Corrections are new rows (refund, discount line), never updates.
5. **No secrets or personal data in anything an anonymous call returns.** Public JSON comes from `tenant_configs.settings.public` only.
6. **Each step ships with tests** added to `schema.test.mjs` (or a sibling file) covering the happy path, the permission boundary and one conflict case.
7. **One commit per step milestone**, with the migration, the tests and the doc update together.

Checklist before calling a migration finished:

- [ ] `.\dev-db.ps1 reset` runs clean from scratch
- [ ] real-server test run passes
- [ ] anon cannot read the new table; another tenant's owner cannot read it
- [ ] new functions are in the revoke/grant block
- [ ] `STOREPRO_SCHEMA_V2.md` updated if tables or the API changed

## 3. Steps

### Step 1: Tenant admin control (platform owner)  <- start here

**Goal.** The SaaS owner can create, configure, suspend and renew tenants without touching Google Sheets. This replaces `admin.html` plus `scripts/registry-apps-script.js` (the Master Registry `Stores` tab).

**What the current admin panel does** (to preserve): list stores with plan, status pill (`trial`, `live`, `paused`, `suspended`, `churned`), plan badge (`free`, `starter`, `pro`) and expiry; add and edit a store; slug availability check; provision a new store (`createStore` copies a template sheet); open the store or dashboard; suspend; reset the owner's PIN; review onboarding requests from `signup.html`; health recalculation. Not carried over: Cloudinary usage and `migrateSchema` (migrations replace it).

**Schema delta** (new migration, e.g. `20261004000800_platform_admin.sql`):

| Change | Why |
|---|---|
| `platform_admins (user_id uuid pk references auth.users)` and `app.is_platform_admin()` | There is no platform-level role today; `tenant_users` is per tenant |
| Extend `tenants.status` with `paused`, `churned` (legacy `live` maps to `active`) | Matches the statuses the admin panel already shows |
| `tenants.plan_code` check in (`free`,`starter`,`pro`); add `monthly_fee`, `is_verified`, `is_featured`, `admin_notes` | Fields the registry sheet carries |
| `onboarding_requests` (mirror the fields `signup.html` collects; read that file first) with `status` new / approved / rejected, `tenant_id` once approved | Signup inbox |
| `vertical_templates (code, shifts jsonb, plans jsonb, settings jsonb, seat_count)` | Provisioning a library should create its default shifts, seats and plans, as `createStore` does with the template sheet |
| Policies: platform admins can `select` all tenants, configs, users, onboarding requests | Admin reads; all admin writes go through functions |

**Functions to build:**

| Function | Who | Does |
|---|---|---|
| `slug_available(slug)` | anon | format check + uniqueness; used by signup and admin |
| `submit_onboarding_request(payload)` | anon | inserts a request (rate-limit at the edge) |
| `admin_create_tenant(payload)` | platform admin | tenant + config + branding + shifts + seats + plans from the vertical template; optional owner email; returns ids |
| `admin_update_tenant(tenant_id, payload)` | platform admin | name, contact, plan fields, flags |
| `admin_set_status(tenant_id, status, reason)` | platform admin | suspend, pause, churn, reactivate; writes `audit_logs` |
| `admin_set_plan(tenant_id, plan_code, expires_on)` | platform admin | renewal / downgrade |
| `admin_assign_user(tenant_id, email, role)` | platform admin | grants an existing auth user a tenant role |
| `admin_approve_onboarding(request_id)` | platform admin | creates the tenant from a request and links it |
| `v_admin_tenants` (view) | platform admin | tenant + plan + days to expiry + member counts + last enrolment + revenue this cycle |

Owner login for a new tenant: the Supabase Auth invite needs the service key, so it lives in an Edge Function (`invite-owner`) that calls `admin.inviteUserByEmail` and then `admin_assign_user`. Locally use `.\dev-db.ps1 add-user`. Replaces the shared PIN and `adminResetPin`.

**Behaviour to verify:**

- `paused`, `suspended`, `churned` tenants disappear from the public functions (they already only serve `trial` and `active`); staff of a suspended tenant lose write access (add an `app.tenant_is_writable()` check to `app.assert_role`, so a suspended tenant is read-only).
- An expired paid plan behaves like the panel's "Expired" badge; decide whether it blocks enrolment or only warns (open question below).

**UI.** Rebuild `admin.html` against the new functions behind one small adapter (`adminApi.js`), keeping the existing layout. Admin login becomes a Supabase Auth email login; the `verifyAdmin` password goes away.

**Done when:**

- [ ] platform admin can create a tenant and it appears with shifts, seats and plans, ready for the public enrol page
- [ ] a platform admin sees every tenant; a tenant owner sees only theirs; anon sees nothing
- [ ] suspend/reactivate round-trip works and is audited
- [ ] slug rules: lowercase, 3 to 100 chars, unique, reserved words rejected (`admin`, `www`, `api`, `app`)
- [ ] tests for each function above, including a non-admin being refused

### Step 2: Tenant setup (owner self-service)

Owner configures their own library: branding, shifts (including locks and the recommended shift), seats (add, rename, block), plans and the Library Pass, enrolment field rules, UPI, staff accounts. Mostly direct table access under existing RLS plus `block_seat`. Replaces the Settings group in `dash.html`. Add: `invite_staff`, plan CRUD helpers that keep `plan_shifts` consistent, a `rebuild_full_day_assignments` function for when a shift is added (schema doc, gap 2). Done when an owner can take a blank provisioned tenant to "open for enrolment" without admin help.

### Step 3: Public storefront and enrolment

`enroll.html` on `public_get_store`, `public_get_seat_map`, `public_submit_enrollment`. Decide and build here: the 50% occupancy rule (client vs server), private Storage bucket for photos and ID proofs with signed URLs, CAPTCHA or Edge Function rate limiting in front of the anonymous functions, the done screen with the WhatsApp message. Done when an enrolment from the browser lands as `pending` with a held seat and a second browser sees that seat as held.

### Step 4: Staff dashboard, members and seats

`dash.html` Seats, Active list and member sheet on `v_member_directory`, `approve_membership`, `reject_membership`, `reassign_seat`, `staff_enroll_member`, soft delete and restore. Search and filter chips map to `display_state` and the shift code. Done when approving, rejecting, walk-in enrolling and moving a seat all work with two staff users at once without conflicts.

### Step 5: Payments, renewals, receipts

`record_payment`, `record_refund`, `renew_membership`, `extend_membership`, receipt rendering from the `payments` row (`receipt_number`), fee-due list from `v_transaction_balances`. Done when a renewal on an unpaid member shows the previous balance separately from the new charge, and no flow can change an old payment.

### Step 6: Reports, reminders, complaints

`get_cycle_revenue` and the Insights and Reports tabs, dues list, expiring list, birthdays, `reminder_log`, the reminder sender as an Edge Function on a schedule, `complaints` with `complaint.html` on `public_submit_complaint`. Schedule `expire_memberships` and `release_expired_holds` with pg_cron (commands in the schema doc). Done when reminders go out once per member per threshold and the log shows it.

### Step 7: Migration from Sheets and cutover (per tenant)

Write the import script from the mapping table in the schema doc (service role, one tenant at a time, dry-run mode that prints rejected rows). Cut over one low-risk tenant first, run both systems read-only side by side for a cycle, compare the member counts and the cycle revenue, then repeat. Keep `legacy_sheet_id` on the tenant until each is retired.

### Step 8: Fast food (delivery and takeaway)

New migration adding `order_details`, `order_status_events`, option groups and options, delivery zones and fee rules; reuses catalog, transactions and payments. Manual UPI first, gateway and GST later as agreed. Starts only after the study point is live.

## 4. Open questions to settle during Step 1

1. Does an expired paid plan block new enrolments, or only show a warning to the owner?
2. Do tenants get a free trial length (days) set by the platform, or per tenant?
3. Is the platform admin one person (you) or several with different rights?
4. Should `is_listed` (public directory) stay, or is the directory dropped for now?
