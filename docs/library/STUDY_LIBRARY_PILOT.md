# Study Library launch pilot

## First action

Book a 30-minute session with the Study Point owner and ask for an introduction to one other study-library owner. During the session, have the owner use the [onboarding dashboard](../../pages/website/vendor-onboarding.html) on their own phone with sample values. Watch them enter public business details, review the preview and download a workbook. Record the steps that need explanation and confirm which details, plans and hours their customers actually need. Leave personal and member information out of the research notes.

Lead with one offer. StorePro gives a study library a shareable enrollment link and a staff dashboard for seats, plans, renewals, fees and reports. The spreadsheet edition is free during early access. Confirm setup and support expectations directly with pilot owners. Keep an end date and future pricing open until there is evidence from actual use.

## Pilot sequence

| Stage | Owner | Action and exit condition |
| --- | --- | --- |
| Walkthrough | Founder + Study Point owner | Complete the draft from a phone. Check the downloaded workbook against the approved public business details and plans. Fix any step that prevents completion or makes data disappear. |
| Synthetic rehearsal | StorePro operator | Set up two synthetic tenants with separate workbooks. Verify that anonymous visitors can see only public plans and availability, and staff can read and change records only in their own tenant. Check first enrollment, two requests for the same seat and shift, retries, renewal, partial payment and dashboard revenue. Confirm the deployed customer and staff links on phone and desktop. |
| Assisted second library | Founder + second owner | Approve one location and its actual plans, hours and seats. When the rehearsal passes, complete the [connection checklist](LIBRARY_ONBOARDING.md#operator-connection-checklist) and have the owner test public enrollment and one staff operation. Ask the owner to share the link with a small group and agree how to report problems. |
| Seven-day review | Founder + both owners | Review completed enrollments, owner activity, setup and support time, and enrollment or renewal problems. Ask what they would pay for ongoing support, reminders or reporting. Commit to one improvement before inviting more owners. |

## What to record

Keep a dated, anonymized entry in the [discussion log](../DISCUSSIONS.md) and update [Library context](CONTEXT.md) with current verified behavior. Use metrics in aggregate. Keep any necessary operational records in the owner’s approved system.

| Measure | How to record it | Suggested first target |
| --- | --- | --- |
| Time to complete the draft | Minutes from opening setup to a reviewed workbook download. Note where help was needed. | Second owner completes it in 10 minutes or less without founder input. |
| Hands-on activation time | Operator minutes from approved workbook to verified customer and staff links. | 30 minutes or less for the second library. |
| First customer use | Days from link handoff to first real completed enrollment. | Within seven days. |
| Staff adoption | Track one owner or staff action completed independently, such as enrolling a walk-in or recording a renewal. | At least one independent action within seven days. |
| Reliability and access | Track rejected, lost or duplicate operations and unauthorized access findings separately. | Zero known data exposure, unresolved lost or duplicate enrollments, or material fee reconciliation issues. |
| Economics | Record operator and support minutes, direct service costs, and the value owners identify in interviews. | Enough evidence to decide whether a managed setup or recurring service merits a separate pricing test. |

These are proposed targets. Revise the time targets after the first two walkthroughs using the observed setup effort. Keep data access and financial reconciliation as release gates.

## Expansion decision

- **Go** for a small Study Library cohort once the real second owner completes an independent staff workflow, the links and access checks pass, and member and fee records reconcile. Keep assisted activation while measuring where operators spend time.
- **Hold** if customer or staff records are readable across tenants or anonymously, a critical write can be lost or duplicated, or staff cannot complete the daily workflow. Keep the rehearsal on synthetic data until the issue is fixed and retested. Document any failed gate and the exact check needed to reopen it. [Sheets pilot findings](GOOGLE_SHEETS_ONBOARDING_PLAN.md)
- Compare candidates for a second vertical after the library onboarding and support workload are measurable. Select one with reachable owners, a recurring problem they can demonstrate, willingness to pay and an end-to-end workflow StorePro can deliver safely. Extend the onboarding dashboard first where the remaining work is mainly a new field set and output mapping. [Vendor onboarding design](../platform/VENDOR_ONBOARDING.md#adding-a-vertical)

Decide on cloud provisioning only after the pilot identifies where the current workflow constrains adoption, access control or reliability. The [Cloud edition prerequisites](LIBRARY_ONBOARDING.md#cloud-edition-rollout) cover authentication, tenant roles, import and reconciliation.
