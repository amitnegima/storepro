# Registry, workbook and integration test cases

[Test index](README.md) · [Registry](../SPEC_MASTER_REGISTRY.md) · [Workbook](../SPEC_TENANT_WORKBOOK.md) · [Complaints](../SPEC_COMPLAINTS.md) · [Reminders](../SPEC_REMINDERS.md)

| ID | Setup and action | Expected result |
| --- | --- | --- |
| REG-01 | Configure two synthetic `LibraryV2` rows with unique slugs, sheet IDs and script URLs; open each tenant. | Each slug resolves to its own workbook and script; tenant URLs and routing agree with the registry. |
| REG-02 | Use a missing or duplicate slug, then inspect registry lookup and administrative validation. | Missing tenant is reported; duplicate identities are flagged for review. Record any lookup ambiguity and do not assume it is rejected everywhere. |
| REG-03 | Attempt protected registry actions with absent, invalid and valid admin credentials in an isolated deployment. | Invalid or absent credentials are denied; authorized operations affect only the intended test row. |
| REG-04 | Load a fictional library twice, change its branding, and open a different slug; repeat with unavailable or corrupt local storage. | The second visit shows cached details immediately, fresh values replace them, different slugs remain isolated, and storage failures do not block loading or sign-in. |
| REG-05 | With fictional service and person records, create and edit profiles in admin, including photo URL/upload, public visibility, consent and featured settings; retry with duplicate slug, stale row and invalid session. | Saved public fields appear on the intended profile; unpublished entries remain hidden, featuring requires public visibility and consent, edits preserve unrelated columns, and invalid writes are rejected. Verify on a test registry deployment. |
| BOOK-01 | Generate a starter workbook with and without fictional demo data. | Required sheets and compatible headers exist; live member/archive tabs are empty and sample rows appear only when requested. |
| BOOK-02 | Provide text containing leading zeroes, Unicode and formula-like characters in a fictional workbook. | Export preserves intended literal values and does not execute sample input as a formula. |
| BOOK-03 | Use an older test workbook with a valid alternative header layout, then create or update a member. | Values map to the intended headers without shifting columns; record any unsupported schema before using it. |
| CMP-01 | Submit a fictional complaint and update its status using the dashboard. | A complaint is recorded in the intended tenant and the status update targets that complaint; verify the sheet and response. |
| CMP-02 | Attempt a complaint status update without a session. | **Security expectation:** unauthorized status changes are denied. The local dispatch places this action before the general token check, so inspect the actual response and resulting row and record a failure if it changes. |
| REM-01 | Configure a test reminder template and controlled email/SMS provider; run a test reminder. | Rendered content uses the intended fictional values and the provider result is visible; no real recipient is contacted. |
| REM-02 | Disable reminders or omit the SMS key and exercise the reminder flow. | Observe the configured skip/error behavior; do not mark an SMS delivered without provider confirmation. |
| REM-04 | In each dashboard layout, preview each message group with fictional members, including dates at midnight and missing phone numbers. Edit the template. | Only matching active students appear, text is personalized, missing numbers are visible, and no sent or delivered status is claimed. |
| REM-05 | Open a fictional recipient link, inspect its destination without sending, and reload. Try a missing number and empty draft. | The encoded draft and normalized number are correct; the session shows only link selection and its time, never a confirmed send. The selection time clears on reload; invalid links are unavailable. |
| REM-03 | Generate a WhatsApp reminder link without sending a message. | The link contains the intended draft; creation of the link is not recorded as confirmed delivery. |

Existing [workbook](../../../tests/library/library-workbook.test.cjs), [registry password](../../../tests/registry/registry-admin-password.test.cjs), and [registry revenue](../../../tests/registry/registry-library-revenue.test.cjs) tests cover selected cases with fixtures. Onboarding, sheet permissions and external integrations require dedicated test environments.
