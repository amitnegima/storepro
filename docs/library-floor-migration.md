# Library floor migration

Both floors can accept bookings at the same time. In the library dashboard, use **Settings → Shifts & seating → Floors** to update the lock controls. Open another floor before locking or removing the only open floor.

## Move current Floor 1 members to Floor 2

1. Deploy the current [library Apps Script](../scripts/library-apps-script.js) to the existing web app. In **Services**, add **Google Sheets API** v4 with the identifier **Sheets**. Under **Deploy → Manage deployments**, update the active deployment to a new version to keep its existing URL. [Google's setup guide](https://developers.google.com/apps-script/advanced/sheets)
2. Make a private workbook copy and check the configured Floor 2 capacity and reservations. Pause direct edits to the Members and Config tabs during preview and confirmation.
3. Open **Move to Floor 2** and review the proposed seats for active and pending members. Confirming opens Floor 2, locks Floor 1, and records old and new seats in the **Floor_Migrations** tab in the same update. Membership dates, shifts, payments, and historical records stay intact.
4. If the result is unconfirmed, retry the same preview to check whether the move was applied. Verify the updated seat map, floor occupancy, and shift report. Reopen Floor 1 if both floors should continue accepting bookings.

Run `node --test tests/library-floor-move.test.cjs` to verify the migration and the last-open-floor rule using fictional records.
