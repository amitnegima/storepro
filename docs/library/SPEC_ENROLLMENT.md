# Library enrollment

**Scope:** Local standard enrollment implementation; see [specification overview](EXISTING_FEATURE_SPEC.md) for evidence and production status.

Students open [enroll.html](../../pages/library/enroll.html) with a tenant slug. The page loads the registry and tenant configuration, plans and membership data and reports loading errors. It offers configured shifts, plans, floors and seats, with required fields and photo constraints controlled by Config. See [seats and floors](SPEC_SEATS_FLOORS.md) and the [tenant workbook](SPEC_TENANT_WORKBOOK.md).

The page validates the form and waits for any photo upload, then constructs a member ID, dates, plan, seat and shift and posts `newMember` with zero initial payment. The local backend serializes the write, checks duplicate IDs and seat assignment, determines initial status from `RequireApproval` and staff authentication, and saves a member row. Public requests normally start pending if approval is enabled; authenticated staff can create an active walk-in. Alerts are best effort.

The [submission helper](../../assets/library/enrollment-seats.js) accepts the returned member ID or duplicate response as confirmation. A reported seat conflict displays an error and refreshes availability. If the response is uncertain, the pending request is retained for retry with the same ID. Verify that the deployed page and backend match before relying on this behavior. Photos may be uploaded to Cloudinary. [Enrollment source](../../pages/library/enroll.html) · [Backend](../../scripts/library-apps-script.js) · [Access boundaries](SPEC_TENANT_SCRIPT.md)
