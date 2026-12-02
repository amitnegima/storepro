# Vendor onboarding dashboard

Updated 18 November 2026. This document records the local implementation and the decisions needed for a second vertical. Use the [Study Library pilot](../library/STUDY_LIBRARY_PILOT.md) to run the first rollout.

## Owner workflow

Choose **Study Library**, then **Set up my library**, in [signup](../../pages/website/signup.html) to open the [vendor onboarding dashboard](../../pages/website/vendor-onboarding.html). Study Library is the first template and Study Point is the editable example. Other business types continue through their existing signup flows. Find the direct spreadsheet setup under **Need more workbook options?**

| Step | Owner action |
| --- | --- |
| Business profile | Enter the name, preferred web address and public phone. Description and private owner contact are optional. |
| Location & seats | Enter the address, city, physical seat capacity, opening hours and optional facilities. |
| Membership plans | Add plan names, prices in rupees and duration in days. |
| Review & download | Check the setup and download the starter Excel workbook. |

The progress checklist shows the active step and marks the final step complete when the workbook download starts. The student-page preview updates with owner edits and includes public details and plans. Select **Load Study Point example** to try fictional values, then **Start a fresh draft** to clear them. The app asks before replacing a draft, clearing the example or downloading sample settings. Confirm the actual name, hours, capacity, prices and slug availability during activation.

The owner dashboard uses Classic Teal and the student preview uses Book Max blue, both with Inter. On larger screens the checklist, form and preview sit beside each other when space permits. On phones the preview stacks beneath the form, with jump links between them. Step changes and hero motion respect the device’s reduced-motion setting. [Brand guide](../website/STOREPRO_BRAND_GUIDE.md) · [Onboarding styles](../../assets/site/onboarding/onboarding.css)

The [preview cover](../../assets/site/onboarding/study-library-cover.jpg) is an illustration of a study room made with built-in ImageGen. It depicts a fictional space and is a preview asset.

<details>
<summary>Cover image prompt</summary>

> Generate a photorealistic architectural editorial photograph for a demo study-library website cover. Ultra-wide landscape composition suitable for a central 2.2:1 crop. A modest contemporary quiet study room with warm oak partitioned desks in a row, dark charcoal chairs, a handful of desk task lights, and tall windows at right bringing in soft golden morning sunlight. Warm wood balanced with muted teal and olive details, believable textures, geometrically clean but quietly lived-in, inviting and attainable for a neighborhood study library. View across the room at seated eye level, with the strongest features in the center band of the image, subtle shadow on the left. Empty room, no people, no readable text, no logos, no graphics, no watermark. A single photograph, no collage.

</details>

## Draft and handoff

- [Onboarding behavior](../../assets/site/onboarding/onboarding.js) saves versioned draft details and the active step in `localStorage` under `storepro:vendor-onboarding:v1`. Returning on the same browser and origin can restore the draft. Clearing site data or switching devices can remove access to it. The owner name and email stay in the browser draft. Use the form for setup details and keep member records and credentials in their respective systems.
- [Workbook export](../../assets/site/library/library-workbook.js) supplies the existing workbook format. The starter covers a single location, one seat capacity and full-day plans. It includes **Start Here**, **Config**, **Products**, **Members** and **Members_Archive**. The two member sheets start empty. The separate [library setup wizard](../../pages/library/library-setup.html) covers advanced setup, including floors and shifts.
- The dashboard prepares a local draft, preview and download. Live activation requires importing the workbook into Google Sheets, configuring dashboard access, deploying the library Apps Script and registering the `LibraryV2` tenant. Follow the [assisted connection checklist](../library/LIBRARY_ONBOARDING.md#operator-connection-checklist) and the pilot release gates before using real member records.

## Adding a vertical

Reuse the page structure, progress, accessible form behavior, saved-draft handling and review step. Define the new vertical’s fields, validation, preview and output mapping together. Keep a draft per vertical once owners can switch templates. Version drafts when their schema changes and verify that old drafts resume predictably. Give each vertical one clear path from its review step to its operational setup.

Keep concepts such as floors, shifts and membership plans in the library template. Add another template after an owner in that vertical can demonstrate the core transaction and after the pilot meets its [expansion criteria](../library/STUDY_LIBRARY_PILOT.md#expansion-decision). Plan the vertical’s booking, ordering or payment operations as part of its rollout.

For each template, exercise the full intake and customer preview at a narrow phone width and a desktop width. Verify keyboard navigation, validation, draft recovery after refresh, reduced-motion behavior and the contents of the downloaded file. Repeat the checks on the public customer and staff pages after connecting a synthetic tenant. [Pilot rehearsal](../library/STUDY_LIBRARY_PILOT.md#pilot-sequence)

## Status

Local implementation verified on 18 November 2026. Chrome and Edge checks covered desktop, phone emulation, reflow from 320 px to 1920 px, keyboard focus, form validation, example replacement, draft recovery, disabled storage and live preview. Automated accessibility checks reported zero violations at 390 px and 1440 px across the four steps. The downloaded XLSX preserved plans and public settings, had empty member sheets and excluded private owner contact. All six existing [workbook exporter tests](../../tests/library/library-workbook.test.cjs) passed. Production deployment, tenant provisioning and real-device owner testing remain follow-up work.
