# Library settings

**Scope:** Local dashboard and tenant script; see [specification overview](EXISTING_FEATURE_SPEC.md) for evidence and production status.

The dashboard exposes operational settings for enrollment fields, seating and shifts, reminders, appearance, data and access, and tests and tools. Tenant settings reside primarily in the `Config` sheet. Examples and setup guidance are in the [tenant workbook contract](SPEC_TENANT_WORKBOOK.md) and [setup guide](../../templates/library-v2-setup-README.md). Floor locks and moves have additional rules in [seats and floors](SPEC_SEATS_FLOORS.md).

The dashboard sends configuration changes to the tenant Apps Script. Check the actual save response and deployment before relying on a change; some commands have a fallback that cannot confirm the server result. [Transport limitations](SPEC_TENANT_SCRIPT.md) · [Dashboard logic](../../assets/library/dashboard.js)
