# Library revenue and reports

**Scope:** Local dashboard and tenant script; see [specification overview](EXISTING_FEATURE_SPEC.md) for evidence and production status.

The dashboard presents occupancy, dues, payment and plan views, revenue cycles, and exports. Billing cycles run from the 26th to the 25th; historical snapshots are stored in `Revenue_History`. Revenue summaries depend on available records and are not a complete payment ledger. [Report details](CONTEXT.md#dashboard-and-enrollment-decisions-november-78-2026) · [Report generator](../../assets/library/revenue-report.js) · [Export tests](../../tests/library/revenue-export.test.cjs)

The master registry also has a separate local admin aggregation for libraries, whose deployment and authenticated verification remain outstanding in the recorded context. [Registry reference](SPEC_MASTER_REGISTRY.md) · [Revenue tests](../../tests/registry/registry-library-revenue.test.cjs)
