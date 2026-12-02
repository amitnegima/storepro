create or replace function app.assert_role(p_tenant uuid, p_roles text[] default array['owner', 'manager', 'staff']) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_tenant is null or not app.has_tenant_role(p_tenant, p_roles) then
    raise exception 'forbidden' using errcode = 'insufficient_privilege';
  end if;
end $$;

create or replace function app.tenant_today(p_tenant uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone t.timezone)::date from public.tenants t where t.id = p_tenant
$$;

create or replace function app.record_payment_internal(
  p_tenant uuid, p_txn uuid, p_amount numeric, p_mode text, p_reference text,
  p_paid_at timestamptz, p_actor uuid, p_notes text,
  p_type text default 'payment', p_reverses uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_year text := to_char(now(), 'YYYY');
  v_id uuid;
begin
  insert into public.payments (tenant_id, transaction_id, receipt_number, payment_type, amount, payment_mode,
                               reference, received_by, paid_at, reverses_payment_id, notes)
  values (p_tenant, p_txn,
          'REC-' || v_year || '-' || app.pad_seq(app.next_counter(p_tenant, 'receipt', v_year), 4),
          p_type, p_amount, coalesce(p_mode, 'cash'), p_reference, p_actor,
          coalesce(p_paid_at, now()), p_reverses, p_notes)
  returning id into v_id;
  return v_id;
end $$;

create or replace function app.enrollment_result(p_membership uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ok', true,
    'membership_id', m.id,
    'member_code', m.member_code,
    'status', m.status,
    'start_date', m.start_date,
    'expiry_date', m.expiry_date,
    'seat_code', r.code,
    'shift_code', s.code,
    'transaction_ref', t.public_ref,
    'total_amount', coalesce(b.total_amount, 0),
    'paid_amount', coalesce(b.paid_amount, 0),
    'due_amount', coalesce(b.due_amount, 0)
  )
  from public.memberships m
  join public.shifts s on s.tenant_id = m.tenant_id and s.id = m.shift_id
  left join public.resources r on r.tenant_id = m.tenant_id and r.id = m.resource_id
  left join lateral (
    select * from public.transactions tx where tx.tenant_id = m.tenant_id and tx.membership_id = m.id order by tx.created_at limit 1
  ) t on true
  left join public.v_transaction_balances b on b.tenant_id = t.tenant_id and b.transaction_id = t.id
  where m.id = p_membership
$$;

create or replace function app.create_enrollment(p_tenant uuid, p jsonb, p_mode text, p_actor uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant public.tenants;
  v_settings jsonb;
  v_staff boolean := p_mode <> 'online';
  v_idem text := nullif(p ->> 'idempotency_key', '');
  v_existing uuid;
  v_phone text := app.normalize_phone(p ->> 'phone');
  v_name text := nullif(btrim(coalesce(p ->> 'name', '')), '');
  v_email text := nullif(btrim(coalesce(p ->> 'email', '')), '');
  v_aadhar text := regexp_replace(coalesce(p ->> 'aadhar', ''), '\D', '', 'g');
  v_last4 text;
  v_plan public.catalog_items;
  v_pass public.catalog_items;
  v_shift public.shifts;
  v_res public.resources;
  v_customer uuid;
  v_start date;
  v_expiry date;
  v_status text;
  v_hold timestamptz;
  v_member uuid;
  v_txn uuid;
  v_year text;
  v_rule text;
  v_key text;
  v_discount numeric := 0;
  v_paid numeric := 0;
  v_renewed uuid := nullif(p ->> 'renewed_from_id', '')::uuid;
begin
  select * into v_tenant from public.tenants where id = p_tenant;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'tenant_not_found');
  end if;
  select coalesce(c.settings, '{}'::jsonb) into v_settings from public.tenant_configs c where c.tenant_id = p_tenant;
  v_settings := coalesce(v_settings, '{}'::jsonb);

  if v_phone is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_phone');
  end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_email');
  end if;
  if v_aadhar = '' then
    v_last4 := null;
  elsif length(v_aadhar) in (4, 12) then
    v_last4 := right(v_aadhar, 4);
  else
    return jsonb_build_object('ok', false, 'error', 'invalid_aadhar');
  end if;

  if not v_staff then
    foreach v_key in array array['father_name', 'dob', 'email', 'student_photo'] loop
      v_rule := coalesce(v_settings #>> array['public', 'enrollment_fields', v_key], 'required');
      if v_rule = 'required'
         and nullif(p ->> case v_key when 'student_photo' then 'photo_ref' else v_key end, '') is null then
        return jsonb_build_object('ok', false, 'error', 'missing_' || v_key);
      end if;
    end loop;
    v_rule := coalesce(v_settings #>> '{public,enrollment_fields,aadhar}', 'optional');
    if v_rule = 'required' and v_last4 is null then
      return jsonb_build_object('ok', false, 'error', 'missing_aadhar');
    end if;
  end if;

  if v_idem is not null then
    select id into v_existing from public.memberships where tenant_id = p_tenant and idempotency_key = v_idem;
    if found then
      return app.enrollment_result(v_existing) || jsonb_build_object('duplicate', true);
    end if;
  end if;

  select * into v_plan from public.catalog_items
  where tenant_id = p_tenant and id = nullif(p ->> 'plan_item_id', '')::uuid and kind = 'plan' and is_active;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'plan_not_found');
  end if;
  if v_plan.duration_days is null then
    return jsonb_build_object('ok', false, 'error', 'plan_invalid');
  end if;
  if v_plan.is_locked and not v_staff then
    return jsonb_build_object('ok', false, 'error', 'plan_locked');
  end if;

  select * into v_shift from public.shifts
  where tenant_id = p_tenant and is_active and code = upper(coalesce(p ->> 'shift_code', ''));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'shift_not_found');
  end if;
  if v_shift.is_locked and not v_staff then
    return jsonb_build_object('ok', false, 'error', 'shift_locked');
  end if;
  if exists (select 1 from public.plan_shifts where item_id = v_plan.id)
     and not exists (select 1 from public.plan_shifts where item_id = v_plan.id and shift_id = v_shift.id) then
    return jsonb_build_object('ok', false, 'error', 'plan_shift_mismatch');
  end if;

  if exists (select 1 from public.resources where tenant_id = p_tenant and is_active) then
    select * into v_res from public.resources
    where tenant_id = p_tenant and is_active and code = coalesce(p ->> 'seat_code', '');
    if not found then
      return jsonb_build_object('ok', false, 'error', 'seat_not_found');
    end if;
  end if;

  v_start := coalesce(nullif(p ->> 'start_date', '')::date, app.tenant_today(p_tenant));
  if not v_staff then
    v_start := greatest(v_start, app.tenant_today(p_tenant));
  end if;
  v_expiry := case when v_staff and nullif(p ->> 'expiry_date', '') is not null
                   then (p ->> 'expiry_date')::date
                   else v_start + v_plan.duration_days end;
  if v_expiry < v_start then
    return jsonb_build_object('ok', false, 'error', 'invalid_dates');
  end if;

  if v_staff then
    v_status := case when p ->> 'status' = 'pending' then 'pending' else 'active' end;
  else
    v_status := case when coalesce(v_settings #>> '{private,require_approval}', 'true') = 'false' then 'active' else 'pending' end;
  end if;
  if v_status = 'pending' and not v_staff then
    v_hold := now() + make_interval(hours => coalesce((v_settings #>> '{private,pending_hold_hours}')::int, 48));
  end if;

  if coalesce((p ->> 'library_pass')::boolean, false) then
    select * into v_pass from public.catalog_items
    where tenant_id = p_tenant and kind = 'addon' and is_active and attributes @> '{"role": "library_pass"}'
    order by sort_order limit 1;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'library_pass_unavailable');
    end if;
  end if;

  if v_name is null and not exists (
    select 1 from public.tenant_customers tc join public.customers c on c.id = tc.customer_id
    where tc.tenant_id = p_tenant and c.phone = v_phone
  ) then
    return jsonb_build_object('ok', false, 'error', 'missing_name');
  end if;

  begin
    insert into public.customers (phone) values (v_phone) on conflict (phone) do nothing;
    select id into v_customer from public.customers where phone = v_phone;

    if exists (select 1 from public.tenant_customers where tenant_id = p_tenant and customer_id = v_customer) then
      if v_staff then
        update public.tenant_customers
        set name = coalesce(v_name, name), email = coalesce(v_email, email)
        where tenant_id = p_tenant and customer_id = v_customer;
      end if;
    else
      insert into public.tenant_customers (tenant_id, customer_id, name, email)
      values (p_tenant, v_customer, v_name, v_email);
    end if;

    insert into public.customer_kyc as k (tenant_id, customer_id, father_name, dob, aadhar_last4, photo_ref,
                                          aadhar_photo_ref, preparation, exam_details, emergency_contact)
    values (p_tenant, v_customer,
            nullif(btrim(coalesce(p ->> 'father_name', '')), ''),
            nullif(p ->> 'dob', '')::date,
            v_last4,
            nullif(p ->> 'photo_ref', ''),
            nullif(p ->> 'aadhar_photo_ref', ''),
            nullif(p ->> 'preparation', ''),
            nullif(p ->> 'exam_details', ''),
            nullif(p ->> 'emergency_contact', ''))
    on conflict (tenant_id, customer_id) do update
    set father_name = coalesce(excluded.father_name, k.father_name),
        dob = coalesce(excluded.dob, k.dob),
        aadhar_last4 = coalesce(excluded.aadhar_last4, k.aadhar_last4),
        photo_ref = coalesce(excluded.photo_ref, k.photo_ref),
        aadhar_photo_ref = coalesce(excluded.aadhar_photo_ref, k.aadhar_photo_ref),
        preparation = coalesce(excluded.preparation, k.preparation),
        exam_details = coalesce(excluded.exam_details, k.exam_details),
        emergency_contact = coalesce(excluded.emergency_contact, k.emergency_contact)
    where v_staff;

    insert into public.consent_records (tenant_id, customer_id, purpose, policy_version, source)
    values (p_tenant, v_customer, 'enrollment_kyc', coalesce(p ->> 'policy_version', 'v1'),
            case when v_staff then 'walk_in' else 'online_form' end);

    insert into public.memberships (tenant_id, member_code, customer_id, plan_item_id, plan_name, plan_price,
                                    plan_duration_days, shift_id, resource_id, start_date, expiry_date, status,
                                    enrollment_mode, renewed_from_id, hold_expires_at, idempotency_key, notes,
                                    approved_by, approved_at)
    values (p_tenant, 'MEM-' || app.pad_seq(app.next_counter(p_tenant, 'member'), 5), v_customer, v_plan.id,
            v_plan.name, v_plan.base_price, v_plan.duration_days, v_shift.id, v_res.id, v_start, v_expiry, v_status,
            case when v_staff then 'walk_in' else 'online' end, v_renewed, v_hold, v_idem,
            nullif(p ->> 'notes', ''),
            case when v_status = 'active' and v_staff then p_actor end,
            case when v_status = 'active' and v_staff then now() end)
    returning id into v_member;

    perform app.allocate_seats(v_member);

    v_year := to_char(now() at time zone v_tenant.timezone, 'YYYY');
    insert into public.transactions (tenant_id, public_ref, customer_id, kind, membership_id, status, created_by)
    values (p_tenant, 'ENR-' || v_year || '-' || app.pad_seq(app.next_counter(p_tenant, 'enrollment', v_year), 4),
            v_customer, 'membership', v_member, case when v_status = 'active' then 'confirmed' else 'pending' end, p_actor)
    returning id into v_txn;

    insert into public.transaction_lines (tenant_id, transaction_id, line_kind, item_id, item_name, unit_price, quantity)
    values (p_tenant, v_txn, 'item', v_plan.id, v_plan.name, v_plan.base_price, 1);
    if v_pass.id is not null then
      insert into public.transaction_lines (tenant_id, transaction_id, line_kind, item_id, item_name, unit_price, quantity)
      values (p_tenant, v_txn, 'item', v_pass.id, v_pass.name, v_pass.base_price, 1);
    end if;

    if v_staff then
      v_discount := coalesce(nullif(p ->> 'discount', '')::numeric, 0);
      if v_discount > 0 then
        insert into public.transaction_lines (tenant_id, transaction_id, line_kind, item_name, unit_price, quantity)
        values (p_tenant, v_txn, 'discount', 'Discount', v_discount, 1);
      end if;
      v_paid := coalesce(nullif(p ->> 'paid_amount', '')::numeric, 0);
      if v_paid > 0 then
        perform app.record_payment_internal(p_tenant, v_txn, v_paid, p ->> 'payment_mode', p ->> 'payment_reference',
                                            nullif(p ->> 'paid_at', '')::timestamptz, p_actor, null);
      end if;
    end if;
  exception
    when exclusion_violation then
      return jsonb_build_object('ok', false, 'error', 'seat_unavailable');
  end;

  return app.enrollment_result(v_member);
end $$;

create or replace function public.public_submit_enrollment(p_slug text, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
  v_settings jsonb;
begin
  select t.id, c.settings into v_tenant, v_settings
  from public.tenants t
  left join public.tenant_configs c on c.tenant_id = t.id
  where (t.slug = lower(p_slug) or c.subdomain = lower(p_slug)) and t.status in ('trial', 'active');
  if v_tenant is null then
    return jsonb_build_object('ok', false, 'error', 'store_not_found');
  end if;
  if coalesce(v_settings #>> '{public,maintenance_mode}', 'false') = 'true' then
    return jsonb_build_object('ok', false, 'error', 'maintenance');
  end if;
  return app.create_enrollment(v_tenant, p, 'online', null);
end $$;

create or replace function public.staff_enroll_member(p_tenant uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_role(p_tenant);
  return app.create_enrollment(p_tenant, p, 'walk_in', (select auth.uid()));
end $$;

create or replace function public.renew_membership(p_membership_id uuid, p jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  m public.memberships;
  v_phone text;
  v_seat text;
  v_shift text;
  v_start date;
begin
  select * into m from public.memberships where id = p_membership_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'membership_not_found');
  end if;
  perform app.assert_role(m.tenant_id);
  select c.phone into v_phone from public.customers c where c.id = m.customer_id;
  select r.code into v_seat from public.resources r where r.id = m.resource_id;
  select s.code into v_shift from public.shifts s where s.id = m.shift_id;
  v_start := coalesce(nullif(p ->> 'start_date', '')::date,
                      greatest(app.tenant_today(m.tenant_id), m.expiry_date + 1));
  return app.create_enrollment(
    m.tenant_id,
    jsonb_build_object(
      'phone', v_phone,
      'plan_item_id', coalesce(p ->> 'plan_item_id', m.plan_item_id::text),
      'shift_code', coalesce(p ->> 'shift_code', v_shift),
      'seat_code', coalesce(p ->> 'seat_code', v_seat),
      'start_date', v_start,
      'renewed_from_id', m.id
    ) || (p - 'start_date' - 'plan_item_id' - 'shift_code' - 'seat_code' - 'phone' - 'renewed_from_id'),
    'walk_in',
    (select auth.uid())
  );
end $$;

create or replace function public.approve_membership(p_membership_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  m public.memberships;
begin
  select * into m from public.memberships where id = p_membership_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'membership_not_found');
  end if;
  perform app.assert_role(m.tenant_id);
  if m.status <> 'pending' then
    return jsonb_build_object('ok', false, 'error', 'not_pending');
  end if;
  update public.memberships
  set status = 'active', hold_expires_at = null, approved_by = (select auth.uid()), approved_at = now()
  where id = m.id;
  update public.transactions set status = 'confirmed' where tenant_id = m.tenant_id and membership_id = m.id and status = 'pending';
  return app.enrollment_result(m.id);
end $$;

create or replace function public.reject_membership(p_membership_id uuid, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  m public.memberships;
  v_paid numeric;
begin
  select * into m from public.memberships where id = p_membership_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'membership_not_found');
  end if;
  perform app.assert_role(m.tenant_id);
  select coalesce(sum(paid_amount), 0) into v_paid from public.v_transaction_balances where tenant_id = m.tenant_id and membership_id = m.id;
  if v_paid > 0 then
    return jsonb_build_object('ok', false, 'error', 'refund_required');
  end if;
  update public.memberships set status = 'rejected', status_reason = p_reason where id = m.id;
  update public.transactions set status = 'cancelled' where tenant_id = m.tenant_id and membership_id = m.id;
  return jsonb_build_object('ok', true, 'membership_id', m.id, 'status', 'rejected');
end $$;

create or replace function public.set_membership_deleted(p_membership_id uuid, p_deleted boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  m public.memberships;
begin
  select * into m from public.memberships where id = p_membership_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'membership_not_found');
  end if;
  perform app.assert_role(m.tenant_id);
  if p_deleted then
    update public.memberships set deleted_at = now() where id = m.id;
  else
    update public.memberships set deleted_at = null where id = m.id;
    if m.status not in ('cancelled', 'rejected') then
      perform app.allocate_seats(m.id);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'membership_id', m.id, 'deleted', p_deleted);
exception
  when exclusion_violation then
    return jsonb_build_object('ok', false, 'error', 'seat_unavailable');
end $$;

create or replace function public.extend_membership(p_membership_id uuid, p_days int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  m public.memberships;
begin
  select * into m from public.memberships where id = p_membership_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'membership_not_found');
  end if;
  perform app.assert_role(m.tenant_id);
  update public.memberships
  set expiry_date = expiry_date + p_days,
      status = case when status = 'expired' and expiry_date + p_days >= app.tenant_today(tenant_id) then 'active' else status end
  where id = m.id;
  return app.enrollment_result(m.id);
exception
  when exclusion_violation then
    return jsonb_build_object('ok', false, 'error', 'seat_unavailable');
end $$;

create or replace function public.reassign_seat(p_membership_id uuid, p_seat_code text, p_shift_code text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  m public.memberships;
  v_res uuid;
  v_shift uuid;
begin
  select * into m from public.memberships where id = p_membership_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'membership_not_found');
  end if;
  perform app.assert_role(m.tenant_id);
  select id into v_res from public.resources where tenant_id = m.tenant_id and is_active and code = p_seat_code;
  if v_res is null then
    return jsonb_build_object('ok', false, 'error', 'seat_not_found');
  end if;
  if p_shift_code is null then
    v_shift := m.shift_id;
  else
    select id into v_shift from public.shifts where tenant_id = m.tenant_id and is_active and code = upper(p_shift_code);
    if v_shift is null then
      return jsonb_build_object('ok', false, 'error', 'shift_not_found');
    end if;
  end if;

  update public.seat_assignments set released_at = now() where tenant_id = m.tenant_id and membership_id = m.id and released_at is null;
  perform set_config('app.allow_seat_change', 'on', true);
  update public.memberships set resource_id = v_res, shift_id = v_shift where id = m.id;
  perform set_config('app.allow_seat_change', 'off', true);
  if m.deleted_at is null and m.status not in ('cancelled', 'rejected') then
    perform app.allocate_seats(m.id);
  end if;
  return app.enrollment_result(m.id);
exception
  when exclusion_violation then
    return jsonb_build_object('ok', false, 'error', 'seat_unavailable');
end $$;

create or replace function public.block_seat(p_tenant uuid, p_seat_code text, p_shift_code text default null, p_reason text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_res uuid;
  v_shift uuid;
begin
  perform app.assert_role(p_tenant, array['owner', 'manager']);
  select id into v_res from public.resources where tenant_id = p_tenant and code = p_seat_code;
  if v_res is null then
    return jsonb_build_object('ok', false, 'error', 'seat_not_found');
  end if;
  if p_shift_code is null then
    insert into public.seat_assignments (tenant_id, resource_id, shift_id, kind, during, block_reason)
    select p_tenant, v_res, s.id, 'block', daterange(app.tenant_today(p_tenant), null), p_reason
    from public.shifts s where s.tenant_id = p_tenant and s.is_active and not s.is_full_day;
  else
    select id into v_shift from public.shifts where tenant_id = p_tenant and code = upper(p_shift_code) and not is_full_day;
    if v_shift is null then
      return jsonb_build_object('ok', false, 'error', 'shift_not_found');
    end if;
    insert into public.seat_assignments (tenant_id, resource_id, shift_id, kind, during, block_reason)
    values (p_tenant, v_res, v_shift, 'block', daterange(app.tenant_today(p_tenant), null), p_reason);
  end if;
  return jsonb_build_object('ok', true);
exception
  when exclusion_violation then
    return jsonb_build_object('ok', false, 'error', 'seat_occupied');
end $$;

create or replace function public.unblock_seat(p_tenant uuid, p_seat_code text, p_shift_code text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_role(p_tenant, array['owner', 'manager']);
  update public.seat_assignments a
  set released_at = now()
  from public.resources r, public.shifts s
  where a.kind = 'block' and a.released_at is null and a.tenant_id = p_tenant
    and r.id = a.resource_id and r.code = p_seat_code
    and s.id = a.shift_id and (p_shift_code is null or s.code = upper(p_shift_code));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.record_payment(
  p_transaction_id uuid, p_amount numeric, p_mode text default 'cash', p_reference text default null,
  p_paid_at timestamptz default null, p_notes text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t public.transactions;
  v_id uuid;
begin
  select * into t from public.transactions where id = p_transaction_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'transaction_not_found');
  end if;
  perform app.assert_role(t.tenant_id);
  if t.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'error', 'transaction_cancelled');
  end if;
  v_id := app.record_payment_internal(t.tenant_id, t.id, p_amount, p_mode, p_reference, p_paid_at,
                                      (select auth.uid()), p_notes);
  return jsonb_build_object('ok', true, 'payment_id', v_id,
    'receipt_number', (select receipt_number from public.payments where id = v_id),
    'due_amount', (select due_amount from public.v_transaction_balances where tenant_id = t.tenant_id and transaction_id = t.id));
exception
  when check_violation then
    return jsonb_build_object('ok', false, 'error', 'amount_exceeds_due');
end $$;

create or replace function public.record_refund(p_payment_id uuid, p_amount numeric, p_notes text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.payments;
  v_id uuid;
begin
  select * into p from public.payments where id = p_payment_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'payment_not_found');
  end if;
  perform app.assert_role(p.tenant_id, array['owner', 'manager']);
  v_id := app.record_payment_internal(p.tenant_id, p.transaction_id, p_amount, p.payment_mode, null, now(),
                                      (select auth.uid()), p_notes, 'refund', p.id);
  return jsonb_build_object('ok', true, 'payment_id', v_id,
    'receipt_number', (select receipt_number from public.payments where id = v_id));
exception
  when check_violation then
    return jsonb_build_object('ok', false, 'error', 'refund_exceeds_payment');
end $$;

create or replace function public.get_cycle_revenue(p_tenant uuid, p_on date default null)
returns table (cycle_start date, cycle_end date, payments_total numeric, refunds_total numeric,
               net_total numeric, payment_count bigint, discounts_given numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_day int;
  v_tz text;
  v_on date;
  v_start date;
  v_end date;
begin
  perform app.assert_role(p_tenant);
  select c.billing_cycle_start_day, t.timezone into v_day, v_tz
  from public.tenants t join public.tenant_configs c on c.tenant_id = t.id where t.id = p_tenant;
  v_on := coalesce(p_on, app.tenant_today(p_tenant));
  if extract(day from v_on) >= v_day then
    v_start := make_date(extract(year from v_on)::int, extract(month from v_on)::int, v_day);
  else
    v_start := (make_date(extract(year from v_on)::int, extract(month from v_on)::int, v_day) - interval '1 month')::date;
  end if;
  v_end := (v_start + interval '1 month')::date - 1;
  return query
  select v_start, v_end,
         coalesce(sum(pm.amount) filter (where pm.payment_type = 'payment'), 0),
         coalesce(sum(pm.amount) filter (where pm.payment_type = 'refund'), 0),
         coalesce(sum(case pm.payment_type when 'payment' then pm.amount else -pm.amount end), 0),
         count(*) filter (where pm.payment_type = 'payment'),
         (select coalesce(sum(l.line_total), 0) from public.transaction_lines l
          where l.tenant_id = p_tenant and l.line_kind = 'discount'
            and (l.created_at at time zone v_tz)::date between v_start and v_end)
  from public.payments pm
  where pm.tenant_id = p_tenant and (pm.paid_at at time zone v_tz)::date between v_start and v_end;
end $$;

create or replace function public.public_get_store(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'tenant', jsonb_build_object('slug', t.slug, 'name', t.name, 'name_local', t.name_local,
                                 'currency', t.currency, 'timezone', t.timezone),
    'branding', coalesce((select to_jsonb(b) - 'tenant_id' from public.tenant_branding b where b.tenant_id = t.id), '{}'::jsonb),
    'settings', coalesce(c.settings -> 'public', '{}'::jsonb),
    'shifts', coalesce((
      select jsonb_agg(jsonb_build_object('code', s.code, 'label', s.label, 'start_time', s.start_time,
                                          'end_time', s.end_time, 'is_full_day', s.is_full_day,
                                          'is_locked', s.is_locked, 'is_recommended', s.is_recommended)
                       order by s.sort_order)
      from public.shifts s where s.tenant_id = t.id and s.is_active), '[]'::jsonb),
    'plans', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', i.name, 'name_local', i.name_local, 'description', i.description,
        'price', i.base_price, 'mrp', i.mrp, 'duration_days', i.duration_days, 'is_locked', i.is_locked,
        'shift_codes', coalesce((select jsonb_agg(s.code) from public.plan_shifts ps
                                 join public.shifts s on s.id = ps.shift_id where ps.item_id = i.id), '[]'::jsonb))
        order by i.sort_order)
      from public.catalog_items i where i.tenant_id = t.id and i.kind = 'plan' and i.is_active), '[]'::jsonb),
    'addons', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'description', i.description,
                                          'price', i.base_price, 'role', i.attributes ->> 'role')
                       order by i.sort_order)
      from public.catalog_items i where i.tenant_id = t.id and i.kind = 'addon' and i.is_active), '[]'::jsonb)
  )
  from public.tenants t
  left join public.tenant_configs c on c.tenant_id = t.id
  where (t.slug = lower(p_slug) or c.subdomain = lower(p_slug)) and t.status in ('trial', 'active')
$$;

create or replace function public.public_get_seat_map(p_slug text, p_from date default null, p_to date default null)
returns table (code text, label text, sort_order int, half_shift_exempt boolean,
               blocked_shift_codes text[], taken_shift_codes text[], held_shift_codes text[])
language sql stable security definer set search_path = '' as $$
  with t as (
    select tn.id, coalesce(p_from, (now() at time zone tn.timezone)::date) as d_from
    from public.tenants tn
    left join public.tenant_configs c on c.tenant_id = tn.id
    where (tn.slug = lower(p_slug) or c.subdomain = lower(p_slug)) and tn.status in ('trial', 'active')
  ),
  win as (
    select id, daterange(d_from, coalesce(p_to, d_from), '[]') as w from t
  )
  select r.code, r.label, r.sort_order,
         coalesce((r.attributes ->> 'half_shift_exempt')::boolean, false),
         coalesce(array_agg(distinct s.code) filter (where a.kind = 'block'), '{}'),
         coalesce(array_agg(distinct s.code) filter (where a.kind = 'member' and m.status <> 'pending'), '{}'),
         coalesce(array_agg(distinct s.code) filter (where a.kind = 'member' and m.status = 'pending'), '{}')
  from win
  join public.resources r on r.tenant_id = win.id and r.is_active
  left join public.seat_assignments a
    on a.tenant_id = r.tenant_id and a.resource_id = r.id and a.released_at is null and a.during && win.w
  left join public.shifts s on s.id = a.shift_id
  left join public.memberships m on m.id = a.membership_id
  group by r.id
  order by r.sort_order, r.code
$$;

create or replace function public.public_submit_complaint(p_slug text, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
  v_ref text;
  v_subject text := nullif(btrim(coalesce(p ->> 'subject', '')), '');
begin
  select t.id into v_tenant
  from public.tenants t left join public.tenant_configs c on c.tenant_id = t.id
  where (t.slug = lower(p_slug) or c.subdomain = lower(p_slug)) and t.status in ('trial', 'active');
  if v_tenant is null then
    return jsonb_build_object('ok', false, 'error', 'store_not_found');
  end if;
  if v_subject is null then
    return jsonb_build_object('ok', false, 'error', 'missing_subject');
  end if;
  v_ref := 'CMP-' || app.pad_seq(app.next_counter(v_tenant, 'complaint'), 5);
  insert into public.complaints (tenant_id, complaint_ref, name, phone, email, seat_ref, category, priority,
                                 subject, description, rating)
  values (v_tenant, v_ref, left(p ->> 'name', 150), app.normalize_phone(p ->> 'phone'), left(p ->> 'email', 255),
          left(p ->> 'seat_ref', 50), left(p ->> 'category', 50),
          case when p ->> 'priority' in ('high', 'medium', 'low') then p ->> 'priority' else 'medium' end,
          left(v_subject, 200), left(p ->> 'description', 4000),
          case when (p ->> 'rating') ~ '^[1-5]$' then (p ->> 'rating')::smallint end);
  return jsonb_build_object('ok', true, 'complaint_ref', v_ref);
end $$;

create or replace function app.expire_memberships() returns int
language sql security definer set search_path = '' as $$
  with u as (
    update public.memberships m
    set status = 'expired'
    from public.tenants t
    where t.id = m.tenant_id and m.status = 'active' and m.deleted_at is null
      and m.expiry_date < (now() at time zone t.timezone)::date
    returning 1
  )
  select count(*)::int from u
$$;

create or replace function app.release_expired_holds() returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_ids uuid[];
begin
  select coalesce(array_agg(id), '{}') into v_ids
  from public.memberships
  where status = 'pending' and hold_expires_at is not null and hold_expires_at < now();
  update public.memberships set status = 'cancelled', status_reason = 'hold_expired' where id = any (v_ids);
  update public.transactions t set status = 'cancelled'
  from public.memberships m
  where m.id = any (v_ids) and t.tenant_id = m.tenant_id and t.membership_id = m.id and t.status = 'pending'
    and not exists (select 1 from public.payments p where p.tenant_id = t.tenant_id and p.transaction_id = t.id);
  return coalesce(array_length(v_ids, 1), 0);
end $$;

do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('app', 'public') and p.prokind = 'f'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;

grant execute on function app.has_tenant_role(uuid, text[]) to authenticated;

grant execute on function public.public_get_store(text) to anon, authenticated;
grant execute on function public.public_get_seat_map(text, date, date) to anon, authenticated;
grant execute on function public.public_submit_enrollment(text, jsonb) to anon, authenticated;
grant execute on function public.public_submit_complaint(text, jsonb) to anon, authenticated;

grant execute on function public.staff_enroll_member(uuid, jsonb) to authenticated;
grant execute on function public.renew_membership(uuid, jsonb) to authenticated;
grant execute on function public.approve_membership(uuid) to authenticated;
grant execute on function public.reject_membership(uuid, text) to authenticated;
grant execute on function public.set_membership_deleted(uuid, boolean) to authenticated;
grant execute on function public.extend_membership(uuid, int) to authenticated;
grant execute on function public.reassign_seat(uuid, text, text) to authenticated;
grant execute on function public.block_seat(uuid, text, text, text) to authenticated;
grant execute on function public.unblock_seat(uuid, text, text) to authenticated;
grant execute on function public.record_payment(uuid, numeric, text, text, timestamptz, text) to authenticated;
grant execute on function public.record_refund(uuid, numeric, text) to authenticated;
grant execute on function public.get_cycle_revenue(uuid, date) to authenticated;
