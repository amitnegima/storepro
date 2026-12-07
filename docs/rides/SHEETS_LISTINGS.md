# Google Sheets ride listings

The local ride backend reads `RideListingsScriptURL` from the master registry Settings tab. Operators maintain sheet listings and availability manually. Driver, vehicle, booking and operator records live separately in SQLite/D1. Passengers confirm seat availability directly with the driver.

## Set up the private spreadsheet

1. Create a separate Google spreadsheet owned by the operator. Restrict spreadsheet sharing to authorized staff. Do not use the master registry for passenger or credential data.
2. Open Extensions → Apps Script. Paste [ride-listings.gs](../../rides/sheets/ride-listings.gs) into the bound project and run `setupRideListings` once. Approve the requested spreadsheet access. The setup creates a `PublicRides` tab and records its spreadsheet ID in script properties. It refuses to overwrite a nonempty tab.
3. Enter the public fields in that tab. Use ISO dates such as `2099-01-01` and comma-separated occupied seat IDs such as `F1,M2`. Enter intermediate stops in `ViaStops` in travel order, separated by `|` or line breaks. Use up to six different stop names of 60 characters or fewer. The `From` and `To` columns hold the endpoints. `ViaStops` is optional and can be left blank for a direct ride. Set `Status` to `open`, and set both `Public` and `DriverConsent` to `yes` after the driver consents to publishing their name and phone. Use a unique RideID. The feed omits invalid rows and publishes the fields it returns. Keep credentials, passenger details and private addresses out of these columns. [Fictional sample](../../rides/sheets/sample-public-rides.csv)
4. Deploy the bound script as a web app running as the owner, with access for the intended public audience. Anyone who has its URL can read the returned public listings. Keep the spreadsheet itself private. Test the feed with fictional records first.
5. Start the local server. It reads the feed URL from the master Settings tab:

```powershell
npm run dev:live
```

With VS Code Live Server running on port 5500, open `http://127.0.0.1:5500/rides/`. StorePro fetches the feed on refresh. If Google Sheets is unavailable, published driver trips still appear with a notice. When neither source can provide listings during an outage, the page offers a retry. Set `BOOKMAX_SHEETS_URL` to override the master setting for a test deployment.

## Verified feed

Optional column `BookedSeats` lists confirmed seat IDs that also appear in `OccupiedSeats`. Use `none` for a verified count of zero. A blank or absent column displays occupied seats. For a required token, set `Advance` to the amount per seat and enter the refund conditions in `RefundTerms`. The passenger review deducts the token from the total when showing the remaining balance.

On 8 December 2026, the existing **Book Ride** deployment was updated to version 3 at the same URL. The owner preview, anonymous public feed, local API and StorePro homepage on port 5500 all reported two booked and seven open for Dehradun → Mussoorie, and one booked and three open for Rishikesh → New Tehri. Both sample rows have ordered stops in column Z (`ViaStops`) and confirmed seat IDs in column AA (`BookedSeats`). Their travel dates are 8 and 9 December 2026. Sample rows support fare previews. Only real listings offer driver contact. Version 2 is available in Manage deployments for a rollback.

## Booking requests and driver keys

On 8 December 2026, version 5 was published on the existing Book Ride deployment. A test request from Live Server appeared in the private workbook. The driver link opened its mobile number and private key form. The refreshed passenger map showed F1 and M1 as booked and F2 open on the sample Max. The signed connection for workspace tracking was also verified.

The final Book button saves a row in the private `BookingRequests` tab. For a sheet ride, the passenger opens WhatsApp and sends the Google-hosted driver link. The driver reviews the private request using the registered `DriverPhone` and a Sheets confirmation key. Confirmation runs under a script lock and checks current seats, itinerary, fare and token. The public feed merges confirmed seats with the operator’s occupied seats. Test rows use fictional details and leave availability unchanged.

To issue or rotate a Sheets driver key for a published, consented ride, run `npm run rides:sheet-key -- 10_DIGIT_MOBILE` from the configured operator machine. Give the printed key privately to the driver. Append `--revoke` to disable it. This key grants access to that number’s sheet requests. Workspace driver accounts use their existing StorePro sign-in.

Workspace ride requests also persist in the ride database. The local server mirrors their status to Sheets using the private `BOOKMAX_TRACKING_URL` and `BOOKMAX_TRACKING_KEY` configuration, and retries pending updates every 30 seconds. On the configured operator machine the corresponding files are `tracking-url.txt` and `tracking-key.txt` in the private BookMax data directory. The tracking key matches the Apps Script property of the same name. A hosted workspace must serve its own API on the same public origin for drivers to open its confirmation links on another device.

## Remaining work

The master stores the feed URL. Production StorePro still requires the hosted ride API, database and private tracking configuration. Operator accounts, vehicle management and private files use the ride service.

[Feed source](../../rides/sheets/ride-listings.gs) · [Tests](../../rides/tests/sheet-listings.test.mjs) · [Ride context](CONTEXT.md)
