# Revenue and attendance test cases

[Test index](README.md) · [Revenue spec](../SPEC_REVENUE_REPORTS.md) · [Attendance spec](../SPEC_ATTENDANCE.md)

| ID | Setup and action | Expected result |
| --- | --- | --- |
| REV-01 | Create fictional payments on both sides of a 25th/26th boundary and inspect the cycle view. | Records and cycle labels follow the applicable 26th–25th logic; compare amounts with source records. |
| REV-02 | Snapshot a completed cycle and invoke the same snapshot again. | A saved summary exists for the completed cycle; the repeated operation does not create a second snapshot for that label. |
| REV-03 | Export revenue to workbook and PDF with detail enabled, then summary-only. | Totals and selected period match the view; member details appear only when enabled and unassigned members do not acquire a floor. |
| REV-04 | Simulate unavailable revenue history and retry. | The UI identifies unavailable history and allows retry instead of silently treating it as zero. |
| REV-05 | Compare registry library revenue with controlled tenant member and history rows, including inaccessible and duplicate registry rows. | The aggregate reflects the implemented rules; invalid or inaccessible data is reported for review rather than silently counted as zero. |
| REV-06 | Save a past payment and invoke legacy re-snapshot actions after a renewal. | Saved history remains unchanged; legacy actions return `completed-cycle-locked`. A new completed cycle can still be saved once. |
| ATT-01 | Set up a private attendance spreadsheet; sign in, verify an active member in person, and check in using a membership card. | One entry with the correct member ID and India-time day is saved; the UI confirms the result. |
| ATT-02 | Repeat the same member's check-in on the same day. | The response reports the existing check-in and the sheet still has only one entry for that member and day. |
| ATT-03 | Attempt check-in for pending, expired, future-start and missing members. | The backend rejects ineligible or missing members and creates no attendance entry. |
| ATT-04 | View today and a past date; request an invalid and future date. | Supported dates show matching entries; invalid and future dates are rejected. Past-date availability depends on the deployed script version. |
| ATT-05 | Disable or remove the test attendance configuration, then request a check-in. | The action reports that attendance is not configured and does not claim a saved check-in. |

Existing [attendance](../../../tests/library/library-attendance.test.cjs), [revenue export](../../../tests/library/revenue-export.test.cjs), and [registry revenue](../../../tests/registry/registry-library-revenue.test.cjs) suites cover portions using fixtures. They do not replace real spreadsheet, desktop/mobile browser, or deployment checks.
