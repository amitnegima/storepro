# Sample Data Walkthrough: Shri Balaji Study Point

Synthetic rows from the local database, produced by [study_point_demo.sql](../../supabase/samples/study_point_demo.sql) on top of [seed.sql](../../supabase/seed.sql). Row ids are shortened to their first 8 characters and are random on every run; what matters is that the same short id appears in the parent and the child. All amounts are rupees. Dates are in October and November 2026 (Neha's enrolment uses the day you run the script, so her dates will differ).

From the repository root, `.\supabase\local\dev-db.ps1 reset` recreates `storepro_dev`. Then run `psql -d storepro_dev -f supabase/samples/study_point_demo.sql` to load the examples. See the [local database setup](DEVELOPMENT_GUIDE.md#1-local-database) for connection options.

## The story

| Who | What happened |
|---|---|
| **Rahul Sharma** (MEM-00001) | Morning 1 Month, seat S10, 1 Oct to 31 Oct, with the Library Pass. Paid 700 cash at the desk on 1 Oct, 500 UPI on 3 Oct. Renewed early for November (MEM-00004), not yet paid |
| **Priya Verma** (MEM-00002) | Full Day 1 Month, seat S30. Got 100 off and paid 1100 cash |
| **Amit Kumar** (MEM-00003) | Evening 1 Month on the **same seat S10** as Rahul, different shift. Paid 300 of 700 by UPI, 400 due. Later complained about the AC |
| **Neha Singh** (MEM-00005) | Enrolled from the public page, **pending** approval, holding seat S15 Evening for 48 hours |
| **Seat S31** | Blocked by the owner for staff use |

## 1. Library and its settings

**`tenants`**: the library itself. Every other row below belongs to it through `tenant_id`.

| id | slug | name | vertical_code | engine | status | timezone | currency |
|---|---|---|---|---|---|---|---|
| 11111111 | shri-balaji-library | Shri Balaji Study Point & Library | library | membership | active | Asia/Kolkata | INR |

**`tenant_configs`**: 1:1 with the tenant. UPI id, the 26th to 25th billing cycle, and the `settings` JSON (`public` is shown on the enrol page, `private` is owner only).

| tenant_id | subdomain | upi_id | billing_cycle_start_day | settings |
|---|---|---|---|---|
| 11111111 | balaji | balajistudy@upi | 26 | {"public": {"currency": "INR", "maintenance_mode": "false", "enrollment_fields": {"dob": "required", "email": "optional", "aadhar": "optional", "father_name": "required", "student_photo": "required"}}, "private": {"require_approval": "true", "pending_hold_hours": 48}} |

**`tenant_users`**: who can log in and what they may do. `user_id` points at the Supabase Auth user.

| tenant_id | user_id | email | role | display_name |
|---|---|---|---|---|
| 11111111 | aaaaaaaa | owner@balaji.test | owner | Mr. Balaji |
| 11111111 | aaaaaaaa | desk@balaji.test | staff | Front desk |

**`tenant_counters`**: gap-free numbering per library. `member` produced MEM-00001 to MEM-00005, `enrollment` produced ENR-2026-0001 and so on, `receipt` produced the REC numbers.

| tenant_id | counter_key | period | last_value |
|---|---|---|---|
| 11111111 | complaint |  | 1 |
| 11111111 | enrollment | 2026 | 5 |
| 11111111 | member |  | 5 |
| 11111111 | receipt | 2026 | 4 |

## 2. What the library sells and where students sit

**`shifts`**: S1 and S2 are real shifts, FULL is the Full Day shift that conflicts with both.

| id | code | label | start_time | end_time | is_full_day |
|---|---|---|---|---|---|
| 47bcaab1 | S1 | Morning | 06:00:00 | 14:00:00 | false |
| ac470974 | S2 | Evening | 14:00:00 | 22:00:00 | false |
| ae2ab693 | FULL | Full Day | 06:00:00 | 22:00:00 | true |

**`resources`**: 40 seats exist (S1 to S40); only the ones used in this story are shown. Seat S5 carries the half-shift exemption flag.

| id | code | label | resource_type | attributes |
|---|---|---|---|---|
| 0290d865 | S5 | Seat 5 | seat | {"half_shift_exempt": true} |
| 8972ff3e | S10 | Seat 10 | seat | {} |
| 519200b5 | S15 | Seat 15 | seat | {} |
| e8bed5aa | S30 | Seat 30 | seat | {} |
| d75be139 | S31 | Seat 31 | seat | {} |

**`catalog_items`**: three plans and the Library Pass add-on. The pass is recognised by `attributes.role`.

| id | kind | name | base_price | duration_days | is_locked | attributes |
|---|---|---|---|---|---|---|
| 2d51fb89 | plan | Morning 1 Month | 700.00 | 30 | false | {} |
| ba508f57 | plan | Evening 1 Month | 700.00 | 30 | false | {} |
| 9546f78a | plan | Full Day 1 Month | 1200.00 | 30 | false | {} |
| 3b42aa7f | addon | Library Pass | 500.00 |  | false | {"role": "library_pass"} |

**`plan_shifts`**: which shift each plan may be booked in. Here "Morning 1 Month" can only be taken in S1.

| item_id | plan | shift_id | shift |
|---|---|---|---|
| 2d51fb89 | Morning 1 Month | 47bcaab1 | S1 |
| ba508f57 | Evening 1 Month | ac470974 | S2 |
| 9546f78a | Full Day 1 Month | ae2ab693 | FULL |

## 3. Students

**`customers`**: one row per phone number, shared across every library on StorePro. No name is stored here.

| id | phone |
|---|---|
| b27f186b | +919876543210 |
| 21e79277 | +919811122233 |
| 68406bb0 | +919822233344 |
| a921e814 | +919833344455 |

**`tenant_customers`**: the student as this library knows them. The pair (tenant_id, customer_id) is the primary key; `customer_id` equals the id in the table above.

| tenant_id | customer_id | phone | name | email |
|---|---|---|---|---|
| 11111111 | b27f186b | +919876543210 | Rahul Sharma | rahul.sharma@example.com |
| 11111111 | 21e79277 | +919811122233 | Priya Verma |  |
| 11111111 | 68406bb0 | +919822233344 | Amit Kumar |  |
| 11111111 | a921e814 | +919833344455 | Neha Singh |  |

**`customer_kyc`**: identity details, one row per student per library. Only the last 4 digits of Aadhaar exist; the photo fields hold storage paths.

| customer_id | name | father_name | dob | aadhar_last4 | photo_ref | preparation | exam_details |
|---|---|---|---|---|---|---|---|
| 21e79277 | Priya Verma | S. K. Verma | 2001-08-30 |  | student-photos/priya-verma.jpg | SSC CGL |  |
| 68406bb0 | Amit Kumar | D. Kumar | 2000-01-15 |  | student-photos/amit-kumar.jpg | Bank PO |  |
| b27f186b | Rahul Sharma | R. C. Sharma | 2002-04-12 | 5678 | student-photos/rahul-sharma.jpg | UPSC | CSE 2027 |
| a921e814 | Neha Singh | V. Singh | 2003-06-21 |  | student-photos/neha-singh.jpg |  |  |

**`consent_records`**: written automatically on each enrolment, renewals included, so Rahul has two.

| customer_id | name | purpose | policy_version | granted | source |
|---|---|---|---|---|---|
| b27f186b | Rahul Sharma | enrollment_kyc | v1 | true | walk_in |
| 21e79277 | Priya Verma | enrollment_kyc | v1 | true | walk_in |
| 68406bb0 | Amit Kumar | enrollment_kyc | v1 | true | walk_in |
| b27f186b | Rahul Sharma | enrollment_kyc | v1 | true | walk_in |
| a921e814 | Neha Singh | enrollment_kyc | v1 | true | online_form |

## 4. Enrolments and seats

**`memberships`**: one row per enrolment or renewal. `customer_id` links to the student, `renewed_from` chains Rahul's November renewal to his October membership, and Neha's row shows the pending seat hold.

| id | member_code | customer_id | name | plan_name | plan_price | shift | seat | start_date | expiry_date | status | mode | renewed_from | seat_hold |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 54b2b716 | MEM-00001 | b27f186b | Rahul Sharma | Morning 1 Month | 700.00 | S1 | S10 | 2026-10-01 | 2026-10-31 | active | walk_in |  |  |
| 420a6ffb | MEM-00002 | 21e79277 | Priya Verma | Full Day 1 Month | 1200.00 | FULL | S30 | 2026-10-01 | 2026-10-31 | active | walk_in |  |  |
| 0b131d73 | MEM-00003 | 68406bb0 | Amit Kumar | Evening 1 Month | 700.00 | S2 | S10 | 2026-10-02 | 2026-11-01 | active | walk_in |  |  |
| 9b85f204 | MEM-00004 | b27f186b | Rahul Sharma | Morning 1 Month | 700.00 | S1 | S10 | 2026-11-01 | 2026-12-01 | active | walk_in | MEM-00001 |  |
| 18cb06e2 | MEM-00005 | a921e814 | Neha Singh | Evening 1 Month | 700.00 | S2 | S15 | 2026-10-04 | 2026-11-03 | pending | online |  | yes |

**`seat_assignments`**: who holds which seat in which shift and for which dates. Priya's Full Day membership produced **two** rows (S1 and S2) for seat S30. Seat S10 has Rahul in S1 and Amit in S2 at the same time, and Rahul's renewal sits in the same S1 slot starting the day after his first membership ends. The block on S31 is the same table with `kind = block`. The database refuses any overlap on the same seat and shift.

| id | seat | shift | kind | membership_id | member_code | during | block_reason |
|---|---|---|---|---|---|---|---|
| 924c008a | S10 | S1 | member | 54b2b716 | MEM-00001 | [2026-10-01,2026-11-01) |  |
| b3f96a20 | S10 | S1 | member | 9b85f204 | MEM-00004 | [2026-11-01,2026-12-02) |  |
| 92f3e712 | S10 | S2 | member | 0b131d73 | MEM-00003 | [2026-10-02,2026-11-02) |  |
| d4954378 | S15 | S2 | member | 18cb06e2 | MEM-00005 | [2026-10-04,2026-11-04) |  |
| 5071e32d | S30 | S1 | member | 420a6ffb | MEM-00002 | [2026-10-01,2026-11-01) |  |
| 0bf160b7 | S30 | S2 | member | 420a6ffb | MEM-00002 | [2026-10-01,2026-11-01) |  |
| 2ff56841 | S31 | S1 | block |  |  | [2026-10-04,) | Reserved for staff |
| 921cb6ae | S31 | S2 | block |  |  | [2026-10-04,) | Reserved for staff |

**Who sits where** on 15 October 2026:

| seat | S1 Morning | S2 Evening |
|---|---|---|
| S10 | Rahul Sharma (MEM-00001) | Amit Kumar (MEM-00003) |
| S15 |  | Neha Singh (MEM-00005) |
| S30 | Priya Verma (MEM-00002) | Priya Verma (MEM-00002) |
| S31 | BLOCKED | BLOCKED |

and on 5 November 2026. Rahul's renewal has started; every October membership (Priya, Amit, and Neha's pending one) has run out, so those seats are free again. Nothing had to be cleaned up for that: the date range simply no longer covers the day.

| seat | S1 Morning | S2 Evening |
|---|---|---|
| S10 | Rahul Sharma (MEM-00004) |  |
| S31 | BLOCKED | BLOCKED |

## 5. Money

**`transactions`**: the bill for each membership. `membership_id` points at the row above; totals are produced from the lines.

| id | public_ref | membership_id | member_code | name | status | subtotal | discount_amount | total_amount |
|---|---|---|---|---|---|---|---|---|
| f05f6dc6 | ENR-2026-0001 | 54b2b716 | MEM-00001 | Rahul Sharma | confirmed | 1200.00 | 0.00 | 1200.00 |
| 594ea377 | ENR-2026-0002 | 420a6ffb | MEM-00002 | Priya Verma | confirmed | 1200.00 | 100.00 | 1100.00 |
| 912ad5ac | ENR-2026-0003 | 0b131d73 | MEM-00003 | Amit Kumar | confirmed | 700.00 | 0.00 | 700.00 |
| 5072b859 | ENR-2026-0004 | 9b85f204 | MEM-00004 | Rahul Sharma | confirmed | 700.00 | 0.00 | 700.00 |
| 4bccd601 | ENR-2026-0005 | 18cb06e2 | MEM-00005 | Neha Singh | pending | 700.00 | 0.00 | 700.00 |

**`transaction_lines`**: frozen copies of what was charged, so later price changes never rewrite history. Priya's discount is its own line.

| id | transaction_id | public_ref | line_kind | item_name | unit_price | quantity | line_total |
|---|---|---|---|---|---|---|---|
| 07514587 | f05f6dc6 | ENR-2026-0001 | item | Morning 1 Month | 700.00 | 1.000 | 700.00 |
| 1a97549f | f05f6dc6 | ENR-2026-0001 | item | Library Pass | 500.00 | 1.000 | 500.00 |
| 0d89d0c9 | 594ea377 | ENR-2026-0002 | item | Full Day 1 Month | 1200.00 | 1.000 | 1200.00 |
| 1a2cc36f | 594ea377 | ENR-2026-0002 | discount | Discount | 100.00 | 1.000 | 100.00 |
| 0cf446a2 | 912ad5ac | ENR-2026-0003 | item | Evening 1 Month | 700.00 | 1.000 | 700.00 |
| f1e9a2df | 5072b859 | ENR-2026-0004 | item | Morning 1 Month | 700.00 | 1.000 | 700.00 |
| 169b98dc | 4bccd601 | ENR-2026-0005 | item | Evening 1 Month | 700.00 | 1.000 | 700.00 |

**`payments`**: append-only receipts. Rahul's bill has two payments; Amit's has one. Nothing here is ever edited.

| id | transaction_id | public_ref | receipt_number | payment_type | amount | payment_mode | reference | paid_on |
|---|---|---|---|---|---|---|---|---|
| ac4f32f6 | f05f6dc6 | ENR-2026-0001 | REC-2026-0001 | payment | 700.00 | cash |  | 2026-10-01 |
| 858e5351 | f05f6dc6 | ENR-2026-0001 | REC-2026-0002 | payment | 500.00 | upi | UTR-9988112233 | 2026-10-03 |
| f789a8b6 | 594ea377 | ENR-2026-0002 | REC-2026-0003 | payment | 1100.00 | cash |  | 2026-10-01 |
| 0e160d69 | 912ad5ac | ENR-2026-0003 | REC-2026-0004 | payment | 300.00 | upi | UTR-5544332211 | 2026-10-02 |

**`v_transaction_balances`** (a view, nothing stored): what is paid and what is due, calculated from the two tables above.

| public_ref | total_amount | paid_amount | due_amount | payment_status |
|---|---|---|---|---|
| ENR-2026-0001 | 1200.00 | 1200.00 | 0.00 | paid |
| ENR-2026-0002 | 1100.00 | 1100.00 | 0.00 | paid |
| ENR-2026-0003 | 700.00 | 300.00 | 400.00 | partial |
| ENR-2026-0004 | 700.00 | 0 | 700.00 | unpaid |
| ENR-2026-0005 | 700.00 | 0 | 700.00 | unpaid |

## 6. Follow one student: Rahul Sharma

![Rahul's records and how they link](../images/sample-rahul-chain.png)

Reading it left to right:

1. `customers` b27f186b is his phone number.
2. `tenant_customers` joins that customer to this library and holds his name and email. `customer_kyc` hangs off the same pair.
3. `memberships` 54b2b716 (MEM-00001) is his October enrolment. It names the seat (`resources`) and shift (`shifts`) he booked.
4. `seat_assignments` 924c008a is the occupancy record for seat S10 in shift S1 from 2026-10-01 to 2026-10-31. It is what stops anyone else booking that slot.
5. `transactions` f05f6dc6 (ENR-2026-0001) is the bill. Its lines add up to 1200.00: the plan plus the Library Pass. Its two `payments` add up to the same amount, so the balance is zero.
6. `memberships` 9b85f204 (MEM-00004) is the November renewal. `renewed_from_id` points back at 54b2b716. His old payments are untouched; the renewal has its own transaction, still unpaid.

## 7. Other records

**`complaints`**: submitted from the public complaint page; no login needed.

| complaint_ref | name | seat_ref | category | priority | status | subject | rating |
|---|---|---|---|---|---|---|---|
| CMP-00001 | Amit Kumar | S10 | Facilities | high | open | AC not cooling in evening | 2 |

**`reminder_log`**: one WhatsApp link issued to Amit about his 400 balance, so the same reminder is not sent twice.

| membership_id | member_code | kind | channel | status |
|---|---|---|---|---|
| 0b131d73 | MEM-00003 | fee_due | whatsapp | link_issued |

## 8. Questions you can now answer with a join

| Question | Path |
|---|---|
| Who sits in seat S10 on 15 October? | `seat_assignments` -> `memberships` -> `tenant_customers` |
| What does Amit still owe? | `memberships` -> `transactions` -> `v_transaction_balances` |
| Which students are expiring this week? | `memberships` (`expiry_date`) -> `tenant_customers` and `customers` (phone) |
| What did Rahul pay in total across renewals? | `memberships` (chain by `renewed_from_id`) -> `transactions` -> `payments` |
| Could a new student take S10 Evening on 15 October? | No: `seat_assignments` already has Amit there for those dates |
