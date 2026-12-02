insert into public.tenants (id, slug, name, vertical_code, engine, status, owner_name, owner_phone)
values ('11111111-1111-1111-1111-111111111111', 'shri-balaji-library', 'Shri Balaji Study Point & Library',
        'library', 'membership', 'active', 'Owner', '+919800000000');

insert into public.tenant_configs (tenant_id, subdomain, upi_id, billing_cycle_start_day, settings)
values ('11111111-1111-1111-1111-111111111111', 'balaji', 'balajistudy@upi', 26,
        '{"public": {"currency": "INR", "enrollment_fields": {"father_name": "required", "dob": "required", "email": "optional", "student_photo": "required", "aadhar": "optional"}, "maintenance_mode": "false"},
          "private": {"require_approval": "true", "pending_hold_hours": 48}}');

insert into public.tenant_branding (tenant_id) values ('11111111-1111-1111-1111-111111111111');

insert into public.shifts (tenant_id, code, label, start_time, end_time, is_full_day, sort_order) values
  ('11111111-1111-1111-1111-111111111111', 'S1', 'Morning', '06:00', '14:00', false, 1),
  ('11111111-1111-1111-1111-111111111111', 'S2', 'Evening', '14:00', '22:00', false, 2),
  ('11111111-1111-1111-1111-111111111111', 'FULL', 'Full Day', '06:00', '22:00', true, 9);

insert into public.resources (tenant_id, code, label, sort_order, attributes)
select '11111111-1111-1111-1111-111111111111', 'S' || n, 'Seat ' || n, n,
       case when n in (5, 6) then '{"half_shift_exempt": true}'::jsonb else '{}'::jsonb end
from generate_series(1, 40) n;

insert into public.catalog_items (tenant_id, kind, name, base_price, duration_days, sort_order) values
  ('11111111-1111-1111-1111-111111111111', 'plan', 'Morning 1 Month', 700, 30, 1),
  ('11111111-1111-1111-1111-111111111111', 'plan', 'Evening 1 Month', 700, 30, 2),
  ('11111111-1111-1111-1111-111111111111', 'plan', 'Full Day 1 Month', 1200, 30, 3);

insert into public.catalog_items (tenant_id, kind, name, base_price, sort_order, attributes)
values ('11111111-1111-1111-1111-111111111111', 'addon', 'Library Pass', 500, 10, '{"role": "library_pass"}');

insert into public.plan_shifts (tenant_id, item_id, shift_id)
select i.tenant_id, i.id, s.id
from public.catalog_items i
join public.shifts s on s.tenant_id = i.tenant_id
where i.kind = 'plan'
  and ((i.name like 'Morning%' and s.code = 'S1')
    or (i.name like 'Evening%' and s.code = 'S2')
    or (i.name like 'Full%' and s.code = 'FULL'));
