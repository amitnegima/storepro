# Library test case index

These are test cases for the [library specifications](../EXISTING_FEATURE_SPEC.md), based on the local checkout on 2 December 2026. Each case is a scenario to run, not a claim that it passed. Existing automated coverage is linked where relevant; coverage may be partial. Record actual results separately as pass, fail, blocked, or not run, with date, environment, site commit, registry and tenant script versions, and evidence. Never record real member data or credentials.

| Suite | Cases |
| --- | --- |
| [Enrollment and membership](ENROLLMENT_MEMBERS.md) | Tenant lookup, registration, approval, retries, walk-ins, renewals and payments. |
| [Seats and floors](SEATS_FLOORS.md) | Availability, conflicts, floor locks, migration and retry. |
| [Dashboard and settings](DASHBOARD_SETTINGS.md) | PIN, sessions, settings, access boundaries and failure handling. |
| [Revenue and attendance](REVENUE_ATTENDANCE.md) | Cycle summaries, exports, check-ins and history. |
| [Registry, workbook and integrations](REGISTRY_INTEGRATIONS.md) | Tenant registry, workbook, complaints and reminders. |

## Running safely

Use a synthetic registry and at least two isolated test tenants with fictional members, unique test seats and test scripts. Do not send real SMS, email or WhatsApp messages or write to production during a test; use a controlled provider or intercept calls. For browser checks, serve the checkout over HTTP and exercise desktop and phone sizes. For Apps Script and sheet checks, use dedicated test deployments and workbooks. Follow the [engineering verification matrix](../../ENGINEERING.md#verification).

Run `npm run check` from the repository root for static checks and existing Node tests. Those tests use fixtures or simulated services; they do not establish live behavior. Confirm a deployment and its permissions separately. If access, a trigger, provider or version is unavailable, mark dependent cases blocked rather than passed.

For app installation, open dashboard and enrollment for two fictional tenants on HTTPS, install each where supported, and verify distinct names, icons, launch routes and StorePro loading attribution. Repeat with `?store=` links, an existing service worker, and a fresh profile. Check mobile and desktop; record browser and OS limitations separately. The identity rules are also covered by [the automated test](../../tests/library/app-identity.test.cjs).

Each case below states setup, action and expected result. Unless otherwise specified, setup means the synthetic tenant has a valid registry row, a configured workbook and tenant script, and a staff session where needed. The word **security expectation** identifies a requirement to verify, not a promise that the current implementation satisfies it. See the [known access and response limitations](../SPEC_TENANT_SCRIPT.md).
