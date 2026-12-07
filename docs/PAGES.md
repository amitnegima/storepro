# HTML page map

StorePro serves static HTML. Source pages are grouped under `pages/`; the build publishes each at the root of `dist/` using its original filename. The public filename remains part of tenant routing, saved links, Apps Script, and installed apps. Use [the asset map](../assets/README.md) for shared CSS and JavaScript.

## How to organize changes

- Use the domain sections below to find the page; keep its existing public filename and `?store=` behavior stable. Public links also appear in registry data, setup guides, scripts and the service worker, so moving an HTML file into a folder is a route migration.
- Keep page entry markup in its domain folder under `pages/`. Put reusable JavaScript and CSS in the corresponding `assets/library/`, `assets/site/`, `assets/retail/`, or `assets/admin/` area; follow the [asset map](../assets/README.md). Page filenames must be unique across domains because the build publishes them to one URL namespace.
- Keep each feature's specification and test cases linked from the [documentation index](README.md), and place automated tests in the matching [test domain](../tests/README.md).
- For any future route migration, inventory references and saved tenant URLs, preserve old paths and query strings, and verify direct links, tenant routing, relative assets and service-worker behavior on the actual hosting target and a local static server. Check external bookmarks and deployment state before treating an older page as unused.

## Public website and routing

| Page | Role |
| --- | --- |
| [index.html](../pages/website/index.html) | Shop directory and root `/` entry. Resolves tenant links and directs customers to the appropriate page. |
| [home.html](../pages/website/home.html) | Public business homepage with details and a context-specific customer action. Opens the existing tenant landing for legacy links. |
| [Shop details and reviews](../pages/website/home.html?store=study-point-library&view=details) | Dedicated view within `home.html` for public ratings, reviews, hours, contact, and directions. |
| [tenant-home.html](../pages/website/tenant-home.html) | Existing sheet-configured tenant landing, including the `LibraryV2` enrollment route for tenants using that layout. |
| [homepage-modern.html](../pages/website/homepage-modern.html) | Study library marketing page with a setup call to action and directory link. |
| [signup.html](../pages/website/signup.html) | Business type selection and retail signup. Study Library offers the owner dashboard and a direct link to the workbook wizard. |
| [vendor-onboarding.html](../pages/website/vendor-onboarding.html) | Vendor intake dashboard with a saved browser draft, business preview and workbook export. Study Library is the first template. |
| [about.html](../pages/website/about.html), [contact.html](../pages/website/contact.html) | Product information and setup or support contact. |
| [privacy.html](../pages/website/privacy.html), [terms.html](../pages/website/terms.html) | Policy pages with shared styling and section navigation. |

## Ride booking

| Page | Role |
| --- | --- |
| [Ride booking](../rides/public/index.html) | Passenger ride search, seat and fare details, and booking status at `/rides/`. |
| [Driver workspace](../rides/public/driver/index.html) | Driver and operator sign-in, ride management, and seat confirmation at `/rides/driver/`. |

The ride service requires its own API and database; see [ride booking](rides/CONTEXT.md). The current integration is local only.

## Study library

| Page | Role |
| --- | --- |
| [library-setup.html](../pages/library/library-setup.html) | Spreadsheet setup wizard and Excel workbook download. |
| [enroll.html](../pages/library/enroll.html) | Member enrollment, including plans, floors, shifts, and seat selection. |
| [enroll-book-max.html](../pages/library/enroll-book-max.html) | Separate Book Max enrollment design using the same tenant lookup and enrollment flow; open with `?store=<slug>`. |
| [dash.html](../pages/library/dash.html) | Library staff dashboard for membership, payments, reports, and settings. |
| [dash-book-max.html](../pages/library/dash-book-max.html) | Alternate staff dashboard with Book Max styling and Classic Teal as the default. Uses the same tenant access and seat map as the existing dashboard. |
| [complaint.html](../pages/library/complaint.html) | Complaint form linked from library dashboards. |
| [dashboard-library.html](../pages/legacy/dashboard-library.html) | Earlier library dashboard still referenced by retail Apps Script and the service worker. |

The legacy `library.html` route is still referenced by the routers. Its source is absent from this checkout, so it is excluded from the service worker's offline shell. See [library context](library/CONTEXT.md) for the current enrollment path.

## Retail and administration

| Page | Role |
| --- | --- |
| [store.html](../pages/retail/store.html), [fastfood.html](../pages/retail/fastfood.html), [restaurant.html](../pages/retail/restaurant.html), [dhaba.html](../pages/retail/dhaba.html), [meatshop.html](../pages/retail/meatshop.html) | Tenant storefront templates reached through the directory or tenant router. |
| [fastfood-v2.html](../pages/retail/fastfood-v2.html) | Revised food storefront linked in tenant setup guides. |
| [dashboard.html](../pages/retail/dashboard.html) | Original retail dashboard linked from tenant onboarding. |
| [dashboard-v2.html](../pages/retail/dashboard-v2.html) | Retail dashboard used in tenant guides, Apps Script links, and push notification routing. |
| [admin.html](../pages/admin/admin.html) | Registry and tenant administration. Open `/admin` on Vercel or `admin.html` on a plain static server. |

## Pages to review before archiving

| Page | Role |
| --- | --- |
| [admin-dashboard.html](../pages/legacy/admin-dashboard.html) | Library dashboard development copy described in the [October snapshot](archive/STOREPRO_APP_METADATA.md). |
| [ldash.html](../pages/legacy/ldash.html) | Earlier library dashboard variant. |
| [dashboard2.html](../pages/legacy/dashboard2.html) | Earlier retail dashboard variant. |
| [debug.html](../pages/legacy/debug.html) | Developer diagnostics page. |

The local runtime files have no incoming links to these four pages. Check bookmarks, tenant settings, and shared links before archiving them. Any future route move should cover static preview, tenant query parameters, Apps Script links, and [service worker routes](../sw.js).

## Design and documentation references

| Page | Role |
| --- | --- |
| [dash-theme-preview.html](../pages/legacy/dash-theme-preview.html) | Standalone palette and appearance preview with fictional dashboard data. |
| [data-flow.html](database/data-flow.html) | July 2026 data flow and schema reference. |
