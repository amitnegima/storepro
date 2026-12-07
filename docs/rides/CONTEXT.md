# Ride booking

StorePro's locally integrated ride category uses the BookMax passenger and driver service. The directory links to `/rides/`; business signup links to `/rides/driver/`. Passengers browse rides and contact drivers directly. Drivers manage vehicles and rides, confirm or block seats, and share booking-status links. Operators issue driver keys. The service does not collect payments.

The passenger and driver pages use the StorePro public mark, warm canvas and navy/blue styling. They follow the shared `storepro_public_theme` light/dark preference, with a ride-page toggle and the existing BookMax accent choices. Both pages load the shared mobile refresh behavior. The StorePro mark links back to the directory.

Passenger ride cards display the starting town, up to six named stops in travel order, the destination, and the starting fare. **Book seats** opens the seat picker for rides with availability. Passengers can toggle available seats and see the fare for the current selection. The route, pickup, departure, and advance details sit alongside booking on desktop. On phones, the booking controls appear first in the dialog. Sample rides support selection and the vehicle preview while contact actions stay hidden. [Passenger page](../../rides/public/js/app.js) · [Ride styles](../../rides/public/styles.css)

The StorePro home page shows two upcoming rides with **Review ride & fare** and **Book seats** actions. Review shows the route, row fares, pickup, token per seat and refund terms. After seat selection, **Continue** opens the passenger form. **Review booking** shows the total fare, booking token, balance after paying the token, and the driver's refund terms before opening a WhatsApp request. Edits clear the review. Sample rides support a preview. The driver confirms live bookings and collects any agreed token directly.

## Driver access and updates

1. In the local repository, run `npm run rides:operator-key` in your own terminal to issue a local operator key. This replaces any previous local operator key and invalidates its sessions. Environments configured with `BOOKMAX_OPERATOR_KEY_HASH` use the configured credential.
2. From **Driver sign-in → Operator access**, sign in and select **Add driver**. Enter the driver's registered mobile number and agreed display name. Give the one-time driver key privately to that driver.
3. The driver opens **Driver sign-in**, enters their registered number and private key, and selects **Open my workspace**. Each key is tied to one driver account. The API checks ownership for vehicle, trip, seat, booking and file operations. The operator can replace a lost key or disable an account.
4. Add the vehicle and its row fares, then post a ride. **Require a booking token** sets a per-seat amount that counts toward the fare. A trip with a token needs refund terms. **Edit trip & fares** updates these settings. **Manage seats** shows booked, open and blocked seats. Before recording a paid booking, the driver verifies receipt of the token.

Drivers can enter intermediate stops one per line in the authenticated trip editor. The local database migration gives existing trips an empty itinerary by default. Confirmed bookings lock route changes, and booking status links include the stops for that trip. For the manually managed feed, the operator enters stops in `PublicRides.ViaStops`. [Google Sheets setup](SHEETS_LISTINGS.md)

The frontend is in [rides/public](../../rides/public), the API in [rides/worker](../../rides/worker), and its database migration in [rides/drizzle](../../rides/drizzle). The StorePro build copies public assets under `/rides/`; the service uses `/rides/api/`, a scoped service worker, and its own session cookies. The original BookMax SQLite/D1 data model is separate from StorePro's tenant registry.

Run `npm run dev:live` from the repository root with VS Code Live Server on port 5500. Visit `http://127.0.0.1:5500/storepro/dist/index.html`. The ride API runs on port 4173 and accepts the matching loopback Live Server origin. Keep both servers running. The local database and operator key hash live under the current user's `.storepro/bookmax` directory outside the served workspace. Startup migrates the previous local database directory intact. When both directories exist, the server stops so the owner can reconcile them.

The passenger list combines published driver trips with public sheet listings. Driver edits appear on refresh. Sheet-only records are operator-maintained. If the sheet is temporarily unavailable and driver trips exist, StorePro shows those trips with a notice. [Google Sheets setup](SHEETS_LISTINGS.md)

After fare review, **Book** saves the request. For sheet rides, **Notify driver on WhatsApp** opens a draft with a mobile-accessible Apps Script link. The driver enters their registered number and private confirmation key to review and confirm. The UI displays the confirmed seat IDs and count after refresh. Samples save a test record. Workspace rides use their authenticated driver portal and mirror requests to the sheet. [Tracking and driver keys](SHEETS_LISTINGS.md#booking-requests-and-driver-keys)

**Release status.** The StorePro ride integration runs locally. Production needs a configured D1 database, operator secret, same-origin `/rides/api/` routing that preserves the request origin and cookies, and test-environment verification of authentication, concurrency, booking links, privacy, assets, scoped workers and rollback before release. Installed-app checks remain open. [Original service deployment](../../rides/README.md)
