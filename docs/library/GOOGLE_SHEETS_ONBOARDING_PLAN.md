# StorePro Google Sheets onboarding plan

> This assessment records the CSV-first setup and pilot discussions. See [Library onboarding](LIBRARY_ONBOARDING.md) for the current Excel workbook flow.

Reviewed 12 November 2026. This plan is based on the local working tree and Google’s published documentation. Live deployments, workbook sharing settings, merchant usage and Google account permissions still need verification.

## Current customer and next priority

On 12 November 2026, the founder reported that Study Point uses StorePro’s [operator dashboard](https://study-point.storepro.in/dash.html) and [student enrollment page](https://study-point.storepro.in/enroll.html) and is happy with it. The live pages could not be independently opened during this review. This is evidence of adoption and satisfaction at one study library. Usage frequency, willingness to pay and the setup effort for a second library still need to be measured.

**Prioritize a second study library before the food pilot below.** Ask the current owner which tasks they rely on most, what changed in their day-to-day work, and whether they know another operator with a similar setup. Check usage with the owner’s permission and ask what they would pay for ongoing setup and support. Record the useful workflows in their words.

1. Document Study Point’s setup using a synthetic workbook. List the configurable plans, shifts, seats, branding, enrollment fields and operator roles. Leave student data out of demos and templates.
2. Test a separate study-library tenant with synthetic records. Verify its enrollment, seat assignment and dashboard flows, including two students selecting the same seat, retries and cross-tenant access. Review existing workbook sharing and direct browser reads before collecting another library’s student records. Use the access principles below and adapt the order-specific checks to enrollment.
3. Onboard one similar library using the same pages and record every manual step, configuration change and code change. Check after the first real enrollment and again after one week. Measure setup and support time, whether staff can manage enrollments independently, and whether the owner will pay for continued use.
4. Use the second onboarding to decide which setup steps deserve automation. Revisit the food pilot if it becomes a deliberate second market to test.

## Study Point feedback and implementation

The owner’s recurring work is onboarding students manually, re-enrolling returning students, and finding who still owes fees. The owner values revenue reporting and visibility into physical seats and half-day and full-day availability. Preserve those strengths when designing the next operator workflow. Track the time and number of steps it takes to enroll a new student, renew one and identify a balance due.

### Available now

Open [Library setup](../../pages/library/library-setup.html) from a local server or open the file directly in a browser. It runs independently of Study Point’s enrollment and dashboard pages. Choose **Half-day + full-day**, **Full-day only**, or **Extended hours** and apply the template. Adjust the example prices and hours. Configure identity, public contact details, colors, floor capacities, seat layout, shifts, plan durations and fees, enrollment fields and staff approval. The preview shows empty capacity per schedule. The schedules draw from the same physical seats, and a full-day reservation consumes one seat across all timed shifts.

Download `Config.csv` and `Products.csv`. In a new private synthetic test workbook, import each file into its corresponding tab. Turn off Google Sheets' automatic conversion of text to numbers, dates and formulas during import so phone numbers and labels keep their intended values. Review the settings before deploying any runtime. The setup page creates local downloads and has no Google account connection, deployment credentials or live data access. It does not provision a tenant or activate the existing runtime.

### Next build order

| Priority | Deliverable | Verification |
|---|---|---|
| 1 | Build a private backend path for the new library. Serve public plans and aggregate seat availability while keeping student and payment data behind staff authorization. Review the existing enrollment flow’s direct `Members` read before reusing it for real students. | Two synthetic tenants work with private workbook permissions. Only authorized staff can read student or payment records for their own library. |
| 2 | Make new enrollment quick. Use a short student form and an operator queue with seat, shift, plan and approval state. Support operator-assisted enrollment for walk-ins. | A student or operator completes enrollment from a phone. A duplicate submission or conflicting seat reservation gets a clear result. |
| 3 | Simplify re-enrollment. Give staff one action that opens the existing membership with the current plan, shift and seat filled in. Show the new dates, balance and seat conflicts before confirmation. | An early or expired renewal keeps the same student identity, records a distinct renewal, and preserves payment history. |
| 4 | Make unpaid and partial payments easy to find. Surface a list ordered by due date, show each outstanding balance, and give staff a way to record a payment and contact the member. Reuse the existing dues and renewal logic where it matches the new data model. | One staff member can find an unpaid or partially paid student and record the balance collected. Revenue reports distinguish money received from amounts still owed. |
| 5 | Compare availability and reporting against Study Point’s current workflow. Count physical seats separately from shift availability and full-day availability. Reconcile collected revenue with known payments for the selected period. | Staff can answer how many seats are free by shift, how many full-day seats are available, and how much was collected without reading the raw Sheet. |
| 6 | Dry-run the complete setup before onboarding the second library. Use the new page and a synthetic workbook, then refine the checklist based on setup time and manual steps. | The owner can select a template, get an accurate preview, and complete a first enrollment and renewal with the setup operator. |

## Optional food-service pilot

Launch an assisted pilot for **three takeaway cafés or fast-food shops**. Each merchant gets a branded menu link they can share on WhatsApp, a simple pickup order flow, and a merchant dashboard to accept and complete orders. Use one private workbook per merchant during the pilot. Offer to import their first menu and walk them through one real workflow with a test order. Customers open the link without installing an app or signing in to Google.

Start with pickup and payment at pickup. Keep UPI reconciliation, delivery rules, automated WhatsApp, memberships, appointment booking and additional templates outside the pilot scope. A merchant can join with an existing menu in a Sheet or CSV, or send the menu to StorePro for assisted entry. The value to test is whether the owner receives and fulfils orders more easily after sharing the link.

For the pilot, provision workbooks under a dedicated StorePro operations account and give each verified owner access to their own workbook. Explain that StorePro controls the pilot workbook and offer a CSV export or a copy on exit. Merchant-owned Sheets through Google authorization are a later product choice. Confirm whether owners actually edit the Sheet or prefer the dashboard before building that integration.

## What the repository already provides

| Area | Current implementation and implication |
|---|---|
| Merchant intake | [signup.html](../../pages/website/signup.html) checks the slug and sends `requestStoreOnboarding`. [The registry script](../../scripts/registry-apps-script.js#L804) records a request and attempts email notifications. [admin.html](../../pages/admin/admin.html) describes manual fulfilment. Signup is already an assisted intake path. |
| Provisioning | The registry’s `createStore` copies or scaffolds a workbook and configures the tenant. It is reachable through public dispatch in the local code and the template path grants link-view access. The provisioning path also writes legacy credential fields to `Config`. Keep the scaffolding ideas and change its access and defaults before using it for new merchants. [Registry dispatch and provisioning](../../scripts/registry-apps-script.js#L564) |
| Storefront and dashboard | The legacy fast-food storefront reads `Config` and `Products` through `gviz` and contains an `Orders` read for tracking. The dashboard reads `Orders` through `gviz`. The V2 scripts also contain `gviz` reads. Pick one storefront/dashboard pair for the pilot after testing both with synthetic data. Verify every path that can resolve to the pilot slug. [Storefront](../../pages/retail/fastfood.html#L2892), [dashboard](../../pages/retail/dashboard.html#L493), [V2 storefront](../../assets/retail/storefront/fastfood-v2.js#L63), [V2 dashboard](../../assets/retail/dashboard/dashboard-v2.js#L833) |
| Authentication and orders | The store Apps Script has token issuance, legacy PIN migration and an order-ID duplicate check. Reuse the order logic where it fits, verify all server-side access checks, and test simultaneous duplicate submissions. An authenticated page still needs a private data source. [Store Apps Script](../../scripts/store-apps-script.js#L158) |
| Templates and future storage | [Tenant setup script](../../scripts/tenant-setup-script.js) and [CSV templates](../../templates/) give you a starting schema. [Supabase migrations](../../supabase/migrations/) and the [platform architecture proposal](../platform/PLATFORM_ARCHITECTURE.md) give you a path to Postgres when you need stronger transaction guarantees or richer tenant operations. |

Two signup issues deserve early attention. The browser currently puts contact information in the signup URL query. The registry catches a queue write error and can still return success, with a 30-minute turnaround and an email confirmation message even if delivery fails. Move intake to POST, acknowledge only after durable storage, report email independently and set a turnaround you can staff. Verify that the workbook containing `Onboarding Requests` is separate from any browser-readable registry. [Signup request](../../pages/website/signup.html#L604), [registry queue](../../scripts/registry-apps-script.js#L787)

## Pilot architecture and data rules

Use a small server-side API between the existing HTML pages and Google. Run a technical spike using a Google Cloud service account with access explicitly granted to the two synthetic workbooks and a private intake/registry workbook. Store credentials in the hosting environment, verify the intended sharing works with the account you will use, and keep the merchant experience independent of Apps Script deployment. A service account with access to multiple files needs strict server-side tenant mapping and has a shared per-user quota. Keep provisioning manual until you have measured it.

| Data or operation | Proposed location and access |
|---|---|
| Public storefront | Cached response from a read-only API keyed by the public slug. Allowlist shop name, opening hours, merchant-approved contact details, and active product IDs, names, prices, categories and images. |
| Tenant lookup | Private registry with stable tenant ID, unique normalized slug, workbook ID, status and schema version. Resolve workbook IDs server-side. Unknown and paused slugs have explicit states. |
| Merchant workbook | Private `Config`, `Products` and `Orders` tabs. Document column names, allowed status values and required fields. Use stable product IDs and integer minor units in application calculations. Keep phone numbers as text and input cells literal. Protect machine-managed headers and order columns from accidental edits. |
| Merchant access | Use a managed sign-in and verify tenant membership on every merchant API request. Keep auth credentials, PINs, tokens and push secrets out of Sheets and frontend bundles. |
| Checkout | Server validates items, prices, quantities and store availability. Scope a checkout request ID to the tenant and enforce concurrent deduplication with a durable unique claim. Retain the same request ID on retry. Reconcile an uncertain write by checking the existing order before attempting another append. Only show confirmation once the order is recorded. |
| Customer tracking | Use a high-entropy per-order token. Return a minimal status and estimated pickup time when available. A phone number or a sequential order ID alone grants no access. |
| Contact details and support | Collect the minimum order and merchant contact data needed. Set a retention period and document who can see the data, export it or request deletion. Keep raw contact data out of analytics and URLs. |

The pilot can keep Sheets as the merchant’s operational workbook and use a small durable store for tenant membership, idempotency claims and provisioning state if needed. If the Sheets write path cannot pass the timeout and duplicate-order tests, use the existing Postgres direction for orders and keep Sheets as the menu editor and export surface. Define one system of record per data type. Keep an export format with tenant, product and order IDs so a later move can be reconciled.

## Work in this order

| Step | Work | Done when |
|---|---|---|
| 1. Define the pilot | Talk to three local operators about their current ordering workflow, menu format, who edits prices and how they confirm pickup. Choose one storefront/dashboard pair and agree on the offer. | Each merchant has a concrete workflow to try and a person responsible for handling test orders. |
| 2. Establish the access boundary | Inventory local and live routes, deployments and sharing permissions. In staging, use two private synthetic tenants. Add a public catalog read and authenticated dashboard read through the server. Gate provisioning to operators. Review old public workbooks and deployments, revoke unintended sharing, remove legacy credential rows and rotate any credentials that were exposed. Coordinate legacy cutover before flipping permissions so active pages can keep working. | An unauthenticated visitor can read only the intended catalog. Merchant A cannot access B. Pilot pages work with private workbook permissions and have no legacy private-tab fallback. |
| 3. Fix intake and provisioning | Use a validated, rate-limited POST and return a request ID after a durable write. Store a request once and preserve it on notification failure. Track `received`, `verified`, `provisioning`, `preview`, `live`, `paused` and `failed`. Reserve the slug atomically and save the workbook ID before retryable setup steps. Use operator approval before publish. | Repeated form submits, slug conflicts, failed email and interrupted setup are recoverable. Retrying creates one tenant and reuses its workbook. |
| 4. Finish a complete pickup order | Connect catalog, checkout, tracking and dashboard updates. Validate prices server-side, persist the order before showing success, and support accepted, ready, completed and cancelled states. Check tenant branding and old service worker caches on the intended links. | An order from a customer phone appears once in the correct dashboard. The merchant changes status and the customer sees it. A timeout, offline submission or blocked write gives a recoverable error. |
| 5. Onboard one shop, then two more | Confirm merchant contact and access. Import a small menu, fix invalid or duplicate rows, preview on a phone, run a marked test order, then give the owner the storefront link, dashboard link, workbook link and a short guide. Check in after the first real order and at day seven. | The owner changes a price, fulfils a test order and shares the link. StorePro can export that shop’s data and pause the store. |
| 6. Decide what to automate | Review requests, setup effort, real orders, repeat use and support. Automate menu import or setup only where the pilot identifies a repeated bottleneck. Test willingness to pay for managed setup or ongoing service separately from Google’s usage charges. | You have a repeatable onboarding checklist and evidence of what owners will use and pay for. |

## Pilot checklist and decision criteria

- [ ] From a clean browser, open a valid, unknown and paused store. Verify the correct menu, branding and contact details in each applicable state.
- [ ] Verify that anonymous visitors and other merchants cannot read a private workbook, another store’s orders or the signup queue, including on alternate pages and stale cached clients. Confirm an authorized owner can edit the correct menu.
- [ ] Verify that invalid menu rows and stale prices are handled clearly. Check an empty menu, unavailable item, duplicate product ID and manual price edit.
- [ ] Simulate double submit, concurrent retry, quota errors and a lost response after an order write. Reconcile orders with the merchant dashboard and verify that there is one order per checkout request.
- [ ] Simulate a failed queue write, email failure, slug collision, interruption after workbook creation and revoked workbook access. Verify user-visible status and operator recovery.
- [ ] Record request-to-live time, hands-on setup minutes, time to first real order, successful/failed checkout writes, duplicates, support minutes, API errors and owner activity after seven days. Use event counts and request IDs in logs.
- [ ] Suggested first decision gate, to adjust after the first shop. Get all three shops through a test order, at least two through a real order within seven days of publishing, and at least two to update their menu without help. Aim for 30 minutes or less of hands-on setup per shop. Require zero known private-data exposure and resolve every lost or duplicate pilot order before expanding.

If onboarding takes too long, fix imports or simplify the setup. If links get traffic but orders stall, observe the checkout on customer phones. If orders arrive but go unfulfilled, work on the merchant alert and acceptance flow. Consider Postgres for transactional data when concurrent operations require database guarantees, quota errors recur during normal use, or team permissions and reporting become difficult to enforce. Consider Google Picker and `drive.file` when multiple merchants explicitly want to connect and retain ownership of their workbooks. Start with a one-file proof of concept that handles consent, revoked access, reconnect and export. [Google Drive API scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)

## What free Google Sheets means

Google’s Sheets API documentation lists standard use at no additional cost, with default limits of 300 read requests and 300 write requests per minute per project, and 60 each per user per project. It also flags planned charges for exceeding quota limits. Check the project’s actual quota and billing settings before scaling. For a shared service account, batch reads, cache public catalogs, avoid polling each workbook for every customer and retry transient quota errors with bounded exponential backoff. [Sheets API limits and pricing](https://developers.google.com/workspace/sheets/api/limits)

Apps Script has separate limits. The published consumer-account limits include six minutes per execution, 30 simultaneous executions per user and 100 email recipients per day. A web app that executes as the deployer uses that identity’s permissions. Track shared-account usage and treat email as a notification for a durable request. Budget separately for hosting, a domain, support time, payment integrations and messaging as they enter scope. [Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas), [Web app execution identity](https://developers.google.com/apps-script/guides/web)

**First build session.** Create two synthetic private workbooks and prove that one storefront can show a public catalog while only the correct signed-in merchant can read orders. Then fix the signup acknowledgement and operator-only provisioning before collecting pilot merchants’ data.
