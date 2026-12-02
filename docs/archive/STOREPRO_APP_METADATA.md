# StorePro – App Metadata (Study Point focus)

> Historical snapshot from October 2026. Use the [documentation index](../README.md) for the current implementation and roadmap.

Prepared: 2026-10-03. Owner contact: amitnegimca@gmail.com

## How to use this document with an AI assistant
Paste everything below into the chat first, then ask your question.
Suggested first message: "This is the full context of my app StorePro. Read it, then answer my questions using only this context. If something is marked unverified or missing, say so."

---

## 1. What StorePro is
- A multi-tenant SaaS for small Indian businesses. Each business gets a public page for customers and a private dashboard for the owner.
- Price: Rs 499 to Rs 999 per store per month.
- Original targets: kirana shops, fast food, cafes, dhabas, meat shops, libraries.
- CURRENT FOCUS: Study Point (library / study centre). New study points are being onboarded weekly.
- Goal for study points: students enroll online, owner approves, owner manages seats, fees, renewals and reports.

## 2. Current status
- Live and running: enroll.html (student enrollment) and dash.html (owner dashboard).
- admin-dashboard.html is a copy of dash.html. All new development goes here. dash.html stays untouched as the stable version.
- Hosting: Vercel static hosting. Deploy = git push to main. No build step.
- Backend: Google Sheets + Google Apps Script (no real database yet).
- Planned: move to PostgreSQL on Supabase.

## 3. Architecture today
- Every URL has ?store=<slug>.
- The slug is looked up in a Master Registry Google Sheet (tab "Stores"). It returns the store's SheetID and ScriptURL.
- Reads: the browser reads Google Sheet tabs directly through the public Google Visualization (gviz) feed. This needs the sheet to be link-readable.
- Writes: the browser calls the store's Apps Script URL (GET or POST).
- Each study point has its own Google Sheet (copied from a template) with its own Apps Script deployment.
- Service worker sw.js: network-first for HTML. Bump CACHE_NAME when a stale page problem appears after deploy.
- Photos: uploaded to Cloudinary (unsigned preset, public URLs).
- Notifications: Fast2SMS, email, optional Telegram. WhatsApp = tap-to-send wa.me links only.

## 4. Important files
Student side
- enroll.html: enrollment form (about 2,000 lines).
Owner side
- dash.html: current owner dashboard (about 6,900 lines, 470 KB, inline CSS and JS).
- admin-dashboard.html: development copy of dash.html.
- ldash.html, dashboard-library.html: older copies of the library dashboard.
SaaS-owner side
- admin.html: manages all tenants from the Master Registry.
- signup.html: new store sign-up.
Other public pages
- index.html (landing page and router), about.html, privacy.html, terms.html, complaint.html.
Backend scripts (folder scripts/)
- library-apps-script.js: study point backend (about 76 KB).
- registry-apps-script.js: Master Registry admin actions.
- store-apps-script.js: shop/food backend (not used by study point).
- tenant-setup-script.js: provisioning a new tenant.
Templates (folder templates/)
- study-point-library-config.csv, study-point-library-plans.csv, study-point-library-setup-README.md (README is partly stale).
Docs (see the [documentation index](../README.md))
- [July project context](STOREPRO-CONTEXT.md), [platform architecture](../platform/PLATFORM_ARCHITECTURE.md), [business roadmap](../platform/BUSINESS_FEEDBACK_AND_ROADMAP.md), [readiness audit](../platform/READINESS_AUDIT.md), [Shopify comparison](../platform/STOREPRO_VS_SHOPIFY.md), and [historical schema](supabase-schema.sql).

## 5. Study point features that exist today
Student enrollment (enroll.html)
- One scrolling form: personal details (name, photo, father's name, mobile, DOB, email, optional Aadhaar number and photo), shift, plan, seat map, optional library pass and notes.
- Which fields are required is driven by Config.
- Submit creates a Member with status Pending (or Active if approval is off).
- No online payment. Student visits the owner to complete enrollment.
- Counter-approval: the owner can approve on the student's phone by typing the dashboard PIN.
Owner dashboard (dash.html)
- PIN gate, then 6 tabs: Seats, Active, Insights, Reports, Issues, More/Settings.
- Seats: seat map with per-shift occupancy, day/night and half-shift seats, block seats, grid or photo view.
- Members: pending approvals, active list with search/filter/sort, soft delete and restore, edit, photo upload, walk-in enroll, reassign seat or shift, extend date, printable member card.
- Fees: due = plan price minus (paid + discount). Quick mark paid, fee-due list, printable and WhatsApp-able receipt, payments CSV, members CSV.
- Renewals: expiring-soon and expired lists, renew member, WhatsApp renew message, renewal email, run reminders now.
- Birthdays list with WhatsApp wish.
- Reports: revenue per billing cycle, occupancy, morning brief.
- Issues: student complaints inbox.
- Settings: Config editor, plan lock, test SMS/email/WhatsApp, change PIN, maintenance mode, theme, Google QR upload.
Not built yet
- Attendance or QR check-in, expenses and profit, payments ledger (instalments, payment mode), sequential receipt numbers, student self-service page, automatic WhatsApp sending, waitlist, lockers, staff roles, audit log, bulk import, backup.

## 6. Data model (Google Sheet tabs)
Members columns
- MemberID, EnrolledAt, Name, FatherName, Phone, DOB, Email, Aadhar, Preparation, ExamDetails, PhotoURL, Plan, StartDate, ExpiryDate, Seat, Shift, TotalPaid, Discount, PaymentDate, Status, LastReminderSent, Notes, AadharPhotoURL, EnrollmentMode.
Other tabs
- Config: key/value settings (shop name, timing, phone, UPI, plan options, notification settings, etc.). Keys are case- and space-insensitive.
- Products: the plans table (name, price, duration, description).
- Members_Archive: same as Members plus ArchivedReason, ArchivedAt.
- Revenue_History: per billing cycle snapshots.
- Complaints.
Limits
- One TotalPaid number per member, so payment history is overwritten.
- Dates are stored as text.
- Each action scans the whole sheet.
Status values
- Pending, Active, Expired, Deleted, Rejected.

## 7. Backend actions (library-apps-script.js)
Public, no login
- version, newMember, newComplaint, updateComplaintStatus, verifyPin, verifyToken.
Needs dashboard token
- Members: updateMember, updateMemberStatus, deleteMember, restoreMember, approveMember, rejectMember, extendMember, reassignSeat, renewMember, archiveSnapshot, archiveOld.
- Settings: updateConfig, lockPlan, changePin.
- Notifications: runRemindersNow, sendTestSms, sendTestEmail, sendFeeReminderEmail, sendRenewalEmail.
- Revenue: snapshotCycle, forceSnapshotCycle, resnapshotCycleForDate, backfillRevenue, getRevenueSummary, restorePayments.
There is no read action. All reads go through the public gviz feed.
Scheduled job
- dailyExpiryReminders sends SMS and email for members expiring in the next 24 to 47 hours. The time trigger is not set up in the script itself (unverified in the deployed copy).

## 8. Known issues and security findings
Most urgent
- Student KYC (Aadhaar number, Aadhaar photo URL, phone, DOB) is readable by anyone who has the sheet ID, because the sheet must be link-readable for the gviz feed. The sheet ID is discoverable through the public registry.
- Full 12-digit Aadhaar is stored in plain text although the privacy text says only the last 4 digits are kept.
- Aadhaar photos sit on public Cloudinary URLs.
Login
- 4-digit PIN checked by a GET request with no lockout. Brute-force is possible in 10,000 tries.
- A correct PIN returns one permanent shared token for all sessions.
- If no token is stored, the server treats every request as authorised.
- Template default PINs are 1234 and 7777.
- enroll.html makes the student type the owner's PIN on the student's own phone.
Data integrity
- No seat conflict check and no locking, so two students can get the same seat.
- Public newMember has no rate limit or validation, and a client can post status Active.
- Members more than 7 days expired are auto-archived out of the live sheet.
Other
- SMSApiKey and PushSecret sit in the public Config tab.
- Member text is put into email HTML without escaping.
- Hardcoded Master Registry ID and Cloudinary cloud name.
- Pre-launch issues in READINESS_AUDIT.md (hardcoded receipt text, shared kirana_cart key, default sheet fallback) concern the shop templates, not the study point.
Code quality
- dash.html is one huge file with duplicated functions. Several copied dashboards exist.
- The agent that reviewed the code did not read every line of the HTML files, so parts of the feature list above are inferred from function names (unverified).

## 9. Decisions and direction
- Focus on Study Point first. Fast food and other verticals wait.
- All new development goes in admin-dashboard.html.
- Target database: PostgreSQL on Supabase. Free tier for development (pauses after about a week of inactivity). Pro plan about $25 per month before the first paying library goes live (verify current pricing).
- Reasons for Supabase: Google sign-in built in, row-level security per library, private file storage, Mumbai region, standard Postgres.
- Login direction (leaning, not final): Google sign-in only, owner only (one allowed email per library), no PIN fallback. Open question: build this on the current Apps Script now, or go straight to Supabase Auth. If a large library with KYC is already live, fix the exposure on Sheets first.
- Existing target schema: docs/archive/supabase-schema.sql (tables tenants, tenant_config, tenant_modules, catalog_items, customers, transactions, transaction_items, offers, seats, complaints, onboarding_requests). A payments ledger table still needs to be added.

## 10. Roadmap
Phase 1: trust and safety (1 to 2 weeks)
- Stop reading Members from the public sheet. Add a login-protected read action and then make the sheet private.
- Store only the last 4 digits of Aadhaar, or stop collecting it.
- Move secrets to Script Properties.
- Replace the PIN with Google sign-in or a stronger login with lockout and expiring sessions.
- Add seat-conflict check with locking, and validate or limit public enrollments.
- Lengthen or remove the auto-archive of late payers.
Phase 2: features owners pay for (2 to 3 weeks)
- Payments ledger with mode and numbered receipts, dues list, correct expiry reminder text, student status and renewal page, attendance or QR check-in, monthly profit and loss.
Phase 3: polish
- Mobile layout (6 tabs on small phones), match enroll.html and dashboard styling, remove duplicate dashboards.
Phase 4: migrate to Supabase using docs/archive/supabase-schema.sql.
Long term
- Other verticals (appointments, gym, fast food order tracking) as configuration on a shared transactions model. Cab and ride booking is deferred.

## 11. Glossary
- Tenant / store / library: one customer business.
- Slug: short name in the URL, e.g. ?store=study-point-library.
- Master Registry: central Google Sheet mapping slug to the store's sheet and script.
- gviz: Google's public sheet read feed.
- Apps Script: Google's server-side scripting for the sheet.
- KYC: identity data (Aadhaar, photo, DOB).
- RLS: row-level security in Postgres, so one tenant cannot see another's rows.
- DPDP Act: India's 2023 data protection law that applies to student personal data.

## 12. Questions you can ask an AI with this document
1. Which problem should I fix first, and in what order?
2. How do I make the Members sheet private without breaking the dashboard?
3. Should I add Google sign-in now or migrate to Supabase first?
4. What columns should the payments ledger table have?
5. How should renewal reminders work on WhatsApp?
6. How do I price the product for study points?
7. What does the DPDP Act require for the Aadhaar data I store?
8. How do I stop two students booking the same seat?
9. What is the minimum I must do before onboarding the next library?
10. Write the Supabase table definitions for seats, members and payments.

## 13. Missing facts (fill in before sending if you want better answers)
- Number of live study points and paying customers.
- Number of students in the largest library.
- Monthly price actually charged and how it is collected.
- Whether any owner has asked for specific features.
- Whether the daily reminder trigger is installed in each deployed script.
