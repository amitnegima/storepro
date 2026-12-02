# Library attendance

**Scope:** Local dashboard and tenant script; see [specification overview](EXISTING_FEATURE_SPEC.md) for evidence and production status.

When configured, staff use membership-card QR links, verify the person in front of them and record a check-in. The local backend requires an active membership within its dates and prevents a second check-in for the same member on the same India-time day. Staff can view supported past dates. A separate private spreadsheet holds attendance time and member ID. [Attendance code](../../assets/library/attendance.js) · [Setup](../../templates/library-v2-setup-README.md#optional-attendance-setup) · [Tests](../../tests/library/library-attendance.test.cjs)

The recorded 1 December Study Point tenant script was v12; the setup guide says past-date attendance requires v13 or later. The currently deployed version needs confirmation.
