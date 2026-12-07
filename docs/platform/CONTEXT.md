# Platform context

Updated 29 November 2026.

## Current system

StorePro serves retail storefronts and study libraries from the same static site. The URL identifies the tenant. The registry points the frontend at that tenant's Google Sheet and Apps Script deployment. Retail and library operations have different backend scripts and data models. [Repository layout](../../README.md) · [Apps Script map](../../scripts/README.md)

Vercel publishes the static site from GitHub. Apps Script web apps handle Sheets operations. The retail push worker is a separate Cloudflare deployment. The future Supabase edition has database migrations and local tooling in the checkout. The browser flows still use Sheets. [Push relay guide](../../push/README.md) · [Database source guide](../../supabase/README.md)

The local vendor onboarding dashboard introduces a shared owner setup flow with Study Library as the first template. It prepares a browser draft and workbook for assisted activation. Use the Study Library pilot to measure setup and support before expanding to another vertical. [Vendor onboarding design](VENDOR_ONBOARDING.md) · [Pilot plan](../library/STUDY_LIBRARY_PILOT.md)

## Production v1 specification

The v1 design freeze baseline uses the standard Study Library enrollment and Classic Teal dashboard as defaults and retains the Book Max variants by direct link. It defines a shared owner Settings structure, permissions, retail route compatibility, feature acceptance checks and rollback. The first new-tenant release depends on private data isolation, authenticated writes, confirmed transactions and a version-matched rehearsal. The 11 existing workbook and floor-migration tests passed locally on 29 November. Design references, Settings implementation and production acceptance remain open. [Production specification](PRODUCTION_SPEC_V1.md)

## Registry admin design

The local admin Stores screen has an Add service or person editor for public community profiles. It supports a profile name, slug, city, description, service area, public address and contact, image URL or Cloudinary upload, public visibility, and featured/consent controls. Existing service and person rows open in the same editor. The authenticated registry action adds missing profile columns and saves without requiring a tenant sheet; it checks slug uniqueness and the original row identity. A featured profile requires public visibility and recorded consent. Uploading sends the selected image to the configured Cloudinary service; saving persists its URL. Local fixture tests cover creates, edits, clearing, stale rows, duplicate slugs, consent and authorization. A test Apps Script deployment and real-sheet end-to-end checks remain outstanding. [Admin](../../pages/admin/admin.html) · [Registry](../../scripts/registry-apps-script.js) · [Tests](../../tests/registry/community-profile.test.cjs) · [Public profiles](../website/CONTEXT.md#featured-people-in-the-community).

The admin workspace uses Classic Teal and Inter typography, a clear Stores heading, compact metrics, and a grouped store directory. Status and plan labels stay visible in mobile rows. On phones, the store editor opens as a rounded sheet with a scrollable form and visible actions. Navigation, filters, and store rows use keyboard-accessible controls. The light or dark theme follows the device until an administrator chooses a preference. Sign-in and tenant operations continue through the existing registry. [Admin page](../../pages/admin/admin.html) · [Admin styles](../../assets/admin/admin.css) · [Brand guide](../website/STOREPRO_BRAND_GUIDE.md)

The primary Vercel admin route is `/admin`. Add store connects a business to an existing Google Sheet and accepts either a link or a sheet ID. The editor suggests a slug and uses the business type to choose the dashboard link. It keeps the form open until the registry confirms the save. The updated registry rejects duplicate slugs. Local fixtures and a fictional-data browser preview covered the flow. The site and Apps Script changes still need deployment. [Vercel routing](../../vercel.json) · [Registry script](../../scripts/registry-apps-script.js)

## Library revenue in admin

The local admin implementation requests aggregate `LibraryV2` revenue through the authenticated `adminLibraryRevenue` registry action. It reads each library's `Members` and `Revenue_History` tabs without copying member records or new revenue totals into the public directory registry. The current cycle follows the library dashboard: active and pending memberships whose `StartDate` falls between the 26th and the next 25th contribute their `TotalPaid`, with `Discount` separate. Prior-cycle and recorded totals use the saved `Revenue` snapshots, exclude Study Point's June 2026 test cycle, and do not count a current-cycle snapshot twice. This is a summary of available records, not a complete payment ledger. Invalid data, duplicate registry identities, inaccessible sheets, and missing history are shown as unavailable or needing review rather than silently treated as zero. The admin separates library receipts, retail order value, and StorePro subscription MRR. [Admin](../../pages/admin/admin.html) · [Registry action](../../scripts/registry-apps-script.js) · [Revenue tests](../../tests/registry/registry-library-revenue.test.cjs)

For a library, the `Stores` row needs its stable `Slug`, `ShopName`, `ShopType=LibraryV2`, tenant `SheetID`, and tenant Apps Script `ScriptURL`. Review `URL`, `DashBoardURL`, and `Template=library-v2` together so they refer to that library. `Plan`, `MonthlyFee`, `Status`, `Active`, and owner contact fields describe the subscription and listing. Do not copy individual members or payment records into the registry. The editor warns about common mismatched library URLs and can fill proposed URLs for review before saving. Check older or duplicate library rows before deactivating them; existing links may still use their slugs.

The supplied Study Point export had a matching `LibraryV2` row and a separate legacy library row. Its matching row had retail links and a retail template. The spreadsheets were inspected read-only. Local tests covered the calculation, authorization, duplicate and failure states, and responsive admin with fictional data; the exported history was independently reconciled. The site and registry action remain local. For live use, update the existing registry Apps Script deployment, authorize its account to read the tenant sheet, and verify with a test tenant and then the live admin. A read-only no-password probe on November 29 returned JSON for `verifyAdmin` and denied the protected action, but did not verify the new action or an authenticated session. [Registry deployment steps](../../scripts/README.md#return-the-master-registry-to-service)

## Project review and release state

### Release cache updates

The site build derives the service-worker cache name from the published files and worker source, so identical builds retain the same version and a changed release gets a new one. On activation the worker removes older `storepro-` caches, leaving other applications' caches alone. Same-origin assets revalidate online and fall back to the cached response offline. Vercel requires revalidation of `/sw.js`. Browsers must check for and activate the updated worker; open pages do not necessarily update immediately. This is implemented and tested locally; browser update/offline and production verification are pending. [Build](../../scripts/build-site.mjs) · [Worker](../../sw.js) · [Cache tests](../../tests/website/service-worker-cache.test.cjs)

Use `npm run check` for the static site checks and the workbook and floor-migration suites. The same command is configured for GitHub Actions. The cache shell now includes only routes with files in the checkout. Keep site, Apps Script, push-worker, and database verification tied to their respective versions. [Engineering guide](../ENGINEERING.md) · [HTML page map](../PAGES.md)

The November 7 project review recorded these issues to revisit before onboarding more tenants:

- Require merchant authentication for writes even when a tenant is missing its token configuration.
- Keep order tracking responses scoped to the authorized order. The review saw broad browser reads in the source and did not verify deployed sheet permissions.
- Recalculate order amounts from catalog prices and fees in the backend.
- Make schema checks reproducible from a clean checkout. The review's local run was missing a test dependency.

These are review findings, not verified fixes. See the [readiness audit](READINESS_AUDIT.md) for the earlier launch review and the [development guide](../database/DEVELOPMENT_GUIDE.md) for database work.

The November 8 discussion recorded a static library release and verification of its dashboard and assets. Apps Script updates have a separate release step. The November 12 marketing and workbook onboarding changes were reported as local. [Release history](../DISCUSSIONS.md#8-november-2026)
