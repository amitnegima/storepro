# StorePro – Business Feedback, Findings and Roadmap

Date: 2026-10-03. Companion to [PLATFORM_ARCHITECTURE.md](PLATFORM_ARCHITECTURE.md). Sources: CLAUDE.md, STOREPRO_VS_SHOPIFY.md, READINESS_AUDIT.md, templates/*.csv.

## Context
StorePro today is a Google-Sheets-backed multi-tenant storefront for Indian retailers. The idea is to generalize it into a multi-vertical platform (food, grocery, salon, gym, dentist, study point, cab...) on free Postgres.

## What is genuinely strong
1. Real wedge: WhatsApp-first, no-app, no-account ordering for hyperlocal Indian shops. The competition is paper menus and WhatsApp catalogues, not Shopify.
2. Distribution insight: walk into local shops (low CAC), UPI-native, 0% commission.
3. Light PWA that works on 2G; Hindi/local-name support; veg badge, MRP, COD, delivery radius are real India fit.
4. A working product already exists (5 storefront templates + dashboard).
5. The transaction-engine abstraction (order / appointment / membership / ride) is the right generalization.

## Findings (most important first)

### F1. Generalizing now is the biggest strategic risk
- 10+ segments means 10+ buyers, pitches and compliance regimes. Each vertical costs sales and support effort, not just code.
- No evidence in the repo of how many paying stores exist; the year-1 target of 50 stores is unvalidated.
- Recommendation: build the platform core, but sell only one or two verticals until about 25-50 paying stores exist.

### F2. Cab / taxi booking: defer
- It is a different product: live location, driver supply, dispatch, pricing, safety, aggregator regulation; competes with Ola/Uber/Rapido.
- A "taxi operator's own booking page" (customer requests, owner assigns manually) is feasible as an appointment variant. A ride-hailing engine is not.

### F3. Dentist / clinic carries health-data obligations
- DPDP Act 2023 consent and retention duties. In v1 keep to slot + name + phone, with no clinical notes.

### F4. "Your data lives in your own Google Sheet" disappears with Postgres
- STOREPRO_VS_SHOPIFY.md uses sheet ownership as pitch #7 and #9 and as the low-churn argument.
- Mitigation: one-click "Export my data (CSV/Sheet)"; optionally keep the Sheet as import/export view, not source of truth.
- Decide consciously whether the edit-a-sheet UX (pitch #3, #7) is replaced by a dashboard, and test that with real shopkeepers.

### F5. Current architecture has security holes that matter before scale
- Writes are GET requests via `<img>.src=SCRIPT_URL?action=...`; the script URL is public, so anyone with it can call `newOrder`, `updateStatus`, `updateConfig`, product CRUD.
- `DashboardPIN` and `PushSecret` sit in a Config tab readable via gviz JSONP. PIN gate is client-side only. Master Registry sheet ID is hardcoded.
- READINESS_AUDIT items (receipt hardcoded to founder's store, shared `kirana_cart` key, default sheet fallback, no load timeout) are unresolved or unverified.
- Migrating to Postgres fixes nothing unless real auth and server-side authorization come with it.

### F6. Unit-economics claims are optimistic
- "100% margin / zero cost to serve" ignores support time, OTP/SMS/WhatsApp costs (DLT), gateway costs, domains, push relay, paid DB tier later, and founder time.
- Years 3-5 targets (5,000 to 5,00,000 stores) have no channel plan beyond walking into shops and one-person support; support breaks near ~100 stores.
- Consider per-vertical pricing; a salon/clinic that cuts no-shows gets more value than a kirana and can pay more than Rs 499.

### F7. Product-depth gap vs. vertical competitors
- Stronger tools exist per vertical (Dukaan/Zomato/Swiggy ecosystem, Fresha/Zenoti/Vagaro for salons, gym-management apps, clinic software).
- Win by being 10x easier and cheaper for tiny vendors. Retention drivers: WhatsApp reminders, repeat-customer history, daily summary, UPI reconciliation.

### F8. Customer identity and notifications
- Phone-based identity is right. Plan for OTP cost and compliance (SMS needs DLT; WhatsApp Business API needs approval). Use click-to-chat links for MVP.

### F9. Timing of the database migration
- The vision doc says build the real backend at ~50,000 stores (Year 4). Pulling it forward is justified by (a) security (F5), (b) appointments needing a double-booking constraint Sheets cannot enforce, (c) cross-store customer history.
- It is NOT justified by Sheets rate limits at current scale. Frame it as a capability migration, not a scale migration.

### F10. Template duplication
- Five near-identical HTML templates with duplicated parsers is fine for one vertical; at 6+ it multiplies bugs. Introduce shared components and design tokens (PLATFORM_ARCHITECTURE.md section 7) with the migration, not after.

## Recommended way to proceed

### Step 1 – Validate before building (2-3 weeks)
- Count live paying tenants; record MRR, churn, orders per store per week.
- Interview 10 vendors across 3 candidate verticals (salon, gym/study point, tiffin/food): current tool, what they pay, what hurts, would they pay Rs X.
- Choose vertical #2 by evidence. Likely best fit: salon/clinic appointments (no-show pain, repeat customers, same hyperlocal sales motion). Membership (gym/study point) next.

### Step 2 – Fix the foundation (1-2 weeks)
- Close READINESS_AUDIT items 1-4, 6, 8, 10 in the current Sheets app.
- Stop-gap Apps Script hardening: move secrets out of the readable Config tab; require a shared token on write actions.

### Step 3 – Migrate with a strangler pattern (4-6 weeks)
- Stand up Postgres (Supabase recommended) with the ORDER-engine schema only.
- Sheets -> Postgres migration script; reconcile counts and revenue per tenant.
- Switch one template (meatshop) and the dashboard first, dual-write for a release, then the rest.
- Ship real vendor login (replacing the client-side PIN) and the "Export my data" button.

### Step 4 – Second engine: appointments (3-4 weeks)
- Slots, staff, double-booking constraint, WhatsApp reminders.
- Test of the abstraction: if adding salon needs more than data + two UI blocks, fix the abstraction before adding gym or dentist.

### Step 5 – Customer history + vendor billing (2-3 weeks)
- Phone-OTP "My orders/bookings"; Razorpay subscriptions with renewal reminders; admin panel on tenants/subscriptions.

### Step 6 – Expand verticals as configuration (ongoing)
- Gym/study point (membership engine), then others. Defer cab/ride until a concrete operator customer asks.

### Go / no-go gates
- After Step 1: at least 5 vendors in the new vertical say they will pay.
- After Step 3: zero reconciliation discrepancies; no rise in order-failure rate.
- After Step 4: 5-10 paying appointment-vertical stores live.
- Only then invest in more verticals, marketing spend or hires.

## Decisions the owner still needs to make
1. Which vertical is #2 (suggest salon/clinic appointments).
2. Keep any Google-Sheet interface (import/export or sync) or replace it fully.
3. Customer payments: record-only UPI/cash vs. integrated gateway (KYC, GST).
4. Pricing per vertical and free-tier limits.
5. Solo vs. adding a part-time developer or salesperson before Step 4.

## Not yet verified
- Current tenant count and revenue.
- Whether READINESS_AUDIT items are already fixed.
- Exact auth on Apps Script write endpoints (scripts/store-apps-script.js was not in the file listing; read it before Step 2).
