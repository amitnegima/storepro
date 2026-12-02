# StorePro — Complete Project Context

> Historical snapshot from July 2026. Use the [documentation index](../README.md) for the current implementation and roadmap.

**Last updated:** 2026-07-05  
**Purpose:** AI-readable reference for all design decisions, architecture, HTML files, database schema, existing issues, and future roadmap. Use this file to ask an AI assistant questions without needing to re-explain the project.

---

## 1. What is StorePro?

StorePro (`storepro.in`) is a **multi-tenant e-commerce SaaS** for small Indian retailers — kirana shops, fast food stalls, cafes, dhabas, libraries, gyms. Each tenant gets:
- A **customer-facing storefront** (public URL)
- A **shopkeeper dashboard** (PIN-gated)

Both are served from the same static HTML files on Vercel. There is **no build step, no backend server, no database** — the current v1 backend is entirely Google Sheets + Google Apps Script.

**Business model:** ₹499–₹999/month per store. Infrastructure cost is ₹0 (Vercel free tier + Google free tier). 100% gross margin.

---

## 2. Current Architecture (v1 — Google Sheets)

### How it works

1. Every URL is `?store=<slug>` (e.g. `storepro.in/fastfood.html?store=shri-balaji-fastfood`)
2. The slug is resolved at runtime against the **Master Registry** Google Sheet  
   - Hardcoded Sheet ID: `1U1T-OS6xx3xRRn2O7KoTw8NE6C-IwrQs6r88sACpejo`  
   - Tab: `Stores`
3. The registry row returns the per-store `SheetID` and `ScriptURL`
4. The page reads `Config`, `Products`, `Orders`, `Offers` tabs from the tenant's own sheet

### Reading sheets (JSONP)
All reads use Google Visualization JSONP:
```
https://docs.google.com/spreadsheets/d/{SHEET_ID}/gviz/tq?tqx=out:json&sheet={NAME}
```
Parser function `parseSheetRows(r)` handles two shapes:
- Proper column labels in `r.table.cols`
- Headers merged into first label — first row of `r.table.rows` becomes the header

Date/number cells: use `c.f` (formatted) before `c.v` (raw). Raw dates come back as `Date(yyyy,mm,dd)` strings.

### Writing (fire-and-forget GET via img.src)
```js
// sendCmd() pattern — no CORS preflight because it's a GET, not POST
new Image().src = SCRIPT_URL + '?action=newOrder&...'
```
The browser never waits for a response. This is intentional.

### Two Apps Script deployments per system
- **`scripts/registry-apps-script.js`** — deployed once on the Master Registry sheet. Handles: add/edit store rows, slug availability check, `createStore` (copies template sheet).
- **`scripts/store-apps-script.js`** — deployed once per tenant on their own sheet. Handles: `newOrder`, `updateStatus`, `updateConfig`, product CRUD, customer email notifications.
- **`scripts/library-apps-script.js`** — library-specific enrollment actions.

### Config system
Config keys are **case-insensitive and whitespace-insensitive** when read. `getCfg()` / `getConfigVal()` normalize via `.toLowerCase().replace(/\s+/g,'')`. When writing, preserve original casing.

### Order IDs
Format: `ORD-<base36 timestamp>`, generated client-side. Treat as opaque strings.

### PIN gate
`DashboardPIN` is read from the tenant's Config tab. Client-side only check. The dashboard URL itself acts as a capability token.

---

## 3. HTML Files — What Each Does

### Customer-facing storefronts
| File | Store type | Notes |
|---|---|---|
| `store.html` | Generic / Grocery / Kirana | Original generic template |
| `fastfood.html` | Fast Food | Momos, noodles, burgers — WhatsApp ordering |
| `fastfood-v2.html` | Fast Food v2 | Redesigned version, in progress |
| `restaurant.html` | Restaurant / Cafe | Dine-in, takeaway, delivery modes |
| `dhaba.html` | Dhaba | Thali, regional food |
| `meatshop.html` | Meat / Butcher | Non-veg specialist |
| `library.html` | Library / Study Center | Enrollment flow, seat availability |
| `enroll.html` | Library enrollment form | Standalone enrollment page |

All storefronts share the same Google Sheet schema. Template is selected during onboarding by `shop_type`.

### Dashboards (shopkeeper side)
| File | Notes |
|---|---|
| `dashboard.html` | Original v1 dashboard |
| `dashboard-v2.html` | **Current main dashboard.** Mobile-first, bottom tab nav, ETA quick-replies, insights tab, customer database, broadcast/marketing. Pulls shop profile from Master Registry + orders from per-store sheet. |
| `dashboard-library.html` | Library-specific dashboard (seat map, member management, enrollment approval) |
| `dash.html` | Alternate/experimental dashboard |
| `ldash.html` | Library dashboard variant |
| `dashboard2.html` | Another variant |

### Admin & SaaS-owner
| File | Notes |
|---|---|
| `admin.html` | SaaS-owner panel. Reads Master Registry. Manages all tenants. |
| `debug.html` | Developer debug tool |

### Marketing / Public
| File | Notes |
|---|---|
| `index.html` | Landing page + smart router. If `?store=<slug>` is present, redirects to the right template. |
| `about.html` | About StorePro |
| `signup.html` | New store sign-up form |
| `complaint.html` | Customer complaint submission form |
| `privacy.html` | Privacy policy |
| `terms.html` | Terms of service |

### Service Worker
`sw.js` — Network-first for HTML, cache-first for fonts/CDN. Google APIs (`docs.google.com`, `script.google.com`, `gviz/tq`) are bypassed — never cached.

**Cache busting:** when you change an HTML file, bump `CACHE_NAME` in `sw.js` (e.g. `storepro-v3` → `storepro-v4`).

---

## 4. Known Issues — Readiness Audit

### Critical (fix before any real user)

| # | Issue | File | Fix |
|---|---|---|---|
| 1 | `printReceipt()` has hardcoded store name, address, phone, UPI | `dashboard.html` lines 276–294 | Read from config data |
| 3 | OG meta tags (`og:title`, `og:description`) have hardcoded store info | `store.html` | Make generic defaults |
| 4 | Cart stored as `kirana_cart` — shared between all stores in same browser | `store.html` | Change to `sl_cart_${SHEET_ID}` |
| 5 | `restaurant.html` missing from deploy package | — | Add to deploy folder |

**Note:** Issue #2 (personal phone number hardcoded in 6 places) has been **resolved** — `amitnegimca@gmail.com` is now the canonical support contact. Storefronts hide phone/WhatsApp UI when tenant hasn't configured a number.

### Important (fix before scaling to 5+ stores)

| # | Issue | Fix |
|---|---|---|
| 6 | `loadSheet()` has no timeout — hangs forever if sheet unreachable | Add 10s timeout with retry button |
| 7 | `console.log` statements in production | Remove all |
| 8 | `DEFAULT_STORE_SHEET` hardcoded (personal sheet ID) as fallback | Remove default, show error page |
| 9 | No favicon | Generate 32×32 favicon |
| 10 | No loading/error states for Apps Script failures | Add callbacks + retry logic |

### Nice to have
- Cart shared between stores (same as #4 — fix with per-sheet key)
- No "empty cart" confirmation
- Config history key uses `SHEET_ID` before it's set → all stores share history
- No sitemap / robots.txt
- PWA icons are placeholder

---

## 5. Database Design — v2 Migration to Supabase/PostgreSQL

**File:** `docs/archive/supabase-schema.sql`

The v2 backend replaces Google Sheets with Supabase (PostgreSQL + RLS). The schema is designed and tested with mock data. Migration is planned for Year 4 at scale (~50,000 stores).

### Core design philosophy

**One table for all transaction types** (`transactions`) with:
- **Fixed columns** for everything you will `WHERE`, `ORDER BY`, or `JOIN` on
- **JSONB `metadata` column** for dynamic, vertical-specific overflow data
- **Nullable fixed columns** for fields that apply to some types but not all (e.g. `seat` is null for food orders, populated for library)

### Why this approach vs separate tables?

| Option | Benefit | Problem |
|---|---|---|
| One table, nullable columns + JSONB | Single query gets all orders, simple dashboards | Some sparse nulls |
| Separate table per type (`food_orders`, `enrollments`) | No nulls, strict schema | JOIN nightmare for any cross-type analytics |
| EAV (all keys in a key-value table) | Maximum flexibility | Unqueryable, slow, awful |

**Decision:** One `transactions` table. Fixed columns for indexed/queried fields. JSONB for display-only extras.

### Table overview

#### `tenants`
One row per store. Replaces Master Registry "Stores" tab.

Rule: if **every** store type needs the field → column. If **only some** stores need it → `tenant_config` key-value.

Key columns: `slug`, `shop_name`, `shop_type`, `template`, `plan`, `plan_expiry`, `accepting_orders`, `upi`, `min_order`, `delivery_fee`.

#### `tenant_config`
Key-value escape hatch. Replaces Config tab in each store's Google Sheet.

Stores: integration secrets (`telegram_bot_token`, `push_secret`), feature flags, vertical-specific settings that don't belong as columns.

Keys are case-insensitive in the app (normalize on write).

#### `tenant_modules`
Which features a store has enabled. Each module maps to a UI tab + set of backend behaviours.

Known modules: `food_ordering`, `library`, `gym`, `appointments`, `inventory`, `complaints`, `broadcast`, `seats`, `daily_special`.

Has a `settings jsonb` column for module-level overrides.

#### `catalog_items`
Replaces Products/Menu tab + library Plans tab.

`item_type` controls rendering:
- `product` → has price, unit, image (food / grocery)
- `plan` → has price, duration_days (library / gym)
- `service` → has price, duration_mins (salon / clinic)
- `slot` → has scheduled_at (class / appointment)

JSONB `metadata` stores vertical-specific extras:
```json
// food:    {"sizes":"Half:50 Full:90", "addons":"Cheese Dip:25", "spicy":"Medium"}
// library: {"addons":"Locker:100 AC seat:400", "description":"Most popular plan"}
// gym:     {"trainer":"Rahul", "batch":"Morning 6-8am"}
```

#### `customers`
Replaces the phone+name embedded in each Orders row.

`profile_type`:
- `guest` → name + phone only (food/cafe)
- `member` → full KYC in `metadata` (library, gym)

JSONB `metadata` stores KYC: `father_name`, `dob`, `aadhar_last4`, `preparation`, `exam_details`, `photo_url`.

Unique constraint on `(tenant_id, phone)`.

#### `transactions` — The main table
Replaces Orders tab across all store types.

```
txn_type = 'order'       → restaurant / fastfood / grocery
txn_type = 'enrollment'  → library seat enrollment
txn_type = 'membership'  → gym / recurring subscription
txn_type = 'appointment' → salon / clinic booking
```

**Fixed columns and which types use them:**

| Column | Food order | Library enrollment | Gym | Appointment |
|---|---|---|---|---|
| `ref` | ORD-xxx | ENR-xxx | MEM-xxx | APT-xxx |
| `tenant_id`, `customer_id` | ✓ | ✓ | ✓ | ✓ |
| `status`, `total`, `payment_method` | ✓ | ✓ | ✓ | ✓ |
| `notes`, `staff_notes` | ✓ | ✓ | ✓ | ✓ |
| `mode` | PICKUP/DELIVERY/DINE-IN | WALK-IN/ONLINE | — | IN-STORE/HOME-VISIT |
| `eta` | "30 min (~3:45 PM)" | null | null | null |
| `seat` | null | "A3" | "Treadmill-2" | null |
| `shift` | null | "Morning 6am-2pm" | "Morning batch" | null |
| `valid_from`, `valid_until` | null | enrollment dates | membership dates | null |
| `scheduled_at` | null | null | null | appointment time |
| `review_stars`, `review_text` | ✓ | null | null | null |

JSONB `metadata` for overflow:
```json
// library:     {"preparation":"NEET", "exam_details":"2026 attempt", "plan":"Monthly Standard"}
// gym:         {"trainer":"Rahul", "batch":"Morning", "locker":"L-07"}
// appointment: {"stylist":"Priya", "service":"Haircut+Beard"}
// food:        {} (nothing extra needed)
```

**Status machines by type:**
- order: `New → Confirmed → Preparing → Ready → Out for Delivery → Delivered | Cancelled`
- enrollment: `Pending → Active → Expired | Rejected`
- appointment: `Scheduled → Confirmed → Done | Cancelled`

#### `transaction_items`
Normalized line items. Each item is its own row. Replaces the `"2x Biryani = ₹500"` text column.

Stores a **snapshot** of name and price at purchase time (item can be renamed/deleted later).

Has `addons jsonb` for selected add-ons: `[{"label":"Cheese Dip","price":25}]`.

#### `offers`
Promo codes per tenant. Replaces Offers tab.

#### `seats`
Physical seat map for library / gym / cafe tables.

`status`: `available | occupied | reserved | maintenance`

Unique on `(tenant_id, label, shift)` — same seat label can exist in multiple shifts.

#### `complaints`
Customer grievance tracking.

#### `onboarding_requests`
New store sign-up applications. Tracks `Pending → Approved | Rejected` flow.

### Row Level Security (RLS)

Every table has RLS enabled. Pattern:
1. Browser passes `?store=<slug>`
2. JS calls `supabase.rpc('set_tenant', { slug: 'vikey-cafe-sector58' })`
3. This sets `app.tenant_slug` in session config
4. Every RLS policy checks `current_tenant_id()` which reads that config

```sql
create or replace function current_tenant_id() returns uuid as $$
  select id from tenants
  where slug = current_setting('app.tenant_slug', true)
$$ language sql stable security definer;
```

### Indexes
```sql
-- Fast order list (dashboard main view)
create index on transactions(tenant_id, txn_type, created_at desc);
-- Fast status filter
create index on transactions(tenant_id, status);
-- Expiry alerts (library)
create index on transactions(tenant_id, valid_until) where valid_until is not null;
-- Product search (fuzzy)
create index on catalog_items using gin(name gin_trgm_ops);
```

### Useful views
```sql
-- v_active_enrollments — library dashboard: who's active, days left
-- v_tenant_order_summary — admin dashboard: revenue per store last 30 days
```

---

## 6. Multi-tenancy Pattern

### Current (v1 Google Sheets)
- Each tenant has their own Google Sheet (copied from template)
- Master Registry maps slug → SheetID + ScriptURL
- No auth — slug IS the store identifier
- Dashboard PIN is client-side only

### Future (v2 Supabase)
- All tenants in one Postgres database, row-level isolation via RLS
- `tenant_id` foreign key on every table
- Session config `app.tenant_slug` set once per page load
- No server-side sessions; browser is stateless

---

## 7. Service Worker Behaviour

`sw.js` strategy:
- **Network-first for HTML** — always tries network, falls back to cache on failure
- **Cache-first for fonts/CDN** — static assets
- **Bypass for Google APIs** — `docs.google.com`, `script.google.com`, `gviz/tq` are never cached

When stale pages appear after deploy: bump `CACHE_NAME` in `sw.js`.

---

## 8. Critical Code Pattern — Embedded HTML in JS

**Do not embed a literal `<script>...</script>` inside an HTML string built in JS** (e.g. in `printReceipt` which opens a popup and calls `document.write`).

Browsers' HTML5 script-data tokenizer can mis-handle the surrounding `<script>` block. Either:
- Split the tag: `'<scr'+'ipt>'`
- Or call `w.print()` from parent after `w.document.close()` (preferred)

---

## 9. Deployment

- **Deploy:** `git push origin main` — Vercel auto-deploys static files
- **Config:** `vercel.json`, `outputDirectory: "."`
- **Local preview:** `python -m http.server 8000` from repo root → `http://localhost:8000/dashboard-v2.html?store=<slug>`
- Service worker requires HTTP (not `file://`) to work

### Validate JS in an HTML file (no test runner)
```bash
node -e "const fs=require('fs');const h=fs.readFileSync('FILE.html','utf8');const s=h.indexOf('<script>')+8,e=h.lastIndexOf('</script>');fs.writeFileSync('_dbg.js',h.substring(s,e))" && node --check _dbg.js && rm _dbg.js
```

---

## 10. Scripts Directory

| File | Purpose |
|---|---|
| `scripts/registry-apps-script.js` | Deployed on Master Registry sheet. Admin actions. |
| `scripts/store-apps-script.js` | Deployed per tenant. Order/product/config handling. |
| `scripts/library-apps-script.js` | Library-specific enrollment actions. |
| `scripts/tenant-setup-script.js` | New tenant provisioning. |
| `scripts/appsscript.json` | Apps Script project manifest. |
| `scripts/deploy/` | Deploy tooling. |

---

## 11. Templates Directory

Pre-filled CSV templates for shopkeeper onboarding. One set per store type.

| Store | Config template | Products/Menu template |
|---|---|---|
| Fast Food | `templates/master-config-template.csv` | `templates/DailyMenu-template.csv` |
| Meat Shop | `templates/meat-config-template.csv` | `templates/meat-menu-template.csv` |
| Library | `templates/study-point-library-config.csv` | `templates/study-point-library-plans.csv` |

Real store examples included: Shri Balaji (fast food), Vikey Cafe, HotSpring Cafe, Study Point Library, Avian Foods, Kitchen Icy Spicy.

---

## 12. Competitive Position

StorePro is NOT competing with Shopify. Real competitors:
- WhatsApp Business catalogs (no ordering system)
- Local developers charging ₹15,000–50,000 one-time
- Dukaan.com ($15/month)
- Paper menus + phone orders (current status quo for most shops)

**Core pitch:** "Your customers are already on WhatsApp. Give them a link, they see your products, they order, you get a WhatsApp notification. No app to install, no website to manage, no percentage cut. ₹499/month."

**Key advantages vs Shopify:**
- 0% transaction fee (Shopify charges 2.9% + ₹25)
- UPI-native — paste UPI ID, done. No payment gateway KYC.
- 290 KB PWA — works on 2G. Shopify stores average 3–5 MB.
- Shopkeeper uses Google Sheets they already know
- Multi-tenant from day 1 — 10 stores = one deployment, zero additional cost

---

## 13. 5-Year Roadmap

| Year | Stores | MRR | Key milestone |
|---|---|---|---|
| Year 1 | 50 | ₹25,000 | Local sales, word of mouth |
| Year 2 | 500 | ₹2,50,000 | City-level expansion |
| Year 3 | 5,000 | ₹25,00,000 | Template marketplace, API |
| Year 4 | 50,000 | ₹2.5 Cr | **Migrate to Supabase/PostgreSQL** (Google Sheets hits rate limits) |
| Year 5 | 5,00,000 | ₹25 Cr | Southeast Asia expansion, payment integration |

---

## 14. Key Conventions (for AI assistants)

- **No emojis or comments in code** unless already present. Existing UI strings use emojis liberally — that's fine.
- **Config keys are case-insensitive** — `getCfg('DashboardPIN')` and `getCfg('dashboardpin')` are the same.
- **Order IDs are opaque** — never parse `ORD-LKJ3H2`, just store and display.
- **Heavy code duplication between HTML files is intentional** — each file is self-contained so Vercel serves zero JS bundles. When changing a shared concept, grep across all templates.
- **No build step** — edit HTML, refresh browser.
- Support contact: `amitnegimca@gmail.com`
- Repo: `github.com/amitnegi1127` (inferred from git user)
- Vercel deploy: automatic on `git push origin main`

---

## 15. Mock Data Summary (in schema)

Four tenants with full mock data in `docs/archive/supabase-schema.sql`:

| Slug | Type | Template | Location |
|---|---|---|---|
| `shri-balaji-fastfood` | Fast Food | fastfood | Gurugram |
| `vikey-cafe-sector58` | Cafe (South Indian + Chinese) | restaurant | Gurugram |
| `hotspring-cafe-srinagar` | Cafe (campus) | restaurant | Srinagar, Uttarakhand |
| `study-point-library` | Library / Study Center | library | Srinagar, Uttarakhand |

Mock data covers: tenants, tenant_modules, tenant_config, catalog_items (products + membership plans), customers (guest + member with KYC), transactions (food orders + library enrollments), transaction_items, offers, seats, onboarding_requests.
