# Study library specifications

These specifications describe the local checkout reviewed on 2 December 2026. Local files include uncommitted changes and may differ from production. The site, master registry script, and each tenant script deploy separately. No live workbook, authenticated endpoint, or production transaction was inspected for these documents. Proposals are not presented as implemented features.

Use the [library test case index](tests/README.md) for scenarios, existing automated coverage, and environment-specific verification.

## Features

| Specification | Purpose |
| --- | --- |
| [Enrollment](SPEC_ENROLLMENT.md) | Student registration, plan and seat selection, submission and retry. |
| [Dashboard access](SPEC_DASHBOARD_ACCESS.md) | Tenant lookup, PIN sign-in and session behavior. |
| [Member management](SPEC_MEMBERS.md) | Walk-ins, approvals, membership changes, payments and archives. |
| [Seats and floors](SPEC_SEATS_FLOORS.md) | Availability, assignments, floor locks and migration. |
| [Revenue and reports](SPEC_REVENUE_REPORTS.md) | Billing cycles, snapshots, dues and exports. |
| [Attendance](SPEC_ATTENDANCE.md) | QR-assisted check-in and attendance history. |
| [Complaints](SPEC_COMPLAINTS.md) | Complaint storage and status updates. |
| [Reminders](SPEC_REMINDERS.md) | Reminder tools and external messaging dependencies. |
| [Library settings](SPEC_SETTINGS.md) | Tenant configuration and operational controls. |

## Shared contracts

| Reference | Purpose |
| --- | --- |
| [Master registry](SPEC_MASTER_REGISTRY.md) | Tenant lookup, registry fields and master script. |
| [Tenant workbook](SPEC_TENANT_WORKBOOK.md) | Sheet responsibilities and member headers. |
| [Tenant Apps Script and access boundaries](SPEC_TENANT_SCRIPT.md) | Action dispatch, transport, authentication limitations and deployments. |

## System overview and verification

A library shares `/enroll.html?store=<slug>` with students and uses `/dash.html?store=<slug>` for staff. Both resolve the slug through the master registry to the tenant's spreadsheet and Apps Script web app. Browser reads use Google Sheets GViz; writes generally go to the tenant script. Photo uploads and configured messaging use external services. [Product context](CONTEXT.md) · [Setup and rollout](LIBRARY_ONBOARDING.md)

Source was reviewed and `npm run check` passed locally on 2 December 2026 (static checks and 34 tests). These tests cover selected behavior, not every feature. The [1 December discussion](../DISCUSSIONS.md#1-december-2026) reports a dashboard release and tenant Apps Script v12 at Study Point at that time. The local script declares v14; this does not establish the current live version.

Before relying on a feature in production, compare deployed site files and script versions with intended source, then check the registry row, actual workbook tabs and sharing permissions. Use a synthetic tenant for enrollment and retries, competing seat requests, staff access, walk-ins, renewals, partial payments, reports, attendance and tenant isolation. Follow the [verification matrix](../ENGINEERING.md#verification) and record the environment and results. Current deployment versions, sheet permissions, enabled integrations and triggers remain unverified here.
