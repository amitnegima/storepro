# Public website context

Updated 1 December 2026. See the [discussion log](../DISCUSSIONS.md) for the sequence of design and onboarding decisions.

All built site pages use a shared mobile pull-to-refresh gesture. A downward pull at the top shows a release cue and reloads the page; gestures starting in editable controls, scrollable panels, or active dialogs are ignored. If a form control has been edited, the user can cancel the reload. Deployed on 2 December 2026; touch-device and installed-app verification are pending. [Shared gesture](../../assets/brand/pull-to-refresh.js) · [Tests](../../tests/website/pull-to-refresh.test.cjs)

## Entry pages

| Page | Purpose |
| --- | --- |
| [index.html](../../pages/website/index.html) | Root shop directory and tenant router. It handles the existing store and shop query parameters. |
| [home.html](../../pages/website/home.html) | Public business homepage and customer action for a registry slug. |
| [homepage-modern.html](../../pages/website/homepage-modern.html) | Study-library marketing page with a labeled sample dashboard, library setup calls to action, and a link to browse shops. |
| [signup.html](../../pages/website/signup.html) | Business selection and retail signup. Study Library offers its owner dashboard and a standalone workbook wizard. |
| [vendor-onboarding.html](../../pages/website/vendor-onboarding.html) | Responsive owner dashboard for a Study Library draft, preview and starter workbook. See [vendor onboarding](../platform/VENDOR_ONBOARDING.md). |
| [library-setup.html](../../pages/library/library-setup.html) | Three-step spreadsheet onboarding. See the [library context](../library/CONTEXT.md). |
| [about.html](../../pages/website/about.html), [privacy.html](../../pages/website/privacy.html), [terms.html](../../pages/website/terms.html), [contact.html](../../pages/website/contact.html) | About, policies, and support linked from the marketing and signup pages. |

## Design decisions

- The Plush UI review identified softer surfaces, clearer selection, and tighter interaction feedback as useful references. Apply those ideas where they improve a decision. The storefront directory should still prioritize search and categories, and the library dashboard should retain its information density. [Design discussion](../DISCUSSIONS.md#12-november-2026)
- The directory groups public registry entries by category and provides full category results through **View all**. Essentials combines grocery, pharmacy, bakery, meat shops, and hardware. Customers can search by city or address, choose a city, filter by minimum rating or fulfillment, and sort by rating or name. Availability uses the registry's `AcceptingOrders` flag. The fulfillment filter uses public `Delivery` and `Pickup` fields or a configured fallback. [Directory](../../pages/website/index.html) · [Public registry reader](../../assets/site/directory/public-registry.js)
- The local directory homepage uses a photo collage and restrained entrance motion with a reduced-motion fallback. It retains search and category filters; category tiles, shop cards, and owner sections use coordinated responsive styling. The owner section below the business results links to preselected Study Library, Grocery, Restaurant, Fast Food, and Meat Shop signup choices, with the complete list available through All types. Shop cards use the tenant logo when it loads and a category icon when it is absent or unavailable. Status, actual ratings, and optional descriptions stay aligned across cards, including on phones. [Directory](../../pages/website/index.html) · [Signup](../../pages/website/signup.html)
- The homepage, library setup, signup, directory, and information pages use the Book Max-inspired blue palette, Inter typography, rounded panels, and the shared light/dark preference. Theme, motion, contact details, and the solution list live in one configuration file. [Public theme](../../assets/site/public-theme.css) · [Website configuration](../../assets/site/homepage-modern.config.js)
- About, Privacy, Terms, and Contact share layout assets. Policy headings generate the table of contents. The redesign preserved the existing Privacy and Terms copy. Contact offers the library setup wizard and email support. [Shared information page assets](../../assets/site/info/)
- Retail signup retains the existing steps, type and plan selections, and success and error destinations. The Study Library choice hides retail progress and offers a primary link to the owner dashboard and a secondary link to the standalone workbook wizard. [Signup page](../../pages/website/signup.html) · [Signup styles](../../assets/site/signup/signup.css)
- On phones, signup and the first two library setup steps keep their navigation actions within reach. The directory city picker opens as a rounded sheet with keyboard dismissal and focus return. [Signup styles](../../assets/site/signup/signup.css) · [Setup styles](../../assets/site/library/library-setup.css) · [Directory](../../pages/website/index.html)
- The directory, signup, library marketing and setup, About, Contact, Privacy and Terms use a coordinated blue public mark, surfaces and controls. The FAQ uses native keyboard-operable disclosure controls. Retail storefront entry pages share typography, cards and mobile cart styling while retaining each tenant's configured brand color and existing ordering flow. [Public refinements](../../assets/site/public-refinements.css) · [Storefront refinements](../../assets/retail/storefront/storefront-refresh.css)
- Storefront route caching recognizes `LibraryV2` as `home.html`, consistent with the directory router. The directory rechecks older cached `library.html` destinations so a stale cache cannot send a `LibraryV2` tenant to the legacy route. The legacy `library.html` source is still absent in this checkout. [Directory router](../../pages/website/index.html) · [Storefront router](../../pages/retail/store.html)

## Featured people in the community

The local directory shows a People in your community section at the start of results when matching registry entries exist. Service / Service Provider and Person / Community Person / Community Figure entries qualify only when Public, CommunityFeatured, and PublicConsent are all yes; inactive or non-public entries remain excluded. ShopName, City, Tagline, optional ServiceArea, PublicPhone, PublicWhatsApp, and PublicPhoto supply display and contact details. Only use details and photos the person has agreed to publish. PublicConsent is an operator assertion, not independent proof of consent; keep evidence outside the public registry. The section is hidden when no qualifying entries match the current filters. Profiles are featured, not a popularity ranking or verified endorsement. No people were added. [Registry reader](../../assets/site/directory/public-registry.js) · [Tests](../../tests/website/public-registry.test.cjs).

## Local services pilot

The local directory supports public registry entries whose ShopType is `Service` or `Service Provider`. They appear under Services and open a details page for direct contact; this is discovery, not booking or confirmation. Registry `ShopName`, `Slug`, `City`, `Address`, `Tagline`, optional `ServiceArea`, `PublicPhone`, and `PublicWhatsApp` supply the listing. PublicWhatsApp should include country code. Only explicitly public contact fields are read from the registry; a public tenant Config sheet may supply its published contact details. Existing Active and Public visibility filters apply. Service listings do not display the generic verified or accepting-orders badge. The service area is searchable. No real providers have been onboarded and deployment, consent and moderation remain open. [Registry reader](../../assets/site/directory/public-registry.js) · [Registry tests](../../tests/website/public-registry.test.cjs).

## Public business homepages

The directory opens `home.html?store=<slug>` from cards and search suggestions. Unconfigured businesses include `view=business` to select the shared directory layout. Existing `home.html` links for those tenants forward to the sheet-configured [tenant landing](../../pages/website/tenant-home.html) with their query and fragment intact. The two configured businesses also use their new homepage when opened from the StorePro root with a matching tenant slug or subdomain, preserving that slug in the redirect. Direct enrollment and ordering links keep their original paths.

Edit [entity-config.js](../../assets/site/directory/entity-config.js) to set a business's name, location, description, image, highlights, and primary action. A relative customer page receives the requested registry slug in `?store=`; configured profile keys and aliases select presentation without replacing the slug. Study Point uses `enroll.html` and Shri Balaji uses `fastfood.html`. Other businesses can configure an existing storefront, booking, or inquiry URL. The file contains public display information and customer links. Library staff use the existing PIN-protected dashboard.

The configured food homepage uses an orange, food-led theme with bold sans-serif headings and rounded controls; this is implemented locally. The optional `scenes` array enables the motion homepage. Give each chapter a label, title, description, and background tone. The first chapter can use the existing `hero` photo and later chapters specify local image paths. Set `motionLayout` to `room` for full-bleed photography or `showcase` for a product display. Showcase chapters can add a transparent `subject` image and use the regular photo for the thumbnail and fallback. Chapter thumbnails work by keyboard and select the scene directly on short screens and with reduced motion. A Business details link skips to the practical information below the scenes. The pilot imagery is illustrative. [Scroll behavior](../../assets/site/directory/entity-motion.js) · [Motion styles](../../assets/site/directory/entity-motion.css)

The active thumbnail shows scroll progress through its chapter. With focus in the chapter controls, Left and Right switch chapters and Home and End jump to the first or last. Configure `action.note` to show a short practical detail beside the opening action. The location panel puts directions and the main action together on desktop. Phones keep the main action in the fixed bottom bar.

**Shop details & reviews** opens `home.html?store=<slug>&view=details`. It uses the public registry rating as a fallback and reads published review entries, hours, contact links and map links from the tenant's public Config tab. It requests only the display fields and shows availability or retry messages when written reviews or live details are missing. The details view keeps the business action and links back to its homepage. [Public registry and Config reader](../../assets/site/directory/public-registry.js)

Public shops with a Meat or Meat Shop type use the meat category homepage at `home.html`. Related registry types such as Butcher, Fish Shop and Poultry use the same layout. The directory includes them under Meat shop and Essentials. The default tenant root opens the home screen, while an explicit catalogue page in the registry still controls that root route. **Browse products** opens `meatshop.html?store=<slug>`. Order options come from the listing when published, and the catalogue supplies current products, cuts and prices. The homepage imagery is illustrative. [Category homepage defaults](../../assets/site/directory/entity-config.js) · [Category colours](STOREPRO_BRAND_GUIDE.md#customer-facing-category-palettes)

Chrome verification used fictional registry records at 1440, 768, 390 and 320 pixels. It covered category results, the city, rating and fulfillment controls, keyboard search, tenant URLs, both customer action destinations, and retry after a registry failure. The installed service worker also loaded a configured business homepage and its hero image offline. The public website went live on 1 December 2026 with service-worker cache `storepro-v146`. The release verified 35 served responses across the main and Study Point domains. Live transaction verification is pending. [Vercel production deployment](https://vercel.com/amit-negis-projects-f0065802/storepro/69H1KLUfw2yvyFdgKAXJY6au8BLg)

## Palette direction

The light directory uses warm off-white behind white shop cards, a quieter navy gradient behind search, and a pale-blue business-owner callout. Book Max blue stays on primary actions and selected filters. Chrome checks at 320–1440 px found at least 4.84:1 for the changed text pairs and 3.56:1 for the checked control boundaries. [Customer-facing category palettes](STOREPRO_BRAND_GUIDE.md#customer-facing-category-palettes)

The November 17 review compared a cobalt-blue owner portal with a warm orange reports dashboard. The user selected Book Max blue for the public pages and Classic Teal for the dashboards. The setup wizard's initial library brand color is blue and can be changed before downloading the workbook.

Keep the public light/dark preference, tenant branding, and festival settings. [Brand guide](STOREPRO_BRAND_GUIDE.md)

## November 30 interface refresh

The directory places search above the category list and owner links. Its generated market photograph is stored as a local WebP and included in the PWA shell. Public information and setup pages use the same cobalt heading treatment. Storefront catalogues carry through the tenant accent. Missing, invalid, or temporarily unavailable store links show a recovery page with a directory link and a retry action for connection failures. [Directory](../../pages/website/index.html) · [Public styles](../../assets/site/public-refinements.css) · [Storefront recovery](../../assets/retail/storefront/storefront-state.js)

The staff workspaces share sign-in and panel styles. The current retail dashboard positions recent orders beside the daily snapshot on desktop. The older library sidebar opens as a keyboard-accessible drawer on phones. Diagnostics and the historical schema visual have responsive layouts. [Workspace styles](../../assets/brand/workspace.css) · [Page map](../PAGES.md)

The [directory photograph](../../assets/site/directory/neighbourhood-market.webp) depicts a fictional storefront. It was created with built-in ImageGen.

<details>
<summary>Directory image prompt</summary>

> Use case: photorealistic-natural. Create a wide 3:2 editorial photograph for StorePro, a directory for independent Indian neighborhood shops. A welcoming small Indian corner grocer and cafe storefront, with a cobalt-blue wooden facade and striped cream awning, casually arranged fresh oranges and leafy produce in timber crates, a couple of pedestrians in soft focus and subtle green plants. Street-level, natural late-afternoon light, credible Indian neighborhood details, atmospheric warm golden highlights, deep indigo and ochre accents, clean high-end editorial photography with real texture, candid rather than staged. Center the storefront so it can also crop to a slightly taller frame. No prominent text or lettering, logos, watermarks, graphic overlays, or fake labels.

</details>

## Fast-food storefront

The redesigned `fastfood.html` uses the existing `?store=` registry route. Setup, catalogue, daily specials, ratings, hours, and contact details come from the tenant sheet. The generated food hero is a fallback for Shri Balaji Fast Food Corner. A configured `HeroImage` takes precedence. [Fast-food page](../../pages/retail/fastfood.html) · [Responsive styles](../../assets/retail/storefront/fastfood.css)

Menu search matches English and Hindi names, descriptions, and categories. Customers can combine categories with bestseller, stock, and vegetarian filters or sort by price. The delivery or pickup selection carries into checkout. Checkout retains in-progress details when users switch options or return to the cart, and uses the same bill calculation as confirmation and configured UPI links. Today's Menu selections are stored separately from regular dishes in the existing cart.

Verified locally in Chromium with fictional fixtures at 1440, 768, 390, and 320 pixels and on a landscape phone. Checks covered menu discovery, customization, cart persistence, delivery radius, pickup, cash and configured UPI, totals, order submission to an intercepted endpoint, and tracking. Live order and payment verification is pending.

## Meat shop storefront

`meatshop.html?store=<slug>` takes its color from the loading splash. Deep red `#3b0d0e` sets the browser and installed storefront theme, and the splash's mid-red `#8b1a1a` identifies ordering actions. The desktop storefront uses an inset hero with separate space for the shop details and photograph. The light catalogue groups search, shop contact links, and compact product cards. Phones retain the photo-led hero and horizontal product rows. The catalogue displays tenant product photos and cut labels where supplied. [Meat shop page](../../pages/retail/meatshop.html) · [Storefront styles](../../assets/retail/storefront/meatshop.css)

The storefront opens with a Scrolltide-inspired sequence covering the counter, cut and weight selection, and order planning. Desktop scenes follow natural page scroll so the catalogue can begin immediately below the hero. Tall phone screens can pin the scene briefly. The chapter buttons also support keyboard selection. Reduced-motion preferences and short viewports use a static selector. **Browse the catalogue** jumps past the sequence. A tenant's `HeroImage` replaces the first illustrative photograph when it loads. [Storefront motion](../../assets/retail/storefront/meatshop-motion.js)

Product cards show the name, cut, photo, and price when available. **Choose weight** opens a keyboard-accessible dialog with a compact product header, presets, custom weight, and an optional price offer. The estimated price and **Add to cart** stay visible while the controls scroll. The draft stays with the product when the panel closes or customers search and filter. The cart opens at the right on desktop and from the bottom on phones. Checkout uses the existing pickup, delivery, and quote flow.

Meat business and details pages use the tenant's public `ShopName` when published. They fall back to the directory listing name when the field is unavailable. The production check found that Avian Foods uses a generic directory name and a branded name in its public Config.

Verified locally in Chrome at 1440, 768, 390, and 320 pixels with fictional products. Checks covered scroll blending, reduced motion, missing product images, category and Hindi search, the weight selector and keyboard focus, both order modes, and submissions to an intercepted endpoint. Production order verification is pending.

## Status and follow-up

The November 17 website and standalone workbook-wizard changes are local. Chrome checks used fictional registry and product records to cover 320px and 390px layouts, light and dark themes, directory search and filters, retry, signup, setup and workbook export. Storefront checks covered configured colors, product rendering, carts and entry to checkout; no orders were submitted. The actual public directory was also loaded read-only. See [vendor onboarding status](../platform/VENDOR_ONBOARDING.md#status) for the November 18 dashboard checks.

The Vercel root still maps to `index.html` in this checkout. Promoting the modern marketing page and giving the shop directory a dedicated URL were discussed as a future routing change after review. The current asset reorganization keeps the existing HTML entry paths. [Vercel routing](../../vercel.json) · [Website asset map](../../assets/site/README.md)
