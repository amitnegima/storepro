# StorePro

**Website:** [storepro.in](https://www.storepro.in)

StorePro serves tenant storefronts and study libraries from static HTML pages. The current application uses Google Sheets and Apps Script. The study-library spreadsheet edition is free during early access, with a separate Supabase/Postgres edition planned.

Start with the [project documentation](docs/README.md) for feature context and current status. The [repository structure](docs/REPOSITORY_STRUCTURE.md) explains where to put changes, and the [engineering guide](docs/ENGINEERING.md) covers verification. The [discussion log](docs/DISCUSSIONS.md) records decisions and open items from the project chat.

## Features

- **Storefront templates** for fast food, restaurants, dhabas, grocery, and meat shops
- **Study library tools** for enrollment, seats and shifts, membership renewals, and revenue reports
- **Google Sheets backend** with Apps Script for application writes
- **Shopkeeper Dashboard:** Real-time order management with notifications
- **WhatsApp Integration:** Order notifications + customer messaging
- **UPI Payments:** QR code + GPay/PhonePe/Paytm deep links
- **Order Tracking:** Customers track orders in real-time
- **PWA Support:** Install as app on mobile
- **Multi-tenant:** One codebase serves unlimited stores

## Architecture

```
Customer → storepro.in/fastfood.html?store=slug
                    ↓
           Google Sheets (JSONP read)
           Google Apps Script (write orders)
                    ↓
Shopkeeper → storepro.in/dashboard.html?store=slug
```

## Project layout

| Area | Where to start |
| --- | --- |
| Directory and tenant routing | [index.html](pages/website/index.html), [home.html](pages/website/home.html) |
| Marketing, signup, and contact | [homepage-modern.html](pages/website/homepage-modern.html), [signup.html](pages/website/signup.html), [website context](docs/website/CONTEXT.md) |
| Vendor onboarding | [vendor-onboarding.html](pages/website/vendor-onboarding.html), [onboarding context](docs/platform/VENDOR_ONBOARDING.md), [study-library pilot](docs/library/STUDY_LIBRARY_PILOT.md) |
| Library setup and operations | [library-setup.html](pages/library/library-setup.html), [enroll.html](pages/library/enroll.html), [dash.html](pages/library/dash.html), [library context](docs/library/CONTEXT.md) |
| Retail storefronts and management | [store.html](pages/retail/store.html), [dashboard.html](pages/retail/dashboard.html), [admin.html](pages/admin/admin.html), [platform context](docs/platform/CONTEXT.md) |
| Frontend styles and scripts | [Asset map](assets/README.md) |
| Shared branding | [assets/brand](assets/brand/), [brand guide](docs/website/STOREPRO_BRAND_GUIDE.md) |
| Sheets backend | [scripts](scripts/README.md), [template catalog](templates/README.md) |
| Automated and manual tests | [Automated test suites](tests/README.md), [library test cases](docs/library/tests/README.md) |
| Future cloud database | [supabase](supabase/README.md) |
| Retail push notifications | [push relay guide](push/README.md) |

HTML sources live in `pages/` by domain. The build publishes their existing root-level filenames alongside the service worker and PWA manifest, preserving tenant URLs. The [HTML page map](docs/PAGES.md) identifies entry points and older variants.

Existing root-URL images are grouped in [public-files](public-files/) by branding and copied to the same public filenames during the build. Other browser assets remain organized under [assets](assets/README.md).

## Local development

For VS Code Live Server on port 5500, open the parent workspace containing the `storepro` folder and start Live Server. In a terminal in this repository, run `npm run dev:live` and keep it running. Open [StorePro on Live Server](http://127.0.0.1:5500/storepro/dist/index.html), then choose **Shared rides**. This command builds the site, creates public-asset links in the parent workspace and starts the local ride API on port 4173; it refuses to replace existing paths. The site and API must both be running. Use the same hostname (`127.0.0.1` or `localhost`) on both ports.

Alternatively, run `npm run dev:rides` and open [StorePro on port 4173](http://127.0.0.1:4173/) to serve the complete site and API from one server. Run `npm run rides:operator-key` in your terminal to issue a replacement local operator key, then use **Operator access → Add driver** to issue a driver key. Restart either command after source changes. The [local onboarding dashboard](http://127.0.0.1:4173/vendor-onboarding.html) offers **Load Study Point example** for the library flow.

Use Node.js 22 or newer. Run `npm ci` once per checkout to install the check tooling, then run the source checks and tests from this directory.

```text
npm ci
npm run check
```

Use `npm run check:static` for syntax and asset references, or `npm test` for the domain-organized automated suites. For browser, Apps Script, and database verification, see the [test matrix](docs/ENGINEERING.md#verification).

## Deployment

Vercel runs the site build and serves `dist/` using [vercel.json](vercel.json). The root `/` serves `index.html`. Apps Script web apps and the push worker each have their own deployment. This build configuration is a local change until deployed and verified.

Review the intended files before committing. A push to `main` triggers the configured Vercel deployment. See the [release history](docs/DISCUSSIONS.md#8-november-2026) for the last release discussed in this chat.

## Config Keys

Each store has a Google Sheet with a Config tab. Key settings:

| Key | Example | Purpose |
|-----|---------|---------|
| ShopName | Shri Balaji Fast Food | Store name |
| Phone | 919711402685 | Primary phone |
| Phone2 | 919711784614 | Secondary phone |
| WhatsApp | 919711402685 | WhatsApp number |
| Address | Shop No. 4, Surat Nagar... | Store address |
| VegOnly | Yes | Pure veg restaurant |
| HeroTitle2 | !! Jai Shri Balaji Maharaj !! | Blessing text |
| DeliveryFee | 0 | Delivery charge |
| PackingFee | 0 | Packing charge |
| DashboardPIN | 1234 | Dashboard access PIN |
| OrderScript | https://script.google.com/... | Apps Script URL |

## Support

✉️ Email: [amitnegimca@gmail.com](mailto:amitnegimca@gmail.com)
