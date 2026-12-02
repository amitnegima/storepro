# StorePro asset map

| Location | Responsibility |
| --- | --- |
| [site/](site/README.md) | Directory, marketing, signup, library setup wizard, and information pages. |
| [brand/](brand/) | StorePro marks, design tokens, shared focus and motion rules, and staff workspace surfaces. [Brand guide](../docs/website/STOREPRO_BRAND_GUIDE.md) |
| [library/](library/) | Enrollment styles and shared seat refresh, staff dashboard logic and styles, festival theme, and revenue report generation. |
| [admin/](admin/) | Registry admin styling and theme preference for [admin.html](../pages/admin/admin.html). |
| [retail/dashboard/](retail/dashboard/) | JavaScript for [dashboard-v2.html](../pages/retail/dashboard-v2.html). |
| [retail/storefront/](retail/storefront/) | Shared storefront presentation and link recovery, plus JavaScript for [fastfood-v2.html](../pages/retail/fastfood-v2.html). |

Use the [HTML page map](../docs/PAGES.md) to find an entry page. Images with existing root URLs are organized under [public-files/](../public-files/); the build publishes their original filenames at the site root for PWA manifests, share previews, and tenant branding. Check those references before changing their URLs. Third-party libraries are in [vendor/](../vendor/).
