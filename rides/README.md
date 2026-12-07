# BookMax

> StorePro integration: the instructions below describe the original standalone project and are not a deployment recipe for this adapted `/rides/` version. Use [StorePro ride booking context](../docs/rides/CONTEXT.md) for local operation and production prerequisites.

BookMax is a nonprofit ride directory and booking record for independent Max, SUV and car drivers. The website uses HTML, CSS and JavaScript. The small JavaScript API uses Cloudflare D1, a shared SQLite database. Drivers and passengers see the same availability from different devices.

## What passengers do

1. Find a ride by towns or travel date. Open **Seats & fares** to see the three-row layout, pickup point, advance and terms. The 3D preview is optional.
2. Tap **WhatsApp driver** to open a draft message or **Call** to contact the driver. Agree the fare, advance, payment method, pickup and refund terms. Pay the driver directly if an advance is required.
3. Ask the driver for the booking link. Open it any time to see the current status, seats, fare and pickup. The link excludes the passenger’s name and number.

BookMax charges no platform fee or commission. Drivers handle payments and refunds. A message or payment alone never confirms a seat.

## What drivers do

- Open **Driver sign-in**. Enter the mobile number and private key issued by the operator. If the key is lost, the operator can issue a replacement and invalidate old sessions.
- Add a vehicle and set the permitted passenger layout and row fares under **Vehicles**. Use zero back-row seats for a two-row car. Vehicle defaults carry over when posting a new ride.
- Under **Rides**, post the route, travel date and pickup. Configure the row fares and, if applicable, an advance per seat and its refund terms. The driver can enter a boarding time and an expected booking rate to display an estimate. The model assumes independent seat arrivals at the given rate. Departure timing depends on how quickly seats fill.
- Open **Manage**, tap available seats, then **Confirm**. For a paid advance, verify receipt in your own payment app before confirming. There is a separate **Block** action for walk-in or offline occupants. Share the confirmed reference and link by WhatsApp or copy it to send through the agreed channel.
- The driver can cancel individual bookings or a whole ride. The app updates the shared status and releases seats as appropriate. Drivers notify affected passengers and handle refunds directly. Booking fares are saved at confirmation, so later fare edits apply to future bookings.
- **Profile** supports display details and a public photo. Licence and vehicle documents remain private to the driver's account. Driver onboarding and any document checks are done by the operator.

## Install on your phone

Open the HTTPS website in your regular phone browser and tap **Install app**. On Android, use Chrome's install option if offered. On iPhone, open Safari, tap **Share**, then **Add to Home Screen**. Open BookMax from the new icon. The app saves its shell for fast reopening and uses an internet connection for current seats and booking changes. [Browser install guidance](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Trigger_install_prompt)

## Public launch on the Cloudflare Free plan

Use a Cloudflare account and Node.js 22.13 or later. Set up a free `workers.dev` subdomain in that account if you have never used Workers. Run the following in the project folder:

```text
npm ci
npx wrangler login
npm run deploy
```

The first deploy creates a BookMax Worker and D1 database, applies the migration and configures an operator key. Save the key shown in your terminal in your password manager. Future deploys reuse the ignored `wrangler.jsonc` and the same database. To replace a lost operator key, run `npm run deploy -- --new-operator-key`, then save the new key. Cloudflare account access is required for these commands. Stay within the Free plan quotas for free hosting. [Workers and D1 pricing](https://developers.cloudflare.com/workers/platform/pricing/)

Open the deployed URL and choose **Driver sign-in → Operator access**. Sign in with the operator key, add a consenting driver, and give them the generated private driver key over a trusted private channel. The driver can then sign in and post their first vehicle and ride. The default support number is **+91 9717732597**. Each driver's published WhatsApp and phone contact is taken from their own account.

The public deployment starts with an empty fleet. The ChatGPT Sites preview uses a separate database and shows clearly marked example listings until a driver publishes one. On that owner-private preview, the site owner can use **Operator access → Continue as the private Site owner** after signing in with ChatGPT. Use the private preview for testing. Share the public Cloudflare URL with passengers after adding real listings and checking the requirements for the service and routes you plan to operate. [India’s Motor Vehicle Aggregator Guidelines](https://morth.nic.in/sites/default/files/circulars_document/MV-Aggregators-Guidelines-2025%20-%20English%20and%20Hindi.pdf)

If you prefer to configure Cloudflare manually, copy `wrangler.example.jsonc` to `wrangler.jsonc`, create a D1 database, and paste the database UUID into the configuration. Apply migrations with `npx wrangler d1 migrations apply DB --remote`, then run `npx wrangler deploy`. Use `npm run operator-key` to generate the credentials. Enter the **hash** at the `npx wrangler secret put BOOKMAX_OPERATOR_KEY_HASH` prompt and keep the original key private. [D1 setup](https://developers.cloudflare.com/d1/get-started/)

## Local use and verification

```text
npm run dev
npm test
```

For the StorePro integration, run `npm run dev:live` from the StorePro repository root alongside VS Code Live Server. Open `http://127.0.0.1:5500/rides/`. The local API uses SQLite and keeps its data under the current user's `.storepro/bookmax` directory. To issue or replace a local operator key, run `npm run rides:operator-key` from the StorePro repository root in your own terminal. Replacing the key signs out existing local operator sessions.

The API enforces ownership and session expiry on the server. Drivers receive individual random keys that are stored as hashes. Login is rate limited and sessions use HTTPS-only cookies in production. Seat confirmation is atomic, so a conflict cannot create a partial reservation. The optional upload is limited to 250 KB for photos and 1 MB for documents. Do not store payment screenshots, UPI PINs, OTPs or financial details in BookMax.

The frontend is in `public/`, the API in `worker/`, and the shared SQL migration in `drizzle/`. Uploading only `public/` to a static file host will serve the interface. The shared API and database are required for driver login and current availability. There is no framework or frontend build needed for Cloudflare deployment.
