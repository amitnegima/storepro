# Library tenant script and access boundaries

**Scope:** Local Apps Script and dashboard transport; see [specification overview](EXISTING_FEATURE_SPEC.md) for evidence and production status.

The [library Apps Script](../../scripts/library-apps-script.js) is bound to a tenant workbook and locally declares version 14. It dispatches `newMember`, `newComplaint`, `updateComplaintStatus`, `verifyPin`, `verifyToken`, member updates, approvals, renewals, seat and config changes, archival, floor moves, reminders, revenue snapshots and attendance. `doPost` parses JSON and passes actions to the same dispatcher. The site, [master registry script](SPEC_MASTER_REGISTRY.md), and tenant script deploy independently.

Attendance and floor operations have explicit stricter token and/or POST checks. Other operations use the general token check, which has a legacy path allowing calls when no token is stored; the complaint status handler is dispatched before that check. These are local implementation details, not proof that every endpoint is protected.

The browser reads `Members` directly through GViz; a dashboard PIN alone does not establish spreadsheet privacy. The [dashboard command helper](../../assets/library/dashboard.js) can fall back to an image GET for some operations and report `ok` after a timeout without reading the server response; workflows requiring a response use a different error path. Verify access and write confirmation per operation before relying on transaction guarantees. [Pilot access checks](STUDY_LIBRARY_PILOT.md)
