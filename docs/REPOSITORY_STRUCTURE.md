# Repository structure

Use this map to choose a home for a change. The [page map](PAGES.md) identifies public and legacy entry points; the [documentation index](README.md) routes to current context, specifications and test cases.

| Location | Responsibility | Placement rule |
| --- | --- | --- |
| [pages/](../pages/) | HTML sources grouped by website, library, retail, admin and legacy. | The build publishes each HTML filename at the site root. Keep filenames unique and public URLs stable. |
| Root PWA files | Service worker and manifest. | Preserve published paths and check tenant links, cache and installed apps before a migration. |
| [public-files/](../public-files/) | Existing root-URL images grouped by StorePro, Study Point and retail branding. | The build publishes each file at the site root under its existing name. Keep filenames unique across groups and other root output. |
| [assets/](../assets/README.md) | Browser code, styles, branding and media. | Place reusable behavior and styles in the existing feature/domain folder; keep page-specific entry markup in its public page. |
| [scripts/](../scripts/README.md) | Registry and tenant Apps Script sources and deployment helpers. | Preserve separate registry, library and retail deployments and their contracts. |
| [templates/](../templates/README.md) | Spreadsheet starters, example configurations and setup notes. | Keep related starter files and setup instructions discoverable in the catalog; avoid real member data. |
| [tests/](../tests/README.md) | Automated Node tests organized by domain. | Add behavior tests near the relevant suite; update the test command when adding a domain. |
| [docs/](README.md) | Feature context, individual specifications, test cases, decisions and historical references. | Place material in its domain, link it from the index, and distinguish current evidence from proposals. |
| [supabase/](../supabase/README.md) | Database migrations, tests and local tooling for the future cloud edition. | Follow its migration workflow; do not treat it as the current Sheets backend. |
| [push/](../push/README.md) | Separately deployed retail push relay. | Keep its deployment and configuration independent of the static site. |
| [vendor/](../vendor/) | Third-party browser libraries. | Preserve existing dependencies and update deliberately. |
| [.agents/skills/](../.agents/skills/) | Repository development workflow skills. | Keep skills focused and follow [AGENTS.md](../AGENTS.md). |

The generated `dist/` is the configured static hosting output in [vercel.json](../vercel.json). The build includes selected site directories and excludes local spreadsheet exports and files named `REAL_DATA`; it blanks the dashboard PIN in the public copies of the Study Point and Avian Foods template CSVs. The original files remain unchanged, so do not upload or commit them without reviewing sensitive values. Do not store credentials or sensitive records in published directories. Do not remove legacy routes or live contracts until their users and references are understood. Use the [engineering guide](ENGINEERING.md) for compatibility and verification.
