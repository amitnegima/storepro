# Enrollment and member test cases

[Test index](README.md) · [Enrollment spec](../SPEC_ENROLLMENT.md) · [Member spec](../SPEC_MEMBERS.md)

| ID | Setup and action | Expected result |
| --- | --- | --- |
| EN-01 | Open enrollment for a known synthetic slug, then an unknown slug. | Known tenant loads its identity and configured options; unknown tenant shows a useful error without showing another tenant's data. |
| EN-02 | Configure required fields and photo; submit with each required input missing, then complete it. | Missing or invalid inputs are identified and submission is blocked; valid inputs can proceed. |
| EN-03 | With approval enabled, select an available plan, shift and seat and submit a valid enrollment. | One `Members` row is created with the selected values, zero initial payment and pending status; the UI shows a receipt only after an accepted response. |
| EN-04 | Disable approval and submit a valid public enrollment. | One record is created with active status, subject to the deployed configuration and backend version. |
| EN-05 | Simulate an unknown response after the server saves; retry the same request. | Retry retains the member ID; the backend reports the existing ID or duplicate and only one row exists. |
| EN-06 | Make a selected seat unavailable before submitting. | The server rejects the assignment; the form remains usable and availability can be refreshed. |
| EN-07 | Start an upload and attempt to submit, then simulate an upload failure. | Submission waits during upload; failure is visible and the student can correct or retry without silently losing form data. |
| MEM-01 | Sign in as staff; add a walk-in with a valid available seat. | A single active member is created with walk-in enrollment mode and the selected details. |
| MEM-02 | Submit pending enrollments; approve one and reject another. | Approval activates the intended member; rejection follows the configured implementation's deletion behavior and neither changes the other member. |
| MEM-03 | Record a partial payment, inspect the balance, then update the payment. | Saved amount and displayed balance agree with the selected plan and discount; reload preserves the recorded values. |
| MEM-04 | Renew a member and inspect the member and archive sheets. | A prior membership snapshot is saved and the current record reflects the new dates, status and payment details. |
| MEM-05 | Soft-delete an active member, then restore it while its former seat is occupied. | Deleted status is retained for history; restoration must not silently create a conflicting assignment. Confirm the response and resulting rows. |
| MEM-06 | Simulate a failed or unconfirmed staff save. | Record whether the UI accurately reports the result and preserves the user's input; inspect the sheet before retrying to avoid a duplicate or unintended change. |

Coverage: no dedicated enrollment/member lifecycle automated suite was found in `tests/`; cases above are proposed browser and test-sheet checks, not executed results.
