# Dashboard access and settings test cases

[Test index](README.md) · [Dashboard access spec](../SPEC_DASHBOARD_ACCESS.md) · [Settings spec](../SPEC_SETTINGS.md)

| ID | Setup and action | Expected result |
| --- | --- | --- |
| DASH-01 | Open a valid tenant dashboard and enter an incorrect PIN followed by the correct PIN. | Incorrect PIN is rejected; valid PIN opens the matching tenant's dashboard. |
| DASH-02 | Reload a valid session, revoke its token, and reload again. | A valid session resumes after verification; a revoked session returns to sign-in or prompts for it. |
| DASH-03 | Simulate 60 minutes of inactivity, then repeat with activity before the deadline. | Inactivity signs out; activity extends the deadline. Test with a simulated clock rather than waiting. |
| DASH-04 | Fail a tenant sheet load after sign-in and then retry. | Error and retry are visible; incomplete data does not appear as fully available seats; successful retry restores the view. |
| SET-01 | Change a non-sensitive setting in a test tenant and reload. | A confirmed save appears after reload and is reflected in the affected view. |
| SET-02 | Change a setting while the server is unavailable or its response is lost. | Record the actual response and sheet state; an unconfirmed write must not be counted as confirmed without independent evidence. |
| SEC-01 | Without a staff session, attempt direct access to the test `Members` sheet and protected script actions. | **Security expectation:** unauthorized users cannot obtain private data or perform protected writes. Record any exposure as a failure; PIN UI alone is not proof of isolation. |
| SEC-02 | Use tenant A's session and identifiers to request or alter tenant B's data. | **Security expectation:** cross-tenant access and mutation are denied; verify both sheets and the network response. |
| SEC-03 | Test the local general-token and complaint-status endpoints without a token in an isolated deployment, including the no-stored-token state. | Record the actual result. The local implementation has a legacy no-token path and dispatches complaint status before its general check; compare this with the desired access policy rather than assuming denial. |
| SEC-04 | With attendance enabled, call attendance actions without a token and using GET. | Attendance actions are denied; authenticated POST succeeds when properly configured. |

Existing [attendance tests](../../../tests/library/library-attendance.test.cjs) cover the attendance POST/token boundary with simulated services. Other cases need browser or test-deployment verification; do not use real records.
