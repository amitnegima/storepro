-- ================================================================
-- STOREPRO — SUPABASE POSTGRES SCHEMA
-- docs/archive/supabase-schema.sql
--
-- Architecture:
--   Layer 1 (Core)    — tenants, catalog_items, transactions,
--                        transaction_items, customers, offers
--   Layer 2 (Modules) — appointments, memberships, seats, inventory
--   Layer 3 (Config)  — tenant_config (key-value), tenant_modules
--
-- All tables have RLS enabled. The browser sets:
--   set_config('app.tenant_slug', 'vikey-cafe-sector58', true)
-- before every query so each store only sees its own rows.
-- ================================================================


-- ================================================================
-- EXTENSIONS
-- ================================================================

create extension if not exists "pgcrypto";    -- gen_random_uuid()
create extension if not exists "pg_trgm";     -- fuzzy product search


-- ================================================================
-- LAYER 0 — TENANTS  (one row per store)
-- Replaces: Master Registry "Stores" tab (35 columns)
-- Rule: if EVERY store type needs the field → column here.
--       if only SOME stores need it → tenant_config key-value.
-- ================================================================

create table tenants (
  id                    uuid primary key default gen_random_uuid(),

  -- identity
  slug                  text unique not null,      -- URL key, e.g. "shri-balaji-fastfood"
  shop_name             text not null,
  shop_name_local       text,                      -- Hindi / regional
  owner_name            text,
  owner_phone           text,
  shop_type             text,                      -- FastFood | Restaurant | Dhaba | Cafe | Library | Gym | ...
  template              text,                      -- store | fastfood | restaurant | dhaba | meatshop | library

  -- contact
  city                  text,
  address               text,
  email                 text,
  phone                 text,
  whatsapp              text,

  -- branding
  logo                  text,
  brand_color           text        default '#0c831f',
  tagline               text,
  hero_tagline          text,

  -- operations
  business_hours        text        default '9:00-22:00',
  language              text        default 'en',
  accepting_orders      boolean     default true,
  store_open            boolean     default true,

  -- payments
  upi                   text,
  currency              text        default '₹',
  min_order             numeric(10,2) default 199,
  delivery_fee          numeric(10,2) default 30,
  free_delivery_above   numeric(10,2) default 499,
  packing_fee           numeric(10,2) default 0,

  -- subscription / SaaS billing
  plan                  text        default 'Starter',   -- Starter | Pro
  plan_expiry           date,
  trial_ends_at         date,
  monthly_fee           numeric(10,2),

  -- directory flags
  active                boolean     default true,
  public                boolean     default false,
  verified              boolean     default false,
  featured              boolean     default false,
  status                text        default 'Active',    -- Active | Inactive | Suspended

  -- links (kept for legacy redirect support)
  url                   text,
  dashboard_url         text,
  script_url            text,                            -- legacy Apps Script URL

  -- computed analytics (updated by edge function on each order)
  last_order_at         timestamptz,
  total_orders          integer     default 0,
  total_revenue         numeric(14,2) default 0,
  rating                numeric(3,2) default 0,
  review_count          integer     default 0,

  created_at            timestamptz default now(),
  updated_at            timestamptz default now()
);


-- ================================================================
-- LAYER 3A — TENANT CONFIG  (key-value escape hatch)
-- Replaces: Config tab in each store's Google Sheet.
-- Stores integration secrets, feature flags, vertical-specific
-- settings that don't belong as columns on tenants.
-- ================================================================

create table tenant_config (
  id          bigint      generated always as identity primary key,
  tenant_id   uuid        not null references tenants(id) on delete cascade,
  key         text        not null,     -- case-insensitive in app (normalize on write)
  value       text,
  updated_at  timestamptz default now(),
  unique(tenant_id, key)
);


-- ================================================================
-- LAYER 3B — TENANT MODULES  (which features a store has enabled)
-- Each module name maps to a UI tab + set of backend behaviours.
-- Adding a new vertical = insert a new module name. No migrations.
-- ================================================================

create table tenant_modules (
  tenant_id   uuid   not null references tenants(id) on delete cascade,
  module      text   not null,
  -- known modules: food_ordering | library | gym | appointments
  --                inventory | complaints | broadcast | seats
  enabled     boolean default true,
  settings    jsonb   default '{}',   -- module-level overrides
  primary key (tenant_id, module)
);


-- ================================================================
-- LAYER 1A — CATALOG ITEMS  ("what you sell")
-- Replaces: Products/Menu tab + library Plans tab
--
-- item_type controls how the UI renders the item:
--   product  → has price, unit, image  (food / grocery / pharmacy)
--   plan     → has price, duration_days (library / gym membership)
--   service  → has price, duration_mins (salon / clinic)
--   slot     → has scheduled_at        (class / appointment slot)
-- ================================================================

create table catalog_items (
  id            uuid        primary key default gen_random_uuid(),
  tenant_id     uuid        not null references tenants(id) on delete cascade,

  -- universal fields
  name          text        not null,
  name_local    text,                    -- Hindi / regional
  item_type     text        not null default 'product',
  category      text,
  subcategory   text,
  price         numeric(10,2),
  mrp           numeric(10,2),           -- strike-through price
  unit          text,                    -- "1 plate" | "per kg" | "per month" | "per session"
  description   text,
  image         text,
  stock         text        default 'in stock',
  active        boolean     default true,
  sort_order    integer     default 0,

  -- food-specific
  is_veg        boolean,
  is_bestseller boolean     default false,
  prep_time     text,
  serves        text,
  rating        numeric(3,2) default 0,

  -- plan/membership-specific
  duration_days integer,                 -- 1 | 7 | 30 | 90 | 180 | 365

  -- flexible vertical-specific data (sizes, addons, spicy level, etc.)
  metadata      jsonb       default '{}',
  -- examples:
  --   food:    {"sizes":"Half:50 Full:90","addons":"Cheese Dip:25","spicy":"Medium"}
  --   library: {"combo":"no","quickqty":"no"}
  --   gym:     {"trainer":"Rahul","batch":"Morning 6-8am"}

  created_at    timestamptz default now(),
  updated_at    timestamptz default now()
);

create index on catalog_items(tenant_id, item_type, active);
create index on catalog_items(tenant_id, category);
create index on catalog_items using gin(name gin_trgm_ops);   -- fuzzy search


-- ================================================================
-- LAYER 1B — CUSTOMERS
-- Replaces: the phone+name embedded in each Orders row.
-- profile_type:
--   guest  → name+phone only (food/cafe order)
--   member → full KYC in metadata (library, gym)
-- ================================================================

create table customers (
  id            uuid   primary key default gen_random_uuid(),
  tenant_id     uuid   not null references tenants(id) on delete cascade,

  name          text,
  phone         text,
  email         text,
  address       text,
  profile_type  text   default 'guest',   -- guest | member

  -- KYC fields live here — only populated for library/gym members
  -- dob, aadhar (last 4), father_name, preparation, exam_details,
  -- photo_url, aadhar_photo_url, emergency_contact, etc.
  metadata      jsonb  default '{}',

  created_at    timestamptz default now(),
  updated_at    timestamptz default now(),
  unique(tenant_id, phone)
);

create index on customers(tenant_id, profile_type);


-- ================================================================
-- LAYER 1C — TRANSACTIONS  ("what happened")
-- Replaces: Orders tab (food) + Orders tab with library extension
--
-- txn_type maps to the business action:
--   order       → restaurant / fastfood / grocery purchase
--   enrollment  → library seat enrollment
--   membership  → gym / recurring subscription
--   appointment → salon / clinic booking
--
-- The same status machine applies; only the labels differ per type.
-- ================================================================

create table transactions (
  id              uuid        primary key default gen_random_uuid(),
  ref             text        unique not null,
  -- ORD-<base36> for orders, ENR-<base36> for enrollments, APT-<base36> for appointments
  tenant_id       uuid        not null references tenants(id) on delete cascade,
  customer_id     uuid        references customers(id) on delete set null,

  txn_type        text        not null default 'order',
  status          text        default 'New',
  -- order:       New → Confirmed → Preparing → Ready → Out for Delivery → Delivered | Cancelled
  -- enrollment:  Pending → Active → Expired | Rejected
  -- appointment: Scheduled → Confirmed → Done | Cancelled

  mode            text,
  -- order:       PICKUP | DELIVERY
  -- enrollment:  WALK-IN | ONLINE
  -- appointment: IN-STORE | HOME-VISIT

  total           numeric(10,2),
  payment_method  text        default 'COD',   -- COD | UPI | Card | Cash

  notes           text,                        -- customer-facing notes
  staff_notes     text,                        -- shopkeeper internal notes
  eta             text,                        -- "30 min (~3:45 PM)" for orders

  -- time-bounded transactions (enrollment / membership / appointment)
  scheduled_at    timestamptz,                 -- appointment start
  valid_from      date,                        -- enrollment/membership start
  valid_until     timestamptz,                 -- enrollment/membership expiry

  -- physical location (library seat / cafe table)
  seat            text,                        -- "A3" | "Table 4"
  shift           text,                        -- "Morning 6am-2pm" (library)

  -- review (attached to the transaction, not the product)
  review_stars    smallint    check (review_stars between 1 and 5),
  review_text     text,
  reviewed_at     timestamptz,

  -- any extra fields that don't fit the columns above
  metadata        jsonb       default '{}',
  -- examples:
  --   library:     {"preparation":"NEET","exam_details":"2026 attempt"}
  --   gym:         {"trainer":"Rahul","batch":"Morning","locker":"L-07"}
  --   appointment: {"stylist":"Priya","service":"Haircut+Beard"}

  created_at      timestamptz default now(),
  updated_at      timestamptz default now()
);

create index on transactions(tenant_id, txn_type, created_at desc);
create index on transactions(tenant_id, status);
create index on transactions(tenant_id, customer_id);
create index on transactions(tenant_id, valid_until) where valid_until is not null;


-- ================================================================
-- LAYER 1D — TRANSACTION ITEMS  (line items)
-- Replaces: "Items" text column "2x Biryani = ₹500"
-- Now normalized — each item is its own row.
-- ================================================================

create table transaction_items (
  id          bigint      generated always as identity primary key,
  txn_id      uuid        not null references transactions(id) on delete cascade,
  item_id     uuid        references catalog_items(id) on delete set null,
  name        text        not null,        -- snapshot of name at purchase time
  qty         integer     not null default 1,
  price       numeric(10,2),               -- snapshot of price at purchase time
  size        text,                        -- selected size label ("Full", "Half")
  addons      jsonb                        -- [{"label":"Cheese Dip","price":25}]
);

create index on transaction_items(txn_id);


-- ================================================================
-- LAYER 1E — OFFERS  (promo codes)
-- Replaces: Offers tab in each store's Google Sheet
-- ================================================================

create table offers (
  id          uuid        primary key default gen_random_uuid(),
  tenant_id   uuid        not null references tenants(id) on delete cascade,
  code        text        not null,
  description text,
  discount    numeric(10,2),
  min_order   numeric(10,2),
  active      boolean     default true,
  created_at  timestamptz default now(),
  unique(tenant_id, code)
);


-- ================================================================
-- LAYER 2 — OPTIONAL MODULES
-- Only created when the module is enabled for a tenant.
-- ================================================================

-- SEATS — physical seat map (library reading room, cafe tables, gym stations)
create table seats (
  id          uuid    primary key default gen_random_uuid(),
  tenant_id   uuid    not null references tenants(id) on delete cascade,
  label       text    not null,           -- "A1", "B3", "Table-5", "Treadmill-2"
  section     text,                       -- "AC Wing", "Non-AC", "Ground Floor"
  shift       text,                       -- "Morning" | "Evening" | "Full Day"
  status      text    default 'available', -- available | occupied | reserved | maintenance
  member_id   uuid    references customers(id) on delete set null,
  notes       text,
  unique(tenant_id, label, shift)
);

-- COMPLAINTS — customer grievance tracking
create table complaints (
  id          uuid        primary key default gen_random_uuid(),
  tenant_id   uuid        not null references tenants(id) on delete cascade,
  customer_id uuid        references customers(id) on delete set null,
  created_at  timestamptz default now(),
  category    text,       -- "Cleanliness" | "Staff" | "Food Quality" | "Facilities"
  priority    text        default 'Medium',   -- Low | Medium | High
  subject     text,
  description text,
  rating      smallint,
  status      text        default 'Open',     -- Open | In Progress | Resolved | Closed
  resolved_at timestamptz,
  notes       text
);

-- ONBOARDING REQUESTS — new store sign-up applications
create table onboarding_requests (
  id           uuid        primary key default gen_random_uuid(),
  request_ref  text        unique,
  received_at  timestamptz default now(),
  status       text        default 'Pending',  -- Pending | Approved | Rejected
  shop_name    text,
  owner_name   text,
  phone        text,
  shop_type    text,
  city         text,
  email        text,
  notes        text,
  processed_at timestamptz,
  slug         text                            -- assigned slug after approval
);


-- ================================================================
-- ROW LEVEL SECURITY
-- Pattern: browser passes ?store=<slug>. The JS client does:
--   supabase.rpc('set_tenant', { slug: 'vikey-cafe-sector58' })
-- which calls set_config('app.tenant_slug', slug, true).
-- Every policy below reads that setting.
-- ================================================================

alter table catalog_items    enable row level security;
alter table transactions     enable row level security;
alter table transaction_items enable row level security;
alter table customers        enable row level security;
alter table offers           enable row level security;
alter table tenant_config    enable row level security;
alter table seats            enable row level security;
alter table complaints       enable row level security;

-- helper function used by every policy
create or replace function current_tenant_id() returns uuid as $$
  select id from tenants
  where slug = current_setting('app.tenant_slug', true)
$$ language sql stable security definer;

-- customers: read own store's customers
create policy "tenant read customers"
  on customers for select
  using (tenant_id = current_tenant_id());

-- catalog_items: public read (storefront), write only for authenticated shopkeeper
create policy "public read catalog"
  on catalog_items for select
  using (tenant_id = current_tenant_id() and active = true);

-- transactions: read + write own store only
create policy "tenant all transactions"
  on transactions for all
  using (tenant_id = current_tenant_id());

-- transaction_items: follow parent transaction
create policy "tenant read txn_items"
  on transaction_items for select
  using (
    txn_id in (
      select id from transactions where tenant_id = current_tenant_id()
    )
  );

-- offers: public read (for promo code validation at checkout)
create policy "public read offers"
  on offers for select
  using (tenant_id = current_tenant_id() and active = true);

-- tenant_config: read own store's config
create policy "tenant read config"
  on tenant_config for select
  using (tenant_id = current_tenant_id());


-- ================================================================
-- HELPER FUNCTION — set_tenant (called once per page load)
-- ================================================================

create or replace function set_tenant(slug text)
returns void as $$
begin
  perform set_config('app.tenant_slug', slug, true);
end;
$$ language plpgsql security definer;


-- ================================================================
-- TRIGGERS — auto-update updated_at
-- ================================================================

create or replace function touch_updated_at()
returns trigger as $$
begin new.updated_at = now(); return new; end;
$$ language plpgsql;

create trigger trg_tenants_updated
  before update on tenants
  for each row execute function touch_updated_at();

create trigger trg_catalog_updated
  before update on catalog_items
  for each row execute function touch_updated_at();

create trigger trg_txn_updated
  before update on transactions
  for each row execute function touch_updated_at();


-- ================================================================
-- INDEXES — analytics / admin queries
-- ================================================================

create index on transactions(tenant_id, created_at desc);
create index on transactions(tenant_id, valid_until) where valid_until is not null;
create index on customers(tenant_id, phone);
create index on tenant_config(tenant_id, key);
create index on seats(tenant_id, status);
create index on offers(tenant_id, active);


-- ================================================================
-- ================================================================
-- MOCK DATA
-- Based on real stores already configured in StorePro.
-- Covers 4 tenants: fast food, cafe (South Indian), cafe (campus),
-- and library — enough to see how one schema handles all types.
-- ================================================================
-- ================================================================


-- ================================================================
-- TENANTS
-- ================================================================

insert into tenants (
  id, slug, shop_name, shop_name_local, owner_name, shop_type, template,
  city, address, phone, whatsapp,
  brand_color, tagline, hero_tagline, business_hours, language,
  min_order, delivery_fee, free_delivery_above, packing_fee,
  upi, currency, plan, active, public, verified, featured,
  rating, review_count, total_orders
) values

-- 1. Shri Balaji Fast Food Corner (Gurugram) — FastFood template
(
  'a1000000-0000-0000-0000-000000000001',
  'shri-balaji-fastfood',
  'Shri Balaji Fast Food Corner', null,
  'Balaji Owner', 'Fast Food', 'fastfood',
  'Gurugram', 'Shop No. 4, Surat Nagar Phase 1, Opp. Zara Aavaas, Gurugram - 122001',
  '919711402685', '919711402685',
  '#16a34a', 'Jai Shri Balaji Maharaj — Fresh · Hygienic · Great Taste',
  'स्वाद अच्छा है !', '11:00-23:00', 'en',
  99, 0, 0, 10,
  null, '₹', 'Pro', true, true, true, true,
  4.5, 210, 1840
),

-- 2. Vikey Cafe (Gurugram) — Cafe / South Indian + Chinese
(
  'a2000000-0000-0000-0000-000000000002',
  'vikey-cafe-sector58',
  'Vikey Cafe', null,
  'Vikey Owner', 'Cafe', 'restaurant',
  'Gurugram', 'Magnum Tower-B, Ground Floor, Sector 58, Gurugram',
  '919871781600', '919871781600',
  '#8b1a1a', 'Chinese · South Indian · Snacks — fresh & hot',
  'Chinese · South Indian · Snacks — fresh & hot', '9:00-22:00', 'en',
  200, 0, 200, 0,
  null, '₹', 'Pro', true, true, true, false,
  4.5, 95, 620
),

-- 3. HotSpring Hot Pizza Cafe (Srinagar, Uttarakhand) — campus cafe
(
  'a3000000-0000-0000-0000-000000000003',
  'hotspring-cafe-srinagar',
  'HotSpring Hot Pizza Cafe', 'हॉटस्प्रिंग हॉट पिज़्ज़ा कैफ़े',
  'HotSpring Owner', 'Cafe', 'restaurant',
  'Srinagar', 'Near PRESHA Institute, Dang Dang, Near HNB Birla Campus, Srinagar, Uttarakhand',
  '919548578080', '919548578080',
  '#a93226', 'A taste of perfection',
  'Chinese · Momos · Rolls · Thukpa — fresh & hot', '11:00-22:00', 'en',
  150, 0, 200, 0,
  null, '₹', 'Starter', true, true, false, false,
  4.5, 84, 312
),

-- 4. The Study Point Library (Srinagar, Uttarakhand) — Library / enrollment
(
  'a4000000-0000-0000-0000-000000000004',
  'study-point-library',
  'The Study Point Library', 'थे स्टडी पॉइंट लाइब्रेरी',
  'Library Owner', 'Library', 'library',
  'Srinagar', 'Aithana Band Road, Daang Road, Srinagar, Uttarakhand 246174',
  '917889895182', '917889895182',
  '#0f766e', 'Peaceful · Quiet · 24/7',
  'Calm · Quiet · Always Open', '00:00-23:59', 'en',
  0, 0, 0, 0,
  null, '₹', 'Pro', true, true, true, true,
  5.0, 12, 148
);


-- ================================================================
-- TENANT MODULES
-- ================================================================

insert into tenant_modules (tenant_id, module, enabled, settings) values

-- Shri Balaji: food ordering only
('a1000000-0000-0000-0000-000000000001', 'food_ordering', true, '{"veg_only":true}'),

-- Vikey Cafe: food ordering + daily specials
('a2000000-0000-0000-0000-000000000002', 'food_ordering', true, '{}'),
('a2000000-0000-0000-0000-000000000002', 'daily_special', true, '{}'),

-- HotSpring Cafe: food ordering
('a3000000-0000-0000-0000-000000000003', 'food_ordering', true, '{"non_veg":true}'),

-- Study Point: library enrollment + seat management + complaints
('a4000000-0000-0000-0000-000000000004', 'library',       true, '{"require_approval":false,"open_24x7":true}'),
('a4000000-0000-0000-0000-000000000004', 'seats',         true, '{"capacity":40,"scarcity_threshold":60}'),
('a4000000-0000-0000-0000-000000000004', 'complaints',    true, '{}');


-- ================================================================
-- TENANT CONFIG (integration secrets + vertical-specific keys)
-- Only keys that don't belong as a column on tenants.
-- ================================================================

insert into tenant_config (tenant_id, key, value) values

-- Shri Balaji
('a1000000-0000-0000-0000-000000000001', 'telegram_bot_token',   'REPLACE_BOT_TOKEN'),
('a1000000-0000-0000-0000-000000000001', 'telegram_chat_id',     'REPLACE_CHAT_ID'),
('a1000000-0000-0000-0000-000000000001', 'push_secret',          'REPLACE_PUSH_SECRET'),
('a1000000-0000-0000-0000-000000000001', 'dashboard_pin_hash',   'REPLACE_SHA256_OF_PIN'),
('a1000000-0000-0000-0000-000000000001', 'veg_only',             'yes'),
('a1000000-0000-0000-0000-000000000001', 'announcement',         'Free Home Delivery on all orders!'),
('a1000000-0000-0000-0000-000000000001', 'search_hint',          'Search noodles momos burger...'),
('a1000000-0000-0000-0000-000000000001', 'gstin',                null),

-- Vikey Cafe
('a2000000-0000-0000-0000-000000000002', 'telegram_bot_token',   'REPLACE_BOT_TOKEN'),
('a2000000-0000-0000-0000-000000000002', 'telegram_chat_id',     'REPLACE_CHAT_ID'),
('a2000000-0000-0000-0000-000000000002', 'push_secret',          'REPLACE_PUSH_SECRET'),
('a2000000-0000-0000-0000-000000000002', 'dashboard_pin_hash',   'REPLACE_SHA256_OF_PIN'),
('a2000000-0000-0000-0000-000000000002', 'daily_special',        'Thali — Dosa + Sambar + Idli + Vada'),
('a2000000-0000-0000-0000-000000000002', 'daily_special_price',  '150'),
('a2000000-0000-0000-0000-000000000002', 'search_hint',          'Search dosa noodles maggi samosa...'),

-- HotSpring Cafe
('a3000000-0000-0000-0000-000000000003', 'push_secret',          'REPLACE_PUSH_SECRET'),
('a3000000-0000-0000-0000-000000000003', 'dashboard_pin_hash',   'REPLACE_SHA256_OF_PIN'),
('a3000000-0000-0000-0000-000000000003', 'daily_special',        'Chicken Thukpa'),
('a3000000-0000-0000-0000-000000000003', 'daily_special_price',  '120'),
('a3000000-0000-0000-0000-000000000003', 'search_hint',          'Search momos noodles rolls thukpa...'),
('a3000000-0000-0000-0000-000000000003', 'year_open',            '2022'),

-- Study Point Library
('a4000000-0000-0000-0000-000000000004', 'telegram_bot_token',   'REPLACE_BOT_TOKEN'),
('a4000000-0000-0000-0000-000000000004', 'telegram_chat_id',     'REPLACE_CHAT_ID'),
('a4000000-0000-0000-0000-000000000004', 'push_secret',          'REPLACE_PUSH_SECRET'),
('a4000000-0000-0000-0000-000000000004', 'dashboard_pin_hash',   'REPLACE_SHA256_OF_PIN'),
('a4000000-0000-0000-0000-000000000004', 'seat_capacity',        '40'),
('a4000000-0000-0000-0000-000000000004', 'show_seats_left',      'yes'),
('a4000000-0000-0000-0000-000000000004', 'require_id_details',   'optional'),
('a4000000-0000-0000-0000-000000000004', 'require_dob',          'no'),
('a4000000-0000-0000-0000-000000000004', 'require_guardian',     'no'),
('a4000000-0000-0000-0000-000000000004', 'open_24x7',            'yes'),
('a4000000-0000-0000-0000-000000000004', 'enroll_policy',        'Walk in any time · Pay first month to confirm seat'),
('a4000000-0000-0000-0000-000000000004', 'plus_code',            '6Q9H+QV Srinagar'),
('a4000000-0000-0000-0000-000000000004', 'map_link',             'https://maps.app.goo.gl/cz3BcPKn529N1y929'),
('a4000000-0000-0000-0000-000000000004', 'google_maps_url',      'https://maps.app.goo.gl/cz3BcPKn529N1y929');


-- ================================================================
-- CATALOG ITEMS — Shri Balaji Fast Food (food products)
-- item_type = 'product', metadata stores sizes / addons / spicy
-- ================================================================

insert into catalog_items (
  id, tenant_id, name, name_local, item_type, category,
  price, mrp, unit, is_veg, is_bestseller, prep_time, serves, rating,
  sort_order, metadata
) values

-- Noodles
('b1010000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000001',
 'Veg Noodles','वेज नूडल्स','product','Noodles / Chowmein',
  50,null,'1 plate',true,false,'10 min','1',4.4, 1,
  '{"sizes":"Half:50 Full:90","spicy":"Medium"}'),

('b1010000-0000-0000-0000-000000000002','a1000000-0000-0000-0000-000000000001',
 'Hakka Noodles','हक्का नूडल्स','product','Noodles / Chowmein',
  70,null,'1 plate',true,true,'10 min','1',4.6, 2,
  '{"sizes":"Half:70 Full:110","spicy":"Medium"}'),

('b1010000-0000-0000-0000-000000000003','a1000000-0000-0000-0000-000000000001',
 'Schezwan Noodles','शेज़वान नूडल्स','product','Noodles / Chowmein',
  70,null,'1 plate',true,true,'10 min','1',4.6, 3,
  '{"sizes":"Half:70 Full:120","spicy":"Spicy"}'),

-- Momos
('b1020000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000001',
 'Veg Momos','वेज मोमोज़','product','Momos',
  40,null,'8 pcs',true,true,'12 min','1',4.7, 4,
  '{"sizes":"Half:40 Full:70","spicy":"Medium"}'),

('b1020000-0000-0000-0000-000000000002','a1000000-0000-0000-0000-000000000001',
 'Veg Kurkure Momos','वेज कुरकुरे मोमोज़','product','Momos',
  70,null,'8 pcs',true,true,'12 min','1',4.7, 5,
  '{"sizes":"Half:70 Full:110","spicy":"Medium"}'),

('b1020000-0000-0000-0000-000000000003','a1000000-0000-0000-0000-000000000001',
 'Paneer Steam Momos','पनीर स्टीम मोमोज़','product','Momos',
  70,null,'8 pcs',true,false,'12 min','1',4.6, 6,
  '{"sizes":"Half:70 Full:100","spicy":"Medium"}'),

-- Manchurian
('b1030000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000001',
 'Chilli Paneer','चिल्ली पनीर','product','Paneer & Chaap',
  80,null,'1 plate',true,true,'12 min','2',4.7, 7,
  '{"sizes":"Half:80 Full:150","spicy":"Spicy"}'),

('b1030000-0000-0000-0000-000000000002','a1000000-0000-0000-0000-000000000001',
 'Honey Chilli Potato','हनी चिल्ली पोटैटो','product','Paneer & Chaap',
  80,null,'1 plate',true,true,'10 min','2',4.6, 8,
  '{"sizes":"Half:80 Full:130","spicy":"Medium"}'),

-- Burgers
('b1040000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000001',
 'Spicy Paneer Cheese Burger','स्पाइसी पनीर चीज़ बर्गर','product','Burgers',
  130,null,'1 piece',true,true,'7 min','1',4.7, 9,
  '{"spicy":"Spicy"}'),

-- French Fries
('b1050000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000001',
 'French Fries','फ्रेंच फ्राइज़','product','Finger Food',
  90,null,'1 plate',true,false,'5 min','1-2',4.5, 10,
  '{"addons":"Cheese Dip:25","spicy":"Mild"}');


-- ================================================================
-- CATALOG ITEMS — Vikey Cafe (South Indian + Chinese)
-- ================================================================

insert into catalog_items (
  id, tenant_id, name, item_type, category,
  price, unit, is_veg, is_bestseller, prep_time, rating,
  sort_order, metadata
) values

('b2010000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000002',
 'Masala Dosa','product','Dosa',
  100,'1 dosa',true,true,'12 min',4.7, 1, '{}'),

('b2010000-0000-0000-0000-000000000002','a2000000-0000-0000-0000-000000000002',
 'Plain Dosa','product','Dosa',
  80,'1 dosa',true,true,'10 min',4.5, 2, '{}'),

('b2010000-0000-0000-0000-000000000003','a2000000-0000-0000-0000-000000000002',
 'Idli Sambar','product','Idli Vada Sambar',
  90,'2 idli',true,true,'8 min',4.6, 3, '{}'),

('b2020000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000002',
 'Special Thali','product','Thali',
  150,'1 thali',true,true,'15 min',4.8, 4,
  '{"description":"Dosa + Sambar + Idli + Vada — complete meal"}'),

('b2030000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000002',
 'Veg Fried Rice','product','Chinese',
  100,'1 plate',true,true,'15 min',4.5, 5, '{}'),

('b2030000-0000-0000-0000-000000000002','a2000000-0000-0000-0000-000000000002',
 'Chilli Chicken','product','Chinese',
  160,'1 plate',false,true,'18 min',4.6, 6, '{}'),

('b2040000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000002',
 'Plain Maggi','product','Maggi',
  50,'1 bowl',true,true,'8 min',4.3, 7, '{}'),

('b2050000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000002',
 'Samosa Chaat','product','Samosa & Patties',
  70,'1 plate',true,true,'5 min',4.5, 8, '{}');


-- ================================================================
-- CATALOG ITEMS — HotSpring Cafe (campus, Srinagar)
-- ================================================================

insert into catalog_items (
  id, tenant_id, name, item_type, category,
  price, unit, is_veg, is_bestseller, prep_time, rating,
  sort_order, metadata
) values

('b3010000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003',
 'Veg Momos','product','Momos',
  60,'8 pcs',true,true,'12 min',4.7, 1,
  '{"sizes":"Half:60 Full:100","spicy":"Medium"}'),

('b3010000-0000-0000-0000-000000000002','a3000000-0000-0000-0000-000000000003',
 'Chicken Momos','product','Momos',
  80,'8 pcs',false,true,'15 min',4.8, 2,
  '{"sizes":"Half:80 Full:130","spicy":"Medium"}'),

('b3020000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003',
 'Chicken Thukpa','product','Thukpa',
  120,'1 bowl',false,true,'15 min',4.8, 3,
  '{"description":"Hearty Tibetan-style noodle soup with chicken"}'),

('b3020000-0000-0000-0000-000000000002','a3000000-0000-0000-0000-000000000003',
 'Veg Thukpa','product','Thukpa',
  100,'1 bowl',true,false,'15 min',4.6, 4, '{}'),

('b3030000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003',
 'Singapuri Noodles','product','Noodles',
  140,'1 plate',true,false,'15 min',4.5, 5,
  '{"sizes":"Half:80 Full:140"}'),

('b3030000-0000-0000-0000-000000000002','a3000000-0000-0000-0000-000000000003',
 'Chilli Paneer','product','Chinese',
  130,'1 plate',true,true,'12 min',4.7, 6,
  '{"sizes":"Half:80 Full:130","spicy":"Spicy"}');


-- ================================================================
-- CATALOG ITEMS — Study Point Library (membership plans)
-- item_type = 'plan', duration_days drives expiry calculation
-- ================================================================

insert into catalog_items (
  id, tenant_id, name, name_local, item_type, category,
  price, mrp, unit, duration_days, is_bestseller, rating,
  sort_order, metadata
) values

('b4010000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000004',
 'Daily Pass','दैनिक पास','plan','Day Pass',
  50,80,'1 day',1,false,5.0, 1,
  '{"addons":"Locker:30"}'),

('b4010000-0000-0000-0000-000000000002','a4000000-0000-0000-0000-000000000004',
 'Weekly Pass','साप्ताहिक पास','plan','Weekly',
  300,400,'1 week',7,false,5.0, 2,
  '{"addons":"Locker:50"}'),

('b4020000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000004',
 'Monthly Standard','मासिक स्टैंडर्ड','plan','Monthly',
  999,1500,'1 month',30,true,5.0, 3,
  '{"addons":"Locker:100 AC seat:400","description":"Most popular · 24/7 access for 30 days · Wifi included"}'),

('b4020000-0000-0000-0000-000000000002','a4000000-0000-0000-0000-000000000004',
 'Monthly Reserved Seat','मासिक आरक्षित सीट','plan','Monthly',
  1499,2000,'1 month',30,true,5.0, 4,
  '{"addons":"Locker:100 AC seat:400","description":"Your seat reserved 24/7 — no one else uses it"}'),

('b4030000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000004',
 '3-Month Plan','3 महीने का प्लान','plan','Quarterly',
  2700,3500,'3 months',90,false,5.0, 5,
  '{"addons":"Locker:250 AC seat:1100"}'),

('b4030000-0000-0000-0000-000000000002','a4000000-0000-0000-0000-000000000004',
 '6-Month Plan','6 महीने का प्लान','plan','Half-yearly',
  4999,6500,'6 months',180,true,5.0, 6,
  '{"addons":"Locker:450 AC seat:2100"}'),

('b4040000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000004',
 'Annual Membership','वार्षिक सदस्यता','plan','Annual',
  8999,12000,'1 year',365,true,5.0, 7,
  '{"addons":"Locker:800 AC seat:4000","description":"Best value · 25% off vs monthly"}'),

('b4040000-0000-0000-0000-000000000002','a4000000-0000-0000-0000-000000000004',
 'Locker Only','केवल लॉकर','plan','Add-on',
  100,150,'1 month',30,false,5.0, 8, '{}'),

('b4040000-0000-0000-0000-000000000003','a4000000-0000-0000-0000-000000000004',
 'AC Seat Upgrade','AC सीट अपग्रेड','plan','Add-on',
  400,500,'1 month',30,false,5.0, 9, '{}');


-- ================================================================
-- CUSTOMERS
-- ================================================================

insert into customers (id, tenant_id, name, phone, email, address, profile_type, metadata) values

-- Shri Balaji customers (guest — food orders)
('c1000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000001',
 'Ramesh Kumar','9876543210',null,'Surat Nagar Phase 1, Gurugram','guest','{}'),

('c1000000-0000-0000-0000-000000000002','a1000000-0000-0000-0000-000000000001',
 'Sunita Devi','9811223344',null,'DLF Phase 2, Gurugram','guest','{}'),

('c1000000-0000-0000-0000-000000000003','a1000000-0000-0000-0000-000000000001',
 'Ajay Singh','9999001122',null,'Sector 45, Gurugram','guest','{}'),

-- Vikey Cafe customers
('c2000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000002',
 'Priya Sharma','9871234567',null,'Sector 58, Gurugram','guest','{}'),

('c2000000-0000-0000-0000-000000000002','a2000000-0000-0000-0000-000000000002',
 'Rohit Mehta','9811009988',null,'Sector 57, Gurugram','guest','{}'),

-- HotSpring Cafe customers
('c3000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003',
 'Anjali Kandari','9456123456',null,'Near HNB Campus, Srinagar','guest','{}'),

('c3000000-0000-0000-0000-000000000002','a3000000-0000-0000-0000-000000000003',
 'Pankaj Bisht','9412345678',null,'Srinagar Garhwal','guest','{}'),

-- Study Point Library members (full KYC in metadata)
('c4000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000004',
 'Rahul Parihar','9456789012','rahul.parihar@gmail.com',null,'member',
 '{"father_name":"Mohan Parihar","dob":"2004-03-15","aadhar_last4":"3412",
   "preparation":"NEET","exam_details":"NEET 2026 attempt","photo_url":null}'),

('c4000000-0000-0000-0000-000000000002','a4000000-0000-0000-0000-000000000004',
 'Priyanshu Panwar','9412567890','priyanshu@gmail.com',null,'member',
 '{"father_name":"Dinesh Panwar","dob":"2003-08-22","aadhar_last4":"7823",
   "preparation":"JEE","exam_details":"JEE Mains 2026","photo_url":null}'),

('c4000000-0000-0000-0000-000000000003','a4000000-0000-0000-0000-000000000004',
 'Krishna Negi','9412001234',null,null,'member',
 '{"preparation":"UPSC","aadhar_last4":"5599"}'),

('c4000000-0000-0000-0000-000000000004','a4000000-0000-0000-0000-000000000004',
 'Deepa Rawat','9456001234',null,null,'member',
 '{"preparation":"SSC CGL","aadhar_last4":"2211"}');


-- ================================================================
-- TRANSACTIONS — Shri Balaji food orders
-- txn_type = 'order', status machine: New → Delivered
-- ================================================================

insert into transactions (
  id, ref, tenant_id, customer_id, txn_type, status, mode,
  total, payment_method, notes, staff_notes, eta, review_stars, review_text, reviewed_at,
  created_at, updated_at
) values

-- Delivered order with review
('d1000000-0000-0000-0000-000000000001',
 'ORD-LKJ3H2',
 'a1000000-0000-0000-0000-000000000001',
 'c1000000-0000-0000-0000-000000000001',
 'order','Delivered','DELIVERY',
 260,'COD','Extra chutney please',null,'25 min (~7:10 PM)',
 5,'Momos were super crispy and fresh! Will order again.','2026-07-01 19:15:00',
 '2026-07-01 18:45:00','2026-07-01 19:15:00'),

-- In-progress order
('d1000000-0000-0000-0000-000000000002',
 'ORD-MNP4Q1',
 'a1000000-0000-0000-0000-000000000001',
 'c1000000-0000-0000-0000-000000000002',
 'order','Preparing','PICKUP',
 130,'UPI',null,null,'10 min (~12:50 PM)',
 null,null,null,
 '2026-07-05 12:40:00','2026-07-05 12:42:00'),

-- New order just placed
('d1000000-0000-0000-0000-000000000003',
 'ORD-RST9V8',
 'a1000000-0000-0000-0000-000000000001',
 'c1000000-0000-0000-0000-000000000003',
 'order','New','DELIVERY',
 200,'COD','No onion in momos please',null,null,
 null,null,null,
 '2026-07-05 13:02:00','2026-07-05 13:02:00'),

-- Cancelled order
('d1000000-0000-0000-0000-000000000004',
 'ORD-UVW2X3',
 'a1000000-0000-0000-0000-000000000001',
 'c1000000-0000-0000-0000-000000000001',
 'order','Cancelled','DELIVERY',
 130,'COD','Changed my mind',null,null,
 null,null,null,
 '2026-07-03 20:10:00','2026-07-03 20:15:00');


-- ================================================================
-- TRANSACTION ITEMS — for the Shri Balaji orders above
-- ================================================================

insert into transaction_items (txn_id, item_id, name, qty, price, size) values

-- ORD-LKJ3H2: 2x Veg Kurkure Momos (Full) + 1x Chilli Paneer (Half)
('d1000000-0000-0000-0000-000000000001','b1020000-0000-0000-0000-000000000002',
 'Veg Kurkure Momos',2,110,'Full'),
('d1000000-0000-0000-0000-000000000001','b1030000-0000-0000-0000-000000000001',
 'Chilli Paneer',1,80,'Half'),

-- ORD-MNP4Q1: 1x Hakka Noodles (Half) + 1x French Fries + 1x Cheese Dip addon
('d1000000-0000-0000-0000-000000000002','b1010000-0000-0000-0000-000000000002',
 'Hakka Noodles',1,70,'Half'),
('d1000000-0000-0000-0000-000000000002','b1050000-0000-0000-0000-000000000001',
 'French Fries',1,90,null),

-- ORD-RST9V8: 2x Veg Momos (Full) + 1x Schezwan Noodles (Half)
('d1000000-0000-0000-0000-000000000003','b1020000-0000-0000-0000-000000000001',
 'Veg Momos',2,70,'Full'),
('d1000000-0000-0000-0000-000000000003','b1010000-0000-0000-0000-000000000003',
 'Schezwan Noodles',1,70,'Half');


-- ================================================================
-- TRANSACTIONS — Vikey Cafe food orders
-- ================================================================

insert into transactions (
  id, ref, tenant_id, customer_id, txn_type, status, mode,
  total, payment_method, notes, created_at, updated_at
) values

('d2000000-0000-0000-0000-000000000001',
 'ORD-VC001A',
 'a2000000-0000-0000-0000-000000000002',
 'c2000000-0000-0000-0000-000000000001',
 'order','Delivered','DINE-IN',
 250,'UPI',null,
 '2026-07-04 13:10:00','2026-07-04 13:40:00'),

('d2000000-0000-0000-0000-000000000002',
 'ORD-VC002B',
 'a2000000-0000-0000-0000-000000000002',
 'c2000000-0000-0000-0000-000000000002',
 'order','New','TAKEAWAY',
 210,'COD',null,
 '2026-07-05 10:15:00','2026-07-05 10:15:00');


insert into transaction_items (txn_id, item_id, name, qty, price) values

('d2000000-0000-0000-0000-000000000001','b2010000-0000-0000-0000-000000000001','Masala Dosa',1,100),
('d2000000-0000-0000-0000-000000000001','b2020000-0000-0000-0000-000000000001','Special Thali',1,150),

('d2000000-0000-0000-0000-000000000002','b2010000-0000-0000-0000-000000000003','Idli Sambar',1, 90),
('d2000000-0000-0000-0000-000000000002','b2030000-0000-0000-0000-000000000001','Veg Fried Rice',1,100);


-- ================================================================
-- TRANSACTIONS — Study Point Library enrollments
-- txn_type = 'enrollment', valid_from/valid_until replace expiry in Orders extension
-- customer metadata holds KYC; seat/shift are top-level columns
-- ================================================================

insert into transactions (
  id, ref, tenant_id, customer_id, txn_type, status, mode,
  total, payment_method, notes, seat, shift,
  valid_from, valid_until,
  metadata, created_at, updated_at
) values

-- Active enrollment — Rahul Parihar, Monthly Standard, Seat A3
('d4000000-0000-0000-0000-000000000001',
 'ENR-SP001A',
 'a4000000-0000-0000-0000-000000000004',
 'c4000000-0000-0000-0000-000000000001',
 'enrollment','Active','WALK-IN',
 999,'Cash',
 'Enrollment · Monthly Standard · 999',
 'A3','Full Day',
 '2026-06-10','2026-07-10 23:59:59',
 '{"preparation":"NEET","exam_details":"NEET 2026 attempt","plan":"Monthly Standard"}',
 '2026-06-10 10:30:00','2026-06-10 10:30:00'),

-- Active enrollment — Priyanshu Panwar, 3-Month Plan, Seat B7
('d4000000-0000-0000-0000-000000000002',
 'ENR-SP002B',
 'a4000000-0000-0000-0000-000000000004',
 'c4000000-0000-0000-0000-000000000002',
 'enrollment','Active','ONLINE',
 2700,'UPI',
 'Enrollment · 3-Month Plan · 2700',
 'B7','Morning',
 '2026-05-01','2026-08-01 23:59:59',
 '{"preparation":"JEE","plan":"3-Month Plan"}',
 '2026-05-01 09:00:00','2026-05-01 09:00:00'),

-- Pending enrollment — Krishna Negi, Weekly Pass, seat TBD
('d4000000-0000-0000-0000-000000000003',
 'ENR-SP003C',
 'a4000000-0000-0000-0000-000000000004',
 'c4000000-0000-0000-0000-000000000003',
 'enrollment','Pending','ONLINE',
 300,'COD',
 'Enrollment · Weekly Pass · 300',
 null,null,
 '2026-07-05','2026-07-12 23:59:59',
 '{"preparation":"UPSC","plan":"Weekly Pass"}',
 '2026-07-05 11:20:00','2026-07-05 11:20:00'),

-- Expired enrollment — Deepa Rawat, Monthly Standard
('d4000000-0000-0000-0000-000000000004',
 'ENR-SP004D',
 'a4000000-0000-0000-0000-000000000004',
 'c4000000-0000-0000-0000-000000000004',
 'enrollment','Expired','WALK-IN',
 999,'Cash',
 'Enrollment · Monthly Standard · 999',
 'C2','Evening',
 '2026-05-20','2026-06-20 23:59:59',
 '{"preparation":"SSC CGL","plan":"Monthly Standard"}',
 '2026-05-20 14:00:00','2026-06-21 00:05:00');


-- ================================================================
-- TRANSACTION ITEMS — library enrollments (single item each)
-- ================================================================

insert into transaction_items (txn_id, item_id, name, qty, price) values

('d4000000-0000-0000-0000-000000000001','b4020000-0000-0000-0000-000000000001','Monthly Standard',1,999),
('d4000000-0000-0000-0000-000000000002','b4030000-0000-0000-0000-000000000001','3-Month Plan',1,2700),
('d4000000-0000-0000-0000-000000000003','b4010000-0000-0000-0000-000000000002','Weekly Pass',1,300),
('d4000000-0000-0000-0000-000000000004','b4020000-0000-0000-0000-000000000001','Monthly Standard',1,999);


-- ================================================================
-- OFFERS (promo codes)
-- ================================================================

insert into offers (tenant_id, code, description, discount, min_order, active) values

('a1000000-0000-0000-0000-000000000001','WELCOME50','₹50 off on your first order',50,199,true),
('a1000000-0000-0000-0000-000000000001','MOMOS20', '₹20 off on Momos orders',20,150,true),
('a1000000-0000-0000-0000-000000000001','FLAT10',  '10% off on orders above ₹500',null,500,false),

('a2000000-0000-0000-0000-000000000002','VIKEY100','₹100 off on orders above ₹400',100,400,true),
('a2000000-0000-0000-0000-000000000002','DOSA30',  '₹30 off on Dosa orders',30,200,true),

('a3000000-0000-0000-0000-000000000003','CAMPUS50','₹50 off — student special',50,200,true),

('a4000000-0000-0000-0000-000000000004','STUDYUP', '₹100 off on Monthly plan',100,999,true),
('a4000000-0000-0000-0000-000000000004','ANNUAL25','₹500 off on Annual Membership',500,8999,true);


-- ================================================================
-- SEATS — Study Point Library (sample rows)
-- ================================================================

insert into seats (tenant_id, label, section, shift, status, member_id) values

('a4000000-0000-0000-0000-000000000004','A1','Non-AC','Full Day','occupied','c4000000-0000-0000-0000-000000000001'),
('a4000000-0000-0000-0000-000000000004','A2','Non-AC','Full Day','available',null),
('a4000000-0000-0000-0000-000000000004','A3','Non-AC','Full Day','occupied','c4000000-0000-0000-0000-000000000001'),
('a4000000-0000-0000-0000-000000000004','A4','Non-AC','Full Day','available',null),
('a4000000-0000-0000-0000-000000000004','B7','Non-AC','Morning','occupied','c4000000-0000-0000-0000-000000000002'),
('a4000000-0000-0000-0000-000000000004','B8','Non-AC','Morning','available',null),
('a4000000-0000-0000-0000-000000000004','C1','AC Wing','Evening','available',null),
('a4000000-0000-0000-0000-000000000004','C2','AC Wing','Evening','available',null);


-- ================================================================
-- ONBOARDING REQUESTS
-- ================================================================

insert into onboarding_requests (
  request_ref, received_at, status, shop_name, owner_name, phone, shop_type, city, email, slug
) values

('REQ-20260701-001','2026-07-01 10:00:00','Approved',
 'Shri Balaji Fast Food Corner','Balaji Owner','919711402685',
 'Fast Food','Gurugram',null,'shri-balaji-fastfood'),

('REQ-20260701-002','2026-07-01 11:30:00','Approved',
 'Vikey Cafe','Vikey Owner','919871781600',
 'Cafe','Gurugram',null,'vikey-cafe-sector58'),

('REQ-20260702-001','2026-07-02 09:00:00','Approved',
 'The Study Point Library','Library Owner','917889895182',
 'Library','Srinagar',null,'study-point-library'),

('REQ-20260704-001','2026-07-04 14:20:00','Pending',
 'FitZone Gym','Arjun Rawat','919412001111',
 'Gym','Dehradun','arjun@fitzone.in',null);


-- ================================================================
-- USEFUL VIEWS (optional — for admin dashboard queries)
-- ================================================================

-- Active library enrollments with days left
create or replace view v_active_enrollments as
select
  t.slug,
  c.name,
  c.phone,
  tx.ref,
  tx.seat,
  tx.shift,
  (tx.metadata->>'plan')                as plan,
  tx.valid_from,
  tx.valid_until::date                  as expiry_date,
  (tx.valid_until::date - current_date) as days_left,
  tx.status
from transactions tx
join tenants t on t.id = tx.tenant_id
join customers c on c.id = tx.customer_id
where tx.txn_type = 'enrollment'
  and tx.status   = 'Active'
order by tx.valid_until;

-- Orders summary per tenant (last 30 days)
create or replace view v_tenant_order_summary as
select
  t.slug,
  t.shop_name,
  count(*)                         as orders_30d,
  sum(tx.total)                    as revenue_30d,
  round(avg(tx.review_stars),1)    as avg_rating
from transactions tx
join tenants t on t.id = tx.tenant_id
where tx.txn_type  = 'order'
  and tx.status    = 'Delivered'
  and tx.created_at >= now() - interval '30 days'
group by t.slug, t.shop_name
order by revenue_30d desc;
