# StorePro Generalized Platform – Architecture & Migration Guide

Status: design proposal (2026-10-03). Goal: turn StorePro from a retail-only, Google-Sheets-backed app into a multi-vertical SaaS (study point, fast food, meat shop, grocery, salon, gym, vegetables, cab/ride booking, dentist, ...) on free-tier PostgreSQL.

---

## 1. Key idea: classify by *transaction model*, not by business type

Do not build 15 apps for 15 businesses. Every example reduces to one of four transaction models. Build four engines on a shared core; a "vertical" (salon, gym...) is just **configuration** on top of an engine.

| Engine | Customer action | Examples | Core object |
|---|---|---|---|
| **ORDER** | pick items, pay, fulfil (delivery/pickup) | fast food, meat, grocery, vegetables | cart -> order -> order_items |
| **APPOINTMENT** | pick service + staff + time slot | salon, dentist, clinic, study-point seat | service + slot -> booking |
| **SUBSCRIPTION / MEMBERSHIP** | buy a recurring plan, renew | gym, study point (monthly seat), tiffin | plan -> membership -> renewals |
| **RIDE / ON-DEMAND** | pick pickup/drop, get a quote, dispatch | cab, taxi, ride book | trip request -> assignment -> trip |
| (one-time booking) | pick date/resource once | hall, turf, event | a variant of APPOINTMENT with a resource and no staff |

So: **one `bookable_item` catalogue + one `transactions` table with a `kind` column**, not separate tables per business.

Your existing sheet-based app is the ORDER engine. Keep it working; add engines incrementally.

---

## 2. Customer history: phone or email?

**Recommendation: phone number (verified by OTP) is the primary identity; email optional.**

- Indian small-business customers always have a phone, often no email.
- WhatsApp/SMS is the notification channel vendors already use.
- Store phone in E.164 (`+919876543210`). Normalize on input; never store raw.
- Lookup flow: customer enters phone -> OTP (WhatsApp/SMS, or free: Firebase Auth / Supabase Auth phone) -> sees "My orders / bookings" across *all* stores on StorePro.
- Cheap/no-cost fallback (MVP): phone + last order ID, or magic-link by email. Do not show order history on phone number alone without verification (anyone could type someone else's number and read their address).
- Model: one global `customers` row per person (unique phone), plus `tenant_customers` (per-vendor notes, tags, loyalty, consent). The vendor only ever sees their own relationship rows.

---

## 3. Multi-tenancy model

Three options; pick **shared database, shared schema, `tenant_id` on every row, enforced by Row-Level Security (RLS)**.

| Model | Pros | Cons | Verdict |
|---|---|---|---|
| DB per tenant | strongest isolation | impossible on free tier, migrations x N | no |
| Schema per tenant | good isolation | migrations x N, connection pooling pain | no |
| **Shared schema + tenant_id + RLS** | one migration, cheap, scales to 10k+ tenants | must never forget the filter -> RLS makes it safe | **yes** |

Rules:
1. Every tenant-owned table has `tenant_id uuid not null` as the **first column of every index**.
2. RLS policy: `tenant_id = current_setting('app.tenant_id')::uuid` (or JWT claim in Supabase).
3. Composite FKs `(tenant_id, id)` where cross-tenant references must be impossible (optional hardening).

---

## 4. Flexible data: the "hybrid" answer to your column questions

Your questions: *do some columns repeat? runtime-added columns? hide columns per vendor?*

### 4.1 Columns that are always the same -> real columns
Name, price, duration, status, timestamps, tenant_id, sort order, image, active flag. About 80% of every vertical. Real typed columns = fast, indexable, constraint-checked.

### 4.2 Columns that differ by vertical -> `attributes jsonb`
Fast food: `veg, spicy, prep_time, addons`. Meat: `weight_unit, cut_type`. Salon: `gender, needs_patch_test`. Gym: `access_hours, trainer_included`. Cab: `vehicle_type, seats`.
Store in a single `attributes jsonb` column on the item/transaction. Postgres JSONB is indexable (GIN) and queryable.

### 4.3 Runtime custom fields -> **do NOT `ALTER TABLE` at runtime**
Never add real columns per vendor at runtime (locks, migration drift, 500 vendors = 500 schemas of truth). Instead, a **field definition** table describes custom fields; values live in the JSONB column.

```
field_definitions(tenant_id, entity, key, label, type, required, options, visible, sort, vertical_default)
```
- `entity` = `item | booking | order | customer`
- `type` = `text | number | bool | select | multiselect | date | image | url`
- Forms/dashboards are **rendered from these rows** (form generator), values validated against them (server side, or a JSON Schema generated from them).

### 4.4 Hiding columns per vendor -> three layers of config
1. **Vertical template** (system default): "Salon" turns on `staff`, `duration`, `slot`; turns off `stock`, `delivery_fee`.
2. **Tenant override**: `field_definitions.visible=false` for a field; or feature flag in `tenant_features`.
3. **UI renders only visible fields**; API strips hidden ones on write (don't trust the UI).

Resolution order: `tenant override > vertical default > platform default`.

### 4.5 When JSONB is wrong
If you need to filter/sort/aggregate a field often (e.g. `price`, `stock`, `start_time`), it must be a real column. Promote a JSONB key to a real column (or an expression index `((attributes->>'veg')::bool)`) once it is queried in hot paths.

---

## 5. Database design

Postgres, ~25 tables grouped in 6 domains. Shown below with SQL for the important ones.

### 5.1 Table inventory

| Domain | Tables |
|---|---|
| **Platform / SaaS** | `verticals`, `plans`, `tenants`, `tenant_users`, `tenant_features`, `tenant_settings`, `subscriptions`, `subscription_invoices`, `payments_platform` |
| **Tenant profile** | `tenant_addresses`, `tenant_hours`, `tenant_branding`, `tenant_domains` |
| **Config** | `field_definitions`, `vertical_templates` |
| **Catalogue** | `categories`, `items`, `item_variants`, `item_addons`, `resources` (chairs, rooms, vehicles), `staff`, `staff_services` |
| **Availability** | `availability_rules`, `availability_exceptions`, `slots` (optional, materialized) |
| **Customers & transactions** | `customers`, `tenant_customers`, `customer_addresses`, `transactions`, `transaction_lines`, `transaction_events`, `payments`, `memberships`, `offers`, `notifications` |

### 5.2 Platform tables (vendor account, subscription, renewal, address)

```sql
create table verticals (
  code        text primary key,            -- 'salon','fastfood','gym','cab'...
  name        text not null,
  engine      text not null check (engine in ('order','appointment','membership','ride')),
  default_features jsonb not null default '{}',
  default_fields   jsonb not null default '[]'
);

create table plans (                         -- StorePro's own price list
  id uuid primary key default gen_random_uuid(),
  code text unique not null,                 -- 'free','basic','pro'
  price_monthly numeric(10,2) not null,
  price_yearly  numeric(10,2),
  limits jsonb not null default '{}'         -- {"items":50,"orders_per_month":200,"staff":1}
);

create table tenants (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,                 -- storepro.in/?store=slug
  name text not null,
  vertical_code text not null references verticals(code),
  status text not null default 'trial' check (status in ('trial','active','past_due','suspended','closed')),
  owner_email text, owner_phone text,
  gstin text, timezone text not null default 'Asia/Kolkata',
  currency char(3) not null default 'INR',
  created_at timestamptz not null default now()
);

create table tenant_addresses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  kind text not null default 'shop' check (kind in ('shop','billing','branch')),
  line1 text, line2 text, city text, state text, pincode text,
  lat numeric(9,6), lng numeric(9,6)
);

create table subscriptions (                 -- tenant's subscription TO StorePro
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  plan_id uuid not null references plans(id),
  status text not null check (status in ('trialing','active','past_due','cancelled','expired')),
  billing_cycle text not null check (billing_cycle in ('monthly','yearly')),
  started_at timestamptz not null,
  current_period_start timestamptz not null,
  current_period_end   timestamptz not null,   -- renewal date; index this
  cancel_at_period_end boolean not null default false,
  auto_renew boolean not null default true
);
create index on subscriptions (current_period_end) where status in ('active','trialing','past_due');

create table subscription_invoices (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references subscriptions(id),
  tenant_id uuid not null references tenants(id),
  amount numeric(10,2) not null, tax numeric(10,2) not null default 0,
  status text not null check (status in ('open','paid','failed','void')),
  period_start timestamptz, period_end timestamptz,
  gateway_ref text, paid_at timestamptz, created_at timestamptz default now()
);
```
Keep **history rows, never overwrite**: a renewal = new invoice + new `current_period_*`; a plan change = new subscription row (old one `cancelled`). This is your audit trail for "all renewal details".

### 5.3 Config tables (the flexibility layer)

```sql
create table tenant_features (               -- on/off switches
  tenant_id uuid references tenants(id),
  feature   text,                            -- 'delivery','staff_selection','stock','online_payment','loyalty'
  enabled   boolean not null,
  primary key (tenant_id, feature)
);

create table tenant_settings (               -- replaces the old Config sheet (Key,Value)
  tenant_id uuid references tenants(id),
  key text, value jsonb,
  primary key (tenant_id, key)
);

create table field_definitions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants(id),     -- NULL = system/vertical default
  vertical_code text references verticals(code),
  entity text not null,                      -- item | transaction | customer
  key text not null,
  label text not null,
  type text not null,
  required boolean default false,
  visible  boolean default true,
  options  jsonb,                            -- select choices, min/max, regex
  sort int default 0,
  unique nulls not distinct (tenant_id, vertical_code, entity, key)
);

create table tenant_branding (
  tenant_id uuid primary key references tenants(id),
  theme_code text not null default 'classic',
  logo_url text, favicon_url text, hero_image_url text,
  primary_color text, accent_color text, font text,
  tokens jsonb not null default '{}'         -- any further design tokens
);
```

### 5.4 Catalogue: one `items` table for products, services, plans, vehicle types

```sql
create table items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  category_id uuid references categories(id),
  kind text not null check (kind in ('product','service','plan','ride_type')),
  name text not null, name_local text, description text,
  price numeric(10,2) not null, mrp numeric(10,2),
  unit text,                                 -- '1 kg', '30 min', 'month'
  duration_min int,                          -- services
  stock int,                                 -- NULL = not tracked
  image_url text,
  is_active boolean not null default true,
  sort_order int not null default 0,
  attributes jsonb not null default '{}',    -- vertical-specific, validated by field_definitions
  search tsvector generated always as (to_tsvector('simple', coalesce(name,'')||' '||coalesce(name_local,''))) stored,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create index items_list  on items (tenant_id, is_active, category_id, sort_order);
create index items_attr  on items using gin (attributes jsonb_path_ops);
create index items_search on items using gin (search);
```
Your CSV columns map directly: `name,hindiname,category,price,mrp,unit,description,image,stock,sortorder` -> real columns; `veg,bestseller,combo,quickqty,rating,prepTime,serves,sizes,addons,spicy` -> `attributes`.

Variants (`Single:79 Double:139`) and addons (`Extra Cheese:25`) -> `item_variants`, `item_addons` child tables (replaces the string-packed cells).

### 5.5 Availability (appointment / booking / rides)

```sql
create table resources (                     -- chair, room, seat, vehicle, trainer
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  name text not null, kind text, capacity int default 1, attributes jsonb default '{}'
);
create table availability_rules (            -- weekly pattern
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null, resource_id uuid, staff_id uuid,
  weekday smallint check (weekday between 0 and 6),
  start_time time not null, end_time time not null, slot_minutes int not null default 30
);
create table availability_exceptions (       -- holidays, leave, extra hours
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null, resource_id uuid, staff_id uuid,
  on_date date not null, is_closed boolean default true, start_time time, end_time time
);
```
Compute free slots = rules - exceptions - existing bookings. Do not pre-create slot rows for years ahead; generate on demand and cache.

### 5.6 Transactions: one table for order / booking / membership / ride

```sql
create table customers (                     -- global person
  id uuid primary key default gen_random_uuid(),
  phone text unique,                         -- E.164, verified
  email text unique,
  name text, created_at timestamptz default now()
);
create table tenant_customers (              -- vendor's view of that person
  tenant_id uuid references tenants(id),
  customer_id uuid references customers(id),
  tags text[], notes text, marketing_consent boolean default false,
  first_seen timestamptz default now(), last_seen timestamptz,
  total_spent numeric(12,2) default 0, visit_count int default 0,   -- denormalized, updated by trigger/job
  primary key (tenant_id, customer_id)
);
create table customer_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id),
  label text, line1 text, line2 text, city text, pincode text, lat numeric(9,6), lng numeric(9,6)
);

create table transactions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  public_ref text not null,                  -- 'ORD-ML4K2X' shown to humans (keep your format)
  kind text not null check (kind in ('order','appointment','membership','ride')),
  customer_id uuid not null references customers(id),
  status text not null,                      -- driven by per-kind state machine (see 5.7)
  scheduled_start timestamptz, scheduled_end timestamptz,   -- NULL for pure orders
  staff_id uuid, resource_id uuid,
  address_id uuid,                           -- delivery / pickup
  subtotal numeric(10,2), discount numeric(10,2) default 0, fees numeric(10,2) default 0,
  tax numeric(10,2) default 0, total numeric(10,2) not null,
  payment_status text not null default 'unpaid',
  attributes jsonb not null default '{}',    -- pickup/drop, vehicle no, notes, table no...
  created_at timestamptz not null default now(),
  unique (tenant_id, public_ref)
);
create index tx_tenant_status on transactions (tenant_id, status, created_at desc);
create index tx_customer      on transactions (customer_id, created_at desc);   -- "my history"
create index tx_schedule      on transactions (tenant_id, resource_id, scheduled_start);

create table transaction_lines (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references transactions(id) on delete cascade,
  tenant_id uuid not null,
  item_id uuid references items(id),
  name_snapshot text not null, price_snapshot numeric(10,2) not null,   -- freeze at purchase time
  qty numeric(10,3) not null default 1,
  options jsonb default '{}'                 -- chosen variant/addons
);
create table transaction_events (            -- audit/status history, append-only
  id bigint generated always as identity primary key,
  transaction_id uuid not null, tenant_id uuid not null,
  from_status text, to_status text, actor text, at timestamptz default now(), note text
);
```
Important: **snapshot** name and price on the line. Editing a menu price later must not change old orders.

Double-booking guard (appointments), enforced in the DB, not only in code:
```sql
create extension if not exists btree_gist;
alter table transactions add constraint no_double_book
  exclude using gist (
    tenant_id with =, resource_id with =,
    tstzrange(scheduled_start, scheduled_end) with &&
  ) where (kind='appointment' and status not in ('cancelled','no_show'));
```

### 5.7 Status per kind (state machines in config, not code branches)
- order: `placed -> accepted -> preparing -> out_for_delivery -> delivered | cancelled`
- appointment: `requested -> confirmed -> checked_in -> completed | cancelled | no_show`
- membership: `pending -> active -> expiring -> expired | cancelled` (+ `memberships` table: `start_date, end_date, plan_item_id, auto_renew`)
- ride: `requested -> assigned -> arrived -> in_progress -> completed | cancelled`

Store allowed transitions in `verticals.default_features` / a `status_flows` table so a new vertical needs data, not code.

### 5.8 Relationship summary

```
verticals 1─* tenants 1─* tenant_users
tenants 1─1 tenant_branding
tenants 1─* tenant_features / tenant_settings / field_definitions
tenants 1─* subscriptions *─1 plans ; subscriptions 1─* subscription_invoices
tenants 1─* categories 1─* items 1─* item_variants / item_addons
tenants 1─* staff, resources, availability_rules, availability_exceptions
customers 1─* tenant_customers *─1 tenants
customers 1─* customer_addresses
tenants 1─* transactions *─1 customers
transactions 1─* transaction_lines *─1 items
transactions 1─* transaction_events, payments
transactions (appointment) *─1 staff / resource
```

---

## 6. Speed and scalability

1. **Index for the real queries**, all starting with `tenant_id`:
   - storefront menu: `items (tenant_id, is_active, category_id, sort_order)`
   - dashboard live orders: `transactions (tenant_id, status, created_at desc)`
   - customer history: `transactions (customer_id, created_at desc)`
   - renewal job: partial index on `subscriptions(current_period_end)`
2. **Read path for storefronts is read-mostly** -> cache the menu+config JSON per tenant (CDN / Vercel edge cache, 30-60 s, purge on edit). The DB never sees storefront browsing load.
3. **Pagination by keyset** (`where created_at < $last order by created_at desc limit 50`), never `OFFSET` on big tables.
4. **Connection pooling**: use the provider's pooler (Supabase pgBouncer port 6543 / Neon pooled string). Serverless functions without pooling exhaust connections first.
5. **Denormalize counters** (`total_spent`, `visit_count`) via trigger or nightly job so dashboards do not aggregate millions of rows.
6. **Partition `transactions` and `transaction_events` by month** only once past ~10-50M rows. Not before.
7. **Reporting**: nightly rollup table `daily_stats(tenant_id, day, orders, revenue, ...)`.
8. **Background jobs** (renewals, reminders, expiry): `pg_cron` or a scheduled function, not browser timers.
9. Realtime new-order alerts: Supabase Realtime / Postgres LISTEN-NOTIFY instead of polling the sheet.

Rough capacity: a single free Postgres comfortably handles thousands of small tenants; the first bottleneck is the free-tier storage cap (500 MB), not CPU.

---

## 7. UI: consistent across verticals, themable per vendor

**Design-token approach.** One component library, zero per-vertical forks.

- **Tokens** (CSS variables): `--color-primary, --color-accent, --radius, --font-body, --font-heading, --spacing`. Loaded from `tenant_branding` at runtime into `:root`.
- **Themes** = named token bundles (`classic`, `dark`, `minimal`, `bold`). Tenant picks theme, then overrides colour/logo/hero.
- **Layout blocks** (components) shared by all verticals: Header(logo), Hero(image,tagline), CategoryTabs, ItemCard, ServicePicker, StaffPicker, SlotPicker, Cart/Checkout, MyHistory, Footer.
- **Vertical decides which blocks appear and in what order** (`vertical_templates.layout` JSON):
  - fast food: Hero -> CategoryTabs -> ItemCard grid -> Cart
  - salon: Hero -> ServicePicker -> StaffPicker -> SlotPicker -> Confirm
  - gym: Hero -> PlanCards -> Checkout
  - cab: LocationPicker -> RideTypeCards -> Quote -> Confirm
- **Configurable per tenant**: logo, hero image, brand colour, item image shown yes/no, price shown yes/no (`tenant_features.show_price` – useful for "call for quote" services), currency, language, open/close hours.
- Keep Hindi/local-name fields (`name_local`) – already a StorePro strength.

---

## 8. Backend/API layer (decision)

Today the browser talks straight to Google Sheets (no auth, PIN in client). With Postgres, **do not expose the DB directly to the browser** except through RLS-protected, auth'd paths.

Recommended minimal stack (all free tier):
- **DB + Auth + Realtime + Storage:** Supabase (500 MB DB, phone/email auth, image storage, RLS). Alternative: Neon (Postgres only) + your own auth.
- **API:** Supabase auto REST for reads under RLS + a few **Edge Functions / Vercel serverless functions** for writes that need logic (place order, book slot, renew subscription, verify payment).
- **Frontend:** keep static HTML on Vercel for now; migrate to one shared JS module, later optionally Next.js/SvelteKit.
- **Payments:** Razorpay (vendor-subscription + customer UPI), webhooks hit a serverless function that updates `payments`/`subscription_invoices`.
- **Notifications:** keep Cloudflare push worker; add WhatsApp link/click-to-chat first, WhatsApp Business API later.

Real auth replaces the client-side PIN: vendor logs in (`tenant_users`, roles `owner|staff`), every request carries a JWT with `tenant_id`, RLS enforces it.

---

## 9. Step-by-step plan (Excel/Sheets -> Postgres, then generalize)

### Phase 0 – Prepare (1-2 days)
1. Freeze current Sheets app as "v1" tag; keep it live.
2. Inventory all Config keys and Product columns across the 5 templates (use `templates/*.csv` – already done above in §5.4).
3. Create Supabase (or Neon) project; note connection strings. Store secrets in Vercel env vars, never in HTML.

### Phase 1 – Schema (2-3 days)
4. Create migrations folder `db/migrations/0001_init.sql` from §5 (platform, tenants, items, customers, transactions).
5. Enable RLS on every tenant table; write policies.
6. Seed `verticals` (fastfood, restaurant, dhaba, meat, grocery now; salon, gym, cab later) and `plans`.
7. Seed `field_definitions` per vertical from existing CSV columns.

### Phase 2 – Data migration script (2-3 days)
8. Write `scripts/migrate-sheets-to-pg.js`:
   - read Master Registry `Stores` tab -> `tenants` (+ `tenant_addresses`)
   - per tenant: `Config` (Key,Value) -> `tenant_settings` + `tenant_branding` (+ `tenant_features` from yes/no keys)
   - `Products` -> `categories` + `items` (+ `attributes`, split `sizes`/`addons` strings into child tables)
   - `Orders` -> `customers` (dedupe by normalized phone) + `transactions` + `transaction_lines`
   - `Offers` -> `offers`
9. Run on a copy; reconcile counts and revenue totals per tenant (script prints a diff report). Keep `legacy_sheet_id` on `tenants` for rollback.

### Phase 3 – API + storefront switch (1-2 weeks)
10. Build serverless endpoints: `GET /store/:slug` (config+menu, cached), `POST /orders`, `GET /orders/mine`, vendor `PATCH /orders/:id/status`, item CRUD.
11. Replace `gviz` JSONP reads and `<img>`-GET writes in `store.html`, `fastfood.html`, `restaurant.html`, `dhaba.html`, `meatshop.html` and `dashboard-v2.html` with these calls. Do **one template first** (meatshop), verify, then the rest.
12. Replace PIN gate with vendor login (phone OTP or email magic link).
13. Bump `CACHE_NAME` in `sw.js` on each release (existing convention).
14. Run Sheets and Postgres in parallel for one release (dual-write) and compare, then cut over.

### Phase 4 – Customer history (3-5 days)
15. Phone OTP login on storefront; `My Orders` page reads `transactions where customer_id = me`.
16. Saved addresses from `customer_addresses`.

### Phase 5 – Vendor billing (1 week)
17. `subscriptions` + Razorpay subscription/webhook; daily job flags `past_due` and suspends after grace period; renewal reminders 7/3/1 days before `current_period_end`.
18. Admin panel (`admin.html`) reads `tenants/subscriptions/invoices` instead of the Registry sheet.

### Phase 6 – Second engine: APPOINTMENT (2-3 weeks)
19. Add `staff`, `resources`, `availability_*`, slot-generation function, double-booking exclusion constraint.
20. Add `salon` and `dentist` verticals as *data*: vertical row + field definitions + layout. If this needs new code beyond the SlotPicker/StaffPicker blocks, the abstraction is wrong – fix it before adding more verticals.

### Phase 7 – Membership (gym/study point) then Ride (cab)
21. Membership: `memberships` table, plan checkout, renewal reminders reuse Phase 5 machinery.
22. Ride: last, it is the most different (live location, driver assignment, pricing). Consider integrating a third-party instead of building.

### Phase 8 – Harden
23. Backups (Supabase daily; plus weekly `pg_dump` to cloud storage), uptime check, error logging (Sentry free), rate limiting on OTP and order endpoints.
24. Indexes review via `pg_stat_statements`; load-test the storefront endpoint.

---

## 10. Free-tier Postgres options

| Provider | Free limits (verify current) | Notes |
|---|---|---|
| **Supabase** | ~500 MB DB, auth, storage 1 GB, realtime | Best all-in-one for this project; project pauses after ~1 week inactivity on free plan |
| **Neon** | ~0.5 GB, autosuspend, branching | Pure Postgres; great for dev branches; bring your own auth |
| Railway / Render | small trial credit / free DB expires | Not reliable for production |
| Self-host (Docker on a VPS) | cost of VPS | Full control, you own backups |

Free tiers pause/limit; plan to move to a paid tier (~$10-25/month) by the time you have paying vendors.

---

## 11. Local development: end-to-end run

```bash
# 1. Postgres locally (or use Supabase CLI)
docker run -d --name storepro-pg -e POSTGRES_PASSWORD=dev -p 5432:5432 postgres:16

# 2. Apply schema
psql postgresql://postgres:dev@localhost:5432/postgres -f db/migrations/0001_init.sql
psql ... -f db/seed/verticals.sql

# 3. Migrate existing sheets (dry-run first)
node scripts/migrate-sheets-to-pg.js --dry-run
node scripts/migrate-sheets-to-pg.js

# 4. Run API + static site
vercel dev            # serves static HTML + /api functions
# open http://localhost:3000/meatshop.html?store=sharma-meat-gurugram
```

Environment variables (Vercel / `.env.local`, never committed): `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY` (server only), `RAZORPAY_KEY_ID/SECRET`, `PUSH_SECRET`.

---

## 12. Decisions summary (cheat sheet)

| Question | Decision |
|---|---|
| Table per business type? | No. 4 engines, shared tables, `kind` column |
| Customer identity | Verified phone (E.164), optional email; global `customers` + per-vendor `tenant_customers` |
| Same columns across verticals? | Yes ~80%; real typed columns |
| Different columns? | `attributes jsonb` + `field_definitions` |
| Runtime custom columns? | Yes, as **field definitions + JSONB**, never runtime `ALTER TABLE` |
| Hide a column per vendor? | `field_definitions.visible` / `tenant_features`; resolution tenant > vertical > platform; enforce on API too |
| Multi-tenancy | Shared schema, `tenant_id` first in every index, RLS |
| Fast reads | Tenant-first composite indexes, edge-cached storefront JSON, keyset paging, pooling, rollup tables |
| Scale | Add partitioning/read replica only past tens of millions of rows |
| UI consistency | Design tokens + shared blocks + per-vertical layout config |
| Subscription/renewal records | `subscriptions` + `subscription_invoices`, append-only history, partial index on period end |
| Price history safety | Snapshot name/price into `transaction_lines` |
| Auth | Replace client-side PIN with real login + JWT tenant claim |

## 13. Risks and open questions
- Free-tier pausing/limits -> budget for paid tier before onboarding paying vendors.
- Phone OTP costs (SMS) – WhatsApp/Firebase/Supabase options differ; check pricing for India (DLT registration is required for SMS in India).
- Payments/GST: decide if StorePro handles customer payments (needs marketplace/KYC) or just records UPI/cash.
- Cab/ride is a different product (live tracking, drivers, safety/regulation). Treat as a separate phase or integrate.
- Medical (dentist) data is sensitive; keep notes minimal, encrypt at rest, add consent and retention policy.
- Existing audit items in [READINESS_AUDIT.md](READINESS_AUDIT.md) (print-receipt hardcode, `kirana_cart` localStorage collision) should be fixed in the migration, not carried over.
