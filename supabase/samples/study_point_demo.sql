\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'owner@balaji.test'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'desk@balaji.test')
on conflict do nothing;

insert into public.tenant_users (tenant_id, user_id, role, display_name) values
  ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001', 'owner', 'Mr. Balaji'),
  ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000002', 'staff', 'Front desk')
on conflict do nothing;

select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
set role authenticated;

select public.staff_enroll_member('11111111-1111-1111-1111-111111111111', jsonb_build_object(
  'name', 'Rahul Sharma', 'phone', '9876543210', 'email', 'rahul.sharma@example.com',
  'father_name', 'R. C. Sharma', 'dob', '2002-04-12', 'aadhar', '123456785678',
  'preparation', 'UPSC', 'exam_details', 'CSE 2027', 'emergency_contact', '9811122233',
  'photo_ref', 'student-photos/rahul-sharma.jpg', 'aadhar_photo_ref', 'id-proofs/rahul-sharma.jpg',
  'plan_item_id', (select id from public.catalog_items where name = 'Morning 1 Month'),
  'shift_code', 'S1', 'seat_code', 'S10', 'start_date', '2026-10-01', 'library_pass', true,
  'paid_amount', 700, 'payment_mode', 'cash', 'paid_at', '2026-10-01 10:15+05:30'));

select public.record_payment(
  (select t.id from public.transactions t where t.public_ref = 'ENR-2026-0001'),
  500, 'upi', 'UTR-9988112233', '2026-10-03 11:30+05:30', 'Balance by UPI');

select public.staff_enroll_member('11111111-1111-1111-1111-111111111111', jsonb_build_object(
  'name', 'Priya Verma', 'phone', '9811122233', 'father_name', 'S. K. Verma', 'dob', '2001-08-30',
  'preparation', 'SSC CGL', 'photo_ref', 'student-photos/priya-verma.jpg',
  'plan_item_id', (select id from public.catalog_items where name = 'Full Day 1 Month'),
  'shift_code', 'FULL', 'seat_code', 'S30', 'start_date', '2026-10-01',
  'discount', 100, 'paid_amount', 1100, 'payment_mode', 'cash', 'paid_at', '2026-10-01 12:40+05:30'));

select public.staff_enroll_member('11111111-1111-1111-1111-111111111111', jsonb_build_object(
  'name', 'Amit Kumar', 'phone', '9822233344', 'father_name', 'D. Kumar', 'dob', '2000-01-15',
  'preparation', 'Bank PO', 'photo_ref', 'student-photos/amit-kumar.jpg',
  'plan_item_id', (select id from public.catalog_items where name = 'Evening 1 Month'),
  'shift_code', 'S2', 'seat_code', 'S10', 'start_date', '2026-10-02',
  'paid_amount', 300, 'payment_mode', 'upi', 'payment_reference', 'UTR-5544332211', 'paid_at', '2026-10-02 18:05+05:30'));

select public.renew_membership(
  (select m.id from public.memberships m where m.member_code = 'MEM-00001'), '{}'::jsonb);

select public.block_seat('11111111-1111-1111-1111-111111111111', 'S31', null, 'Reserved for staff');

reset role;

select id as evening_plan from public.catalog_items where name = 'Evening 1 Month' \gset

set role anon;
select public.public_submit_enrollment('shri-balaji-library', jsonb_build_object(
  'name', 'Neha Singh', 'phone', '9833344455', 'father_name', 'V. Singh', 'dob', '2003-06-21',
  'photo_ref', 'student-photos/neha-singh.jpg',
  'plan_item_id', :'evening_plan'::uuid,
  'shift_code', 'S2', 'seat_code', 'S15', 'idempotency_key', 'web-demo-0001'));
select public.public_submit_complaint('shri-balaji-library',
  '{"name": "Amit Kumar", "phone": "9822233344", "seat_ref": "S10", "category": "Facilities", "priority": "high", "subject": "AC not cooling in evening", "description": "Hall gets very warm after 4 PM", "rating": 2}');
reset role;

insert into public.reminder_log (tenant_id, membership_id, kind, channel, status)
select m.tenant_id, m.id, 'fee_due', 'whatsapp', 'link_issued'
from public.memberships m where m.member_code = 'MEM-00003';
