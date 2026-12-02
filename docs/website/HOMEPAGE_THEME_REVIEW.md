# StorePro homepage review and theme guide

Reviewed 12 November 2026.

The new homepage has enough content for its first marketing release. It explains the study-library workflow, shows an explicitly labelled sample dashboard, describes assisted setup and gives visitors a contact action. Continue with the library setup and onboarding experience next.

When additional templates are ready for real customer setup, see the [template directory design](HOMEPAGE_TEMPLATE_DIRECTORY.md) for how the homepage and template detail pages can grow.

## Theme decisions

Use white surfaces with emerald accents in light mode, and charcoal surfaces with mint-emerald accents in dark mode. The default follows the device preference. The header switch saves the visitor's choice for later visits. Storage restrictions allow the switch to work for the current visit.

The light accent is `#166B50` and the dark accent is `#76D9B0`. The shared palette, logo rules, contrast checks, and guidance for future templates are in the [StorePro brand guide](STOREPRO_BRAND_GUIDE.md).

## Files and configuration

- [homepage-modern.html](../../pages/website/homepage-modern.html) contains the page sections and fallback links.
- [homepage-modern.css](../../assets/site/homepage/homepage-modern.css) styles the homepage using the [shared platform color tokens](../../assets/brand/tokens.css).
- [homepage-modern.config.js](../../assets/site/homepage-modern.config.js) contains the headline lines, introduction, contact address, enrollment example, default theme, optional accent overrides, visibility setting and solution list.
- [homepage-theme.js](../../assets/site/homepage-theme.js) applies the theme before the stylesheet paints and handles the preference switch.
- [homepage-modern.js](../../assets/site/homepage/homepage-modern.js) renders configured content and handles mobile navigation.
- [homepage-motion.css](../../assets/site/homepage/homepage-motion.css) and [homepage-motion.js](../../assets/site/homepage/homepage-motion.js) add configurable, optional motion with reduced-motion support. Timing and typography details are in [HOMEPAGE_MOTION_AND_TYPE.md](HOMEPAGE_MOTION_AND_TYPE.md).

Add a solution object with name, description and href to the configuration to introduce another homepage or option. Use a real destination. Currently food and retail categories link to the existing general signup chooser. Study libraries link to their features on this page. Setting showOtherBusinesses to false hides both the solution section and its navigation entry.

Update the HTML for section copy beyond the configured fields. Configuration is maintained in code. Keep credentials and private tenant information out of these public files.

## Review changes

Improved text contrast, added mobile navigation and a skip link, increased sample-dashboard label sizes, made solution rows real links, corrected the hidden-section CSS rule and centered the benefits strip. The primary action now says Request library setup, matching its email destination.

## Release scope

The page is a marketing entry point with an assisted email contact flow. Dashboard figures are illustrative. The enrollment example opens Study Point's existing live enrollment page. Public prices and automatic library provisioning still need product decisions and implementation before they can be advertised.

The new HTML remains the preview address. Replacing the root homepage needs a deliberate routing integration because index.html currently resolves tenant subdomains and store query parameters.

> This review captures an earlier homepage design. Its screenshots and validation status apply to that revision.

## Verification

Browser review covered light and dark desktop previews, the full page, mobile navigation, switching themes and retaining the selection after reload. Layout checks at 320, 390, 768 and 1440 pixels found no horizontal page overflow. Browser console checks returned no errors. The three JavaScript files passed syntax checks.

The screenshots from the initial theme review show [light mode](../images/homepage-light.jpg) and [dark mode](../images/homepage-dark.jpg). The later geometric logo, typography, and motion refinements are documented in the [brand guide](STOREPRO_BRAND_GUIDE.md) and [motion/type specification](HOMEPAGE_MOTION_AND_TYPE.md). That later revision has passed offline checks only; the latest integrated browser preview is still pending because access was previously declined.
