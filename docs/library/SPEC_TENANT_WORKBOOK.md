# Library tenant workbook contract

**Scope:** Local library script and setup guidance; see [specification overview](EXISTING_FEATURE_SPEC.md) for evidence and production status.

| Sheet | Role |
| --- | --- |
| `Config` | Key/value library identity, enrollment fields, seats, shifts, reminders and display. [Examples](../../templates/library-v2-config.csv) |
| `Products` | Plans and prices, including duration, shift and stock; parts of the script support `Menu` as a fallback. [Examples](../../templates/library-v2-plans.csv) |
| `Members` | Membership records. The backend creates the sheet with headers if absent; an existing sheet needs valid headers. |
| `Members_Archive` | Member snapshots and older archived records, with `ArchivedReason` and `ArchivedAt`. |
| `Revenue_History` | Saved billing-cycle summaries. |
| `Complaints` | Complaint records and status. |
| `Floor_Migrations` | Audit records for floor moves, when used. |
| Separate attendance spreadsheet | Private `Attendance` sheet containing check-in time and member ID. |

The local `Members` header contract is `MemberID`, `EnrolledAt`, `Name`, `FatherName`, `Phone`, `DOB`, `Email`, `Aadhar`, `Preparation`, `ExamDetails`, `PhotoURL`, `Plan`, `StartDate`, `ExpiryDate`, `Seat`, `Shift`, `TotalPaid`, `Discount`, `PaymentDate`, `Status`, `LastReminderSent`, `Notes`, `AadharPhotoURL`, `EnrollmentMode`. The backend maps writes using actual headers to support older sheets; changes to names or order still require compatibility review. [Schema and setup](../../templates/library-v2-setup-README.md#data-shape) · [Backend](../../scripts/library-apps-script.js)
