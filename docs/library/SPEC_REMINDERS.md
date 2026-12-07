# Library reminders

**Scope:** Local dashboard and tenant script; see [specification overview](EXISTING_FEATURE_SPEC.md) for evidence and production status.

The dashboard provides reminder and test tools. Tenant configuration controls expiry reminders and message settings; SMS and email depend on configured providers and credentials. A time-driven Apps Script trigger is optional for scheduled expiry reminders. WhatsApp links are not evidence that a message was sent. [Setup and reminder options](../../templates/library-v2-setup-README.md) · [Tenant script](../../scripts/library-apps-script.js)

An unattended WhatsApp reminder queue is a proposal, not current behavior. [Proposal](CONTEXT.md#proposed-whatsapp-reminder-queue)

## WhatsApp recipient preview (local)

Both dashboard layouts include a Messages tab with recipient previews for fees due, birthdays today, memberships expiring within seven calendar days, and all active students. Staff can edit a template and see personalized drafts and missing phone numbers. Each valid recipient has an Open WhatsApp link containing the personalized draft. Staff send the message in WhatsApp. The page records a chat-link selection time only in the current browser session; it does not verify sending or delivery. Invalid phone numbers and empty drafts cannot be opened. Automatic sending is disabled and Meta Cloud API has been selected but is not yet integrated; a secure provider setup, approved templates, consent handling, durable queue, webhook verification, and provider-status history remain to be implemented. [Preview module](../../assets/library/bulk-messages.js) · [Recipient rules test](../../tests/library/bulk-messages.test.cjs)
