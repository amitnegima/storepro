# Library seats and floors

**Scope:** Local enrollment, dashboard and tenant script; see [specification overview](EXISTING_FEATURE_SPEC.md) for evidence and production status.

Students can select configured seats and shifts during [enrollment](SPEC_ENROLLMENT.md). Open floors contribute to availability. A full-day assignment conflicts with all shifts on that physical seat; compatible timed shifts may share it. Staff can view occupancy, assign and reassign seats, block seats or shifts, and configure floors in the dashboard.

The local script validates assignments and supports previewing and applying floor moves with a migration log. Its move and lock logic checks destination capacity and protects at least one open floor. [Dashboard code](../../assets/library/dashboard.js) · [Tenant script](../../scripts/library-apps-script.js) · [Floor tests](../../tests/library/library-floor-move.test.cjs) · [Cutover steps](../../templates/library-v2-setup-README.md#floor-1-cutover-for-an-existing-library)
