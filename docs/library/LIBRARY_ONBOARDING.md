# Library onboarding

## Product direction

Start with the spreadsheet edition, **free during early access**. There is no defined end date or renewal price yet; do not promise a fixed trial duration or free access forever. The future cloud edition will use Supabase/Postgres and should remain labelled **Coming later** until its complete onboarding and operational flows are ready.

Both editions should use the same library concepts: seats, floors, shifts, membership plans, members and revenue. Owners should not need to choose database infrastructure to get started.

## Owner flow

The **Study Library** choice in [signup](../../pages/website/signup.html) offers the [vendor onboarding dashboard](../../pages/website/vendor-onboarding.html) for public business details and a starter workbook. Use the separate [library setup wizard](../../pages/library/library-setup.html) for more workbook options. The wizard asks for the library name and seat count, offers schedule templates and example prices, and keeps additional floors, branding and enrollment fields under optional settings. Start with the [Study Library launch pilot](STUDY_LIBRARY_PILOT.md) for the next rollout.

Offer one Excel workbook containing:

| Tab | Purpose |
| --- | --- |
| Start Here | Explain the workbook and the assisted connection step. |
| Config | Library details, seats, shifts and enrollment settings. |
| Products | The selected membership plans and prices. |
| Members | Current backend headers; no member records. |
| Members_Archive | Member headers plus archive fields; no records. |
| Demo Members | Optional fictional examples, separated from live records. |

Keep IDs, phone numbers and identity fields as text. Samples must use the chosen plans, seat prefix and schedules, and must not be inserted into `Members` automatically. CSV downloads can remain a secondary option.

The workbook works as an editable Excel file and can be imported into Google Sheets. **Downloading it does not activate enrollment or the dashboard.** The current web application reads Google Sheets and writes through a tenant's Apps Script deployment; it does not synchronize with a local Excel file.

After download, offer help connecting the workbook. The owner should see one clear next action, not a developer setup checklist. Do not imply that a contact link has submitted a request or provisioned a library.

## Operator connection checklist

These are assisted setup tasks, not additional mandatory wizard pages:

1. Import the workbook into the owner's Google Sheet and confirm `Config`, `Products`, `Members` and `Members_Archive` retain their exact tab names and headers. Leave demonstration data separate. Review prices, schedules and floor capacity with the owner.
2. Add [library-apps-script.js](../../scripts/library-apps-script.js) to the sheet's bound Apps Script project. Use the library backend, not the retail `createStore()` scaffold.
3. Set a unique dashboard PIN with `setupPin()` in the Apps Script editor. Replace its example value, run it once, then clear that literal from the source. It stores the hash in Script Properties. For a legacy Config PIN, run `migrateDashboardPin()` and verify the plaintext Config value was removed. Never include a live PIN in the starter workbook.
4. Deploy the library script as a web app under the sheet owner's account and retain its `/exec` URL. Configure sheet access needed by the current application without granting public editing rights.
5. Add the tenant's unique slug, SheetID, ScriptURL and `LibraryV2` type to the registry. Confirm routing opens `enroll.html?store=<slug>` and `dash.html?store=<slug>`.
6. Verify dashboard login, plan display, total available seats and one test enrollment/payment. Remove the test record and confirm opening revenue before handing over the links. Enable reminders only after the owner opts in and their settings are verified.

Do not mark a library live until these checks succeed. Full setup details remain in the [library backend guide](../../templates/library-v2-setup-README.md).

## Cloud edition rollout

[Supabase migrations](../../supabase/migrations/) already define the database foundation. That is not a working cloud signup experience. Before opening the edition to clients, complete:

- Owner authentication and tenant membership/role assignment.
- An application backend adapter for enrollment, seats, members, payments and reporting.
- Tenant provisioning with clear retry, failure and completion states.
- A migration tool implementing the [Members-to-Postgres mapping](../database/STOREPRO_SCHEMA_V2.md#5-members-sheet---postgres-import-mapping), including rejected-row reporting and reconciliation of member counts, seat allocations, payments and discounts.
- Verification against a real Supabase project, including tenant isolation, backup/restore and one pilot tenant's full workflow.

Keep Sheets as the source of truth until a tenant's migration is verified and explicitly switched over. Preserve legacy IDs and an export of the original workbook. Roll out the cloud edition after pilot clients validate it; do not silently change an existing library's storage or pricing.
