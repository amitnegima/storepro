# Public website assets

HTML sources are grouped under [pages/](../../pages/); the site build publishes their URLs at the root. Load their styles and scripts from these folders.

| Location | Used by |
| --- | --- |
| [homepage-modern.config.js](homepage-modern.config.js) and [homepage-theme.js](homepage-theme.js) | Shared website settings and theme preference |
| [public-theme.css](public-theme.css) and [public-refinements.css](public-refinements.css) | Blue palette, typography and shared visual refinements for the connected public pages |
| [business-icons.svg](business-icons.svg) | Reusable line icons for signup business types |
| [homepage/](homepage/) | `homepage-modern.html` layout, rendering, and motion |
| [signup/](signup/) | `signup.html` signup flow styling |
| [onboarding/](onboarding/) | `vendor-onboarding.html` guided setup, local drafts, live study-library preview, and cover image |
| [library/](library/) | `library-setup.html` wizard, styles, and workbook generator |
| [info/](info/) | About, Privacy, Terms, and Contact, including the About storefront styles |
| [directory/](directory/) | `index.html` directory styling and responsive refresh |

Use the [brand tokens](../brand/tokens.css) for shared colors and typography. The [website context](../../docs/website/CONTEXT.md) describes how the pages fit together. The [library context](../../docs/library/CONTEXT.md) covers the workbook flow.
