# StorePro engineering guide

## Find and maintain knowledge

| Question | Where to look and update |
| --- | --- |
| Which page or module runs this? | [Page map](PAGES.md), [asset map](../assets/README.md), and [Apps Script map](../scripts/README.md) |
| What does the feature do today? | The matching feature context in the [documentation index](README.md) |
| How should a new feature work? | Its feature spec or plan. For the v1 release, see the [production specification](platform/PRODUCTION_SPEC_V1.md). |
| Why did a decision change? | Its dated entry in the [discussion log](DISCUSSIONS.md) |
| How do I run or verify a change? | The [repository README](../README.md) and the [test matrix](#verification) below |

Start with the relevant row and follow links as needed. Search by page, handler, action, or sheet column name. Keep each fact in the closest guide and link to the exact heading from related notes. Keep the index short and update navigation maps when entry points or responsibilities change.

## Design for changes

- **Keep entry points stable.** Treat root HTML filenames, `?store=` slugs, Apps Script actions, sheet headers, and existing stored values as interfaces. Trace the current callers before changing one. Add a compatible default or a migration when existing tenants need it.
- **Group code by feature.** Keep entry markup in the public page and put reusable behavior in the existing feature folder under `assets/`. Keep layout variants in their page and styles and share their business rules. Use `assets/brand/` for site-wide design tokens. Extract shared code when a change has real callers for it.
- **Separate rules from I/O.** Keep calculations, validation, and transformations testable with plain inputs. Let browser code manage UI and requests, let the appropriate Apps Script validate and commit Sheets writes, and use the Supabase migration workflow for database changes. Normalize sheet and API data at the boundary so feature logic can use a consistent shape.
- **Make failures actionable.** Give a user a clear message and a recovery action when loading or saving fails. Preserve input after a failed save and show success after the backend confirms the operation. For writes that can repeat or overlap, test a retry or conflict and ensure related changes stay consistent. Diagnostic messages should name the operation and failure without including credentials or member data.
- **Change one behavior at a time.** Keep each change focused on a goal with a reviewable diff. Extract the part of a large page or script you are changing when it improves reuse or testability. Keep the behavior reachable through the normal entry point.

Keep scripts out of HTML strings embedded in inline JavaScript. The browser can interpret a closing script tag in a string as the end of the surrounding block. For print views, call `print()` from the parent after closing the popup document.

## Verification

Use Node.js 22 or newer from the repository root. Run `npm ci` once per checkout and after dependency changes. Run `npm run check` before handing off a change. Use `npm run check:static` for a quick syntax and asset pass or `npm test` to run the behavior tests alone.

The static check reports file and line for invalid JavaScript or JSON and missing local files. It checks script and stylesheet references in the root and documentation HTML, manifest links and icons, literal Vercel rewrite destinations, and service worker shell entries. GitHub Actions runs the same command on pull requests and pushes to `main`. The site continues to be served as static files. [Workflow](../.github/workflows/check.yml)

| If you change | Also verify |
| --- | --- |
| A page, style, or shared browser module | Open the affected pages over HTTP on desktop and phone. Exercise the changed interaction, check the browser console, and verify each layout that uses the shared module. |
| Routing, shared assets, or PWA behavior | Open the usual route and a `?store=` link. Check the cache with a fresh browser profile and after an update. Exercise the offline shell if it changed. |
| An Apps Script action, sheet header, or workbook export | Test the existing and new data shapes with fictional records. Verify the changed action against a test sheet, including failure or retry when relevant. |
| A Supabase migration or policy | Follow the local and real PostgreSQL checks in the [database guide](database/DEVELOPMENT_GUIDE.md). |
| A release | Record and verify the matching site commit and Apps Script or push-worker version for each changed target. Follow the acceptance and rollback steps in the [production specification](platform/PRODUCTION_SPEC_V1.md#5-go-live-and-rollback). |

Add a focused regression test when existing tests miss a changed rule or failure mode. Use the same input shape as the feature's normal entry point. The automated check covers source and fixtures. Browser behavior, external services, and live tenants need the checks above when affected.

## Track changes and releases

Use the PR or commit for the review trail. Use the discussion log for project decisions. Put current behavior, constraints, and links to source and tests in the feature guide. Capture each tracked change in a few lines.

- **Change** — the outcome and affected feature or contract.
- **Decision** — the reason for the approach and any compatibility impact.
- **Evidence** — the command or scenario, result, and environment. Add the commit or deployment version when available.
- **Open work** — outstanding verification, rollout, or decision, with an owner when known.
