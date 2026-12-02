# StorePro homepage with multiple templates

The future StorePro homepage helps an owner choose a workspace for their type of business. The template page then shows what their customers will see, what they will manage, and how to get set up. Keep the StorePro logo, colors, typography, and motion consistent across both levels.

## Homepage layout

| Section | Proposed design |
| --- | --- |
| Header | StorePro logo, Templates, How it works, and the existing light/dark switch. Add a shared sign-in link when a shared owner entry point exists. |
| Hero | **Start with a template. Make it yours.** Explain that visitors can choose a workspace for their business, customize it, and request setup. The main action is **Explore templates**. |
| Template chooser | **What do you run?** Show the business type, one sentence about what the workspace does, and a preview. Use a three-column layout when space permits and stack on phones. |
| Template preview | Show the public page and the owner workflow for the selected template. A full demo and the setup request belong to that template's page, with the selection carried through to setup. |
| Customer example | Feature Study Point as the first real example. Show its enrollment and library management workflow. Add other examples as they are available and approved for public use. |
| How it works | Choose a template → add your business details → request setup. Change the wording only when the matching setup path can support it. |

The homepage explains the platform in one sentence. The detail pages handle the business-specific pitch and onboarding:

| Template | Customer sees | Owner manages |
| --- | --- | --- |
| Study library | Enrollment page | Members, seats by shift, fees, and renewals |
| Food & drink | Menu and pickup order page | Menu, availability, and pickup orders |
| Local shop | Shareable product catalog | Products, prices, and availability |

Food and retail are proposed public categories. Existing storefront code and signup options give them a starting point. Each public offer needs a working demo and a verified setup path before it receives a setup button. Food & drink can group café, fast food, and dhaba presets under one workflow where their setup is shared. Variants such as full-day and half-day seats stay inside the study library setup.

## When to switch

1. **Now:** Keep the library-led homepage. Use Study Point's workflow as the proof and continue the second-library pilot. Keep any future solutions secondary.
2. **Second template ready:** Add a second business card when the new workspace has a demo, a supported setup path, and an owner who can use it for a real task. Verify that visitors can go from the correct card to the matching demo and setup.
3. **Several ready:** Promote the business chooser into the hero area and use a dedicated page for each template. Keep a short catalog browseable as a grid. Add categories or search only when the number of options makes browsing difficult.

Keep assisted setup for the first templates. A working template means the owner can configure it and complete their first task, for example enroll a member or receive a pickup order. A new layout alone belongs as a preset inside an existing template.

## Build direction

- Extend the current solution list in `assets/site/homepage-modern.config.js` into a shared catalog as part of the future build. Store a stable ID, business label, summary, example/demo destination, availability, and setup destination for each template. Keep credentials, customer records, and runtime tenant configuration outside that public catalog.
- Use a reusable detail page structure for the template pitch: customer page, owner workspace, example, configurable fields, and request setup. The library-led copy can become the study library detail page.
- Carry the selected template ID to the setup flow so the owner sees the right questions without choosing it again. Keep shared steps for business details and branding, followed by template-specific fields such as shifts and seats or menu items and pickup hours.
- Use one default starter per business type. Add more layouts or presets within that choice once people ask for them.
- Keep the homepage and detail pages on the same brand system. Use a static logo, restrained selection feedback, and clear focus states with reduced-motion support.
- Build the new directory as a separate preview first. Before changing the public entry point, verify that the current tenant subdomains and query-parameter routes still open their intended workspaces.

Related: [current homepage review](HOMEPAGE_THEME_REVIEW.md), [brand guide](STOREPRO_BRAND_GUIDE.md), and [onboarding plan](../library/GOOGLE_SHEETS_ONBOARDING_PLAN.md).
