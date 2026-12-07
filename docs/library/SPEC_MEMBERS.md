# Library member management

**Scope:** Local dashboard and tenant script; see [specification overview](EXISTING_FEATURE_SPEC.md) for evidence and production status.

Staff can add walk-ins, approve or reject pending enrollments, edit member details and payment amounts, renew, reassign, soft-delete and restore members, and archive records. Renewal saves an archive snapshot before updating the current membership. Online enrollment normally starts pending when approval is enabled; authenticated staff can create active walk-ins. [Enrollment](SPEC_ENROLLMENT.md) · [Dashboard logic](../../assets/library/dashboard.js) · [Write handlers](../../scripts/library-apps-script.js)

Membership data is stored in `Members`; snapshots and older records use `Members_Archive`. See [workbook contract](SPEC_TENANT_WORKBOOK.md) for fields and [revenue and reports](SPEC_REVENUE_REPORTS.md) for the limits of payment summaries. Verify changes and failure handling in a test tenant; some dashboard commands do not reliably confirm the server result. [Transport limitations](SPEC_TENANT_SCRIPT.md)

Locally, the editable WhatsApp welcome message after approval asks for payment within 24 hours and notes that the seat may otherwise be offered to another student. The message does not automatically release the seat. Dashboard deployment and browser verification are pending. [Welcome message](../../assets/library/dashboard.js)
