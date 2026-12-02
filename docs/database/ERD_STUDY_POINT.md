# Entity Relationship Diagrams: Study Point

Mermaid diagrams (open the Markdown preview in VS Code with a Mermaid extension, or view on GitHub). They reflect `supabase/migrations/` as of 2026-10-04. Every tenant-owned table also carries `tenant_id`, and child tables reference parents with composite keys `(tenant_id, id)`; the diagrams show the single logical link for readability.

Legend: `PK` primary key, `FK` foreign key, `UK` unique. `||--o{` one to many, `||--o|` one to zero-or-one, `||--||` one to one.

## 1. Tenant configuration to customer data

```mermaid
erDiagram
    auth_users ||--o{ tenant_users : "logs in as"
    auth_users |o--o| customers : "optional student login"

    tenants ||--|| tenant_configs : "settings"
    tenants ||--o| tenant_secrets : "keys (service role only)"
    tenants ||--o| tenant_branding : "look and feel"
    tenants ||--o{ tenant_counters : "numbering"
    tenants ||--o{ tenant_users : "staff and owners"

    tenants ||--o{ shifts : "S1 S2 S3 S4 FULL"
    tenants ||--o{ resources : "seats S1 to S40"
    tenants ||--o{ categories : "groups"
    tenants ||--o{ catalog_items : "plans and add-ons"
    categories |o--o{ catalog_items : "optional group"
    catalog_items ||--o{ plan_shifts : "allowed shifts"
    shifts ||--o{ plan_shifts : "plan runs in"

    tenants ||--o{ tenant_customers : "students of this library"
    customers ||--o{ tenant_customers : "same phone, many libraries"
    tenant_customers ||--o| customer_kyc : "identity details"
    tenant_customers ||--o{ consent_records : "DPDP consent log"

    tenants {
        uuid id PK
        text slug UK "url key, balaji-library"
        text name
        text vertical_code "library"
        text engine "membership"
        text status "trial active past_due suspended closed"
        text owner_name
        text owner_email
        text owner_phone
        text timezone "Asia/Kolkata"
        char currency "INR"
        text plan_code "starter"
        date plan_expires_on
        boolean is_listed
        text legacy_sheet_id "Google Sheet during migration"
        text legacy_script_url
    }
    tenant_configs {
        uuid tenant_id PK, FK
        text subdomain UK
        text custom_domain UK
        text upi_id "owner UPI VPA"
        smallint billing_cycle_start_day "26 for 26th to 25th"
        jsonb business_details "address phone whatsapp timing"
        jsonb settings "public and private blocks"
        jsonb feature_flags
    }
    tenant_secrets {
        uuid tenant_id PK, FK
        jsonb secrets "SMS API key etc, no client access"
    }
    tenant_branding {
        uuid tenant_id PK, FK
        text theme_name
        text logo_ref
        text hero_banner_ref
        text primary_color
        text accent_color
        jsonb tokens
    }
    tenant_counters {
        uuid tenant_id PK, FK
        text counter_key PK "member enrollment receipt complaint"
        text period PK "year or empty"
        bigint last_value
    }
    tenant_users {
        uuid tenant_id PK, FK
        uuid user_id PK, FK
        text role "owner manager staff"
        text display_name
        boolean is_active
    }
    auth_users {
        uuid id PK
        text email UK
        text phone UK
    }

    shifts {
        uuid id PK
        uuid tenant_id FK
        text code UK "S1 S2 S3 S4 FULL"
        text label "Morning"
        time start_time
        time end_time
        boolean is_full_day "one per tenant"
        boolean is_locked "no new enrolments"
        boolean is_recommended
        boolean is_active
        int sort_order
    }
    resources {
        uuid id PK
        uuid tenant_id FK
        text code UK "S1 to S40"
        text label
        text resource_type "seat"
        text zone
        int capacity
        boolean is_active
        jsonb attributes "half_shift_exempt"
    }
    categories {
        uuid id PK
        uuid tenant_id FK
        text name
        text name_local
        int sort_order
        boolean is_active
    }
    catalog_items {
        uuid id PK
        uuid tenant_id FK
        uuid category_id FK
        text kind "plan addon product service"
        text name "Morning 1 Month"
        numeric base_price
        numeric mrp
        int duration_days "30"
        boolean is_active
        boolean is_locked
        jsonb attributes "role library_pass"
    }
    plan_shifts {
        uuid item_id PK, FK
        uuid shift_id PK, FK
        uuid tenant_id FK
    }

    customers {
        uuid id PK
        text phone UK "E.164 +919876543210"
        uuid auth_user_id FK
    }
    tenant_customers {
        uuid tenant_id PK, FK
        uuid customer_id PK, FK
        text name
        text email
        text address
        text notes
        text_array tags
    }
    customer_kyc {
        uuid tenant_id PK, FK
        uuid customer_id PK, FK
        text father_name
        date dob
        char aadhar_last4 "last 4 digits only"
        text photo_ref "private storage path"
        text aadhar_photo_ref
        text preparation "UPSC"
        text exam_details
        text emergency_contact
    }
    consent_records {
        uuid id PK
        uuid tenant_id FK
        uuid customer_id FK
        text purpose "enrollment_kyc"
        text policy_version
        boolean granted
        text source "online_form walk_in"
    }
```

### How each table is used in a study point

| Table | Study point example |
|---|---|
| `tenants` | "Shri Balaji Study Point", slug `shri-balaji-library`, engine `membership` |
| `tenant_configs` | UPI `balajistudy@upi`, billing cycle starts on the 26th, `settings.public` holds which enrolment fields are required and the maintenance flag, `settings.private` holds `require_approval` and the 48 hour hold |
| `tenant_secrets` | SMS gateway key for expiry reminders; never readable by the app roles |
| `tenant_branding` | Logo, colours for the public enrol page |
| `tenant_counters` | Next `MEM-00042`, `ENR-2026-0891`, `REC-2026-0045` without gaps or clashes |
| `tenant_users` | Owner, a manager and a front-desk staff member, each with a role |
| `shifts` | S1 Morning 6 to 14, S2 Evening 14 to 22, FULL Full Day; FULL conflicts with every other shift |
| `resources` | Seats S1 to S40; seats 5 and 6 flagged `half_shift_exempt` |
| `categories`, `catalog_items` | Plans ("Morning 1 Month" 700 for 30 days, "Full Day 1 Month" 1200) and the Library Pass add-on 500 |
| `plan_shifts` | "Morning 1 Month" only valid in S1; a plan with no rows is valid in every shift |
| `customers` | One row per phone number across all libraries on StorePro |
| `tenant_customers` | The student as this library knows them: name, email, notes |
| `customer_kyc` | Father's name, DOB, Aadhaar last 4, photo, exam target, emergency contact |
| `consent_records` | When and how the student agreed to the data use (DPDP) |

## 2. Full model including enrolment, seats and money

Columns are reduced to keys and the main business fields. This is how the configuration and customer tables above connect to what happens day to day.

```mermaid
erDiagram
    tenants ||--o{ tenant_customers : has
    customers ||--o{ tenant_customers : "is a student of"
    tenant_customers ||--o{ memberships : enrols
    catalog_items |o--o{ memberships : "plan taken"
    shifts ||--o{ memberships : "shift booked"
    resources |o--o{ memberships : "seat booked"
    memberships |o--o{ memberships : "renewed_from"

    memberships ||--o{ seat_assignments : "occupies"
    resources ||--o{ seat_assignments : "seat"
    shifts ||--o{ seat_assignments : "shift"

    tenant_customers ||--o{ transactions : "billed"
    memberships ||--o{ transactions : "charged for"
    transactions ||--o{ transaction_lines : "items and discounts"
    catalog_items |o--o{ transaction_lines : "snapshot of"
    transactions ||--o{ payments : "paid by"
    payments |o--o{ payments : "refund reverses"

    memberships ||--o{ reminder_log : "reminded"
    tenants ||--o{ complaints : "received"
    tenants ||--o{ audit_logs : "changes"

    memberships {
        uuid id PK
        uuid tenant_id FK
        text member_code UK "MEM-00001"
        uuid customer_id FK
        uuid plan_item_id FK
        text plan_name "price and name frozen"
        numeric plan_price
        uuid shift_id FK
        uuid resource_id FK
        date start_date
        date expiry_date
        text status "pending active expired cancelled rejected"
        text enrollment_mode "online walk_in"
        uuid renewed_from_id FK
        timestamptz hold_expires_at "pending seat hold"
        text idempotency_key UK
        timestamptz deleted_at "soft delete"
    }
    seat_assignments {
        uuid id PK
        uuid tenant_id FK
        uuid resource_id FK
        uuid shift_id FK
        uuid membership_id FK "null for blocks"
        text kind "member block"
        daterange during "no overlap per seat and shift"
        text block_reason
        timestamptz released_at
    }
    transactions {
        uuid id PK
        uuid tenant_id FK
        text public_ref UK "ENR-2026-0891"
        uuid customer_id FK
        uuid membership_id FK
        text kind "membership"
        text status "pending confirmed cancelled"
        numeric subtotal
        numeric discount_amount
        numeric total_amount
    }
    transaction_lines {
        uuid id PK
        uuid transaction_id FK
        text line_kind "item discount tax"
        uuid item_id FK
        text item_name "frozen"
        numeric unit_price "frozen"
        numeric quantity
    }
    payments {
        uuid id PK
        uuid transaction_id FK
        text receipt_number UK "REC-2026-0045"
        text payment_type "payment refund"
        numeric amount
        text payment_mode "cash upi card bank gateway"
        text reference "UPI UTR"
        uuid received_by
        timestamptz paid_at
        uuid reverses_payment_id FK
    }
    reminder_log {
        uuid id PK
        uuid membership_id FK
        text kind "expiry fee_due renewal"
        text channel "email sms whatsapp"
        text status
        timestamptz sent_at
    }
    complaints {
        uuid id PK
        uuid tenant_id FK
        text complaint_ref UK "CMP-00001"
        text priority
        text status "open in_progress resolved closed"
        text subject
    }
    audit_logs {
        bigint id PK
        uuid tenant_id
        uuid actor_id
        text table_name
        text action
        jsonb old_data
        jsonb new_data
    }
```

### Reading the second diagram

- **One enrolment or renewal = one `memberships` row.** A renewal points back with `renewed_from_id`, so history is never overwritten.
- **`seat_assignments` is the occupancy truth.** A database exclusion constraint forbids two live rows for the same seat and shift with overlapping dates. A Full Day membership creates one row per regular shift; an owner block is the same table with `kind = block`.
- **Money is append-only.** `transactions` is the bill, `transaction_lines` the frozen items and discounts, `payments` the installments and refunds. Amount due is calculated, not stored.
- **`customers` is global, everything else is per library.** The same phone number can be a student of several libraries, and each library only ever sees its own `tenant_customers`, KYC, memberships and payments.
