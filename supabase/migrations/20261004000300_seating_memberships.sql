create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9_]{1,20}$'),
  label text not null,
  start_time time,
  end_time time,
  is_full_day boolean not null default false,
  is_locked boolean not null default false,
  is_recommended boolean not null default false,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, code)
);
create unique index uq_shifts_one_full_day on public.shifts (tenant_id) where is_full_day;

create table public.plan_shifts (
  tenant_id uuid not null,
  item_id uuid not null,
  shift_id uuid not null,
  primary key (item_id, shift_id),
  foreign key (tenant_id, item_id) references public.catalog_items (tenant_id, id) on delete cascade,
  foreign key (tenant_id, shift_id) references public.shifts (tenant_id, id) on delete cascade
);
create index idx_plan_shifts_shift on public.plan_shifts (shift_id);

create table public.resources (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  code text not null,
  label text,
  resource_type text not null default 'seat',
  zone text,
  capacity int not null default 1 check (capacity > 0),
  is_active boolean not null default true,
  sort_order int not null default 0,
  attributes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, code)
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  member_code text not null,
  customer_id uuid not null,
  plan_item_id uuid,
  plan_name text not null,
  plan_price numeric(10, 2) not null check (plan_price >= 0),
  plan_duration_days int,
  shift_id uuid not null,
  resource_id uuid,
  start_date date not null,
  expiry_date date not null,
  status text not null default 'pending' check (status in ('pending', 'active', 'expired', 'cancelled', 'rejected')),
  status_reason text,
  enrollment_mode text not null default 'online' check (enrollment_mode in ('online', 'walk_in')),
  renewed_from_id uuid,
  hold_expires_at timestamptz,
  approved_by uuid,
  approved_at timestamptz,
  idempotency_key text,
  notes text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expiry_date >= start_date),
  unique (tenant_id, id),
  unique (tenant_id, member_code),
  unique (tenant_id, idempotency_key),
  foreign key (tenant_id, customer_id) references public.tenant_customers (tenant_id, customer_id) on delete restrict,
  foreign key (tenant_id, plan_item_id) references public.catalog_items (tenant_id, id) on delete set null (plan_item_id),
  foreign key (tenant_id, shift_id) references public.shifts (tenant_id, id) on delete restrict,
  foreign key (tenant_id, resource_id) references public.resources (tenant_id, id) on delete restrict,
  foreign key (tenant_id, renewed_from_id) references public.memberships (tenant_id, id) on delete set null (renewed_from_id)
);
create index idx_memberships_status_expiry on public.memberships (tenant_id, status, expiry_date) where deleted_at is null;
create index idx_memberships_customer on public.memberships (tenant_id, customer_id, created_at desc);
create index idx_memberships_pending_holds on public.memberships (hold_expires_at) where status = 'pending' and hold_expires_at is not null;
create index idx_memberships_resource on public.memberships (tenant_id, resource_id) where resource_id is not null;

create table public.seat_assignments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  resource_id uuid not null,
  shift_id uuid not null,
  membership_id uuid,
  kind text not null default 'member' check (kind in ('member', 'block')),
  during daterange not null check (not isempty(during)),
  block_reason text,
  released_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind = 'member') = (membership_id is not null)),
  foreign key (tenant_id, resource_id) references public.resources (tenant_id, id) on delete cascade,
  foreign key (tenant_id, shift_id) references public.shifts (tenant_id, id) on delete cascade,
  foreign key (tenant_id, membership_id) references public.memberships (tenant_id, id) on delete cascade,
  constraint seat_assignments_no_overlap exclude using gist (
    tenant_id with =,
    resource_id with =,
    shift_id with =,
    during with &&
  ) where (released_at is null)
);
create index idx_seat_assignments_membership on public.seat_assignments (tenant_id, membership_id);
create index idx_seat_assignments_resource on public.seat_assignments (tenant_id, resource_id) where released_at is null;

create or replace function app.expand_shift_ids(p_tenant uuid, p_shift uuid)
returns setof uuid language sql stable as $$
  select s.id
  from public.shifts s
  where s.tenant_id = p_tenant
    and s.is_active
    and not s.is_full_day
    and exists (select 1 from public.shifts f where f.tenant_id = p_tenant and f.id = p_shift and f.is_full_day)
  union all
  select s.id
  from public.shifts s
  where s.tenant_id = p_tenant and s.id = p_shift and not s.is_full_day
$$;

create or replace function app.allocate_seats(p_membership uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.memberships;
begin
  select * into m from public.memberships where id = p_membership;
  if m.resource_id is null then
    return;
  end if;
  insert into public.seat_assignments (tenant_id, resource_id, shift_id, membership_id, kind, during)
  select m.tenant_id, m.resource_id, sid, m.id, 'member', daterange(m.start_date, m.expiry_date, '[]')
  from app.expand_shift_ids(m.tenant_id, m.shift_id) as sid;
end $$;

create or replace function app.memberships_guard() returns trigger
language plpgsql as $$
begin
  if new.tenant_id <> old.tenant_id
     or new.customer_id <> old.customer_id
     or new.member_code <> old.member_code then
    raise exception 'membership identity columns are immutable' using errcode = 'integrity_constraint_violation';
  end if;
  if (new.resource_id, new.shift_id) is distinct from (old.resource_id, old.shift_id)
     and coalesce(current_setting('app.allow_seat_change', true), '') <> 'on' then
    raise exception 'seat or shift change must go through reassign_seat' using errcode = 'integrity_constraint_violation';
  end if;
  return new;
end $$;

create trigger trg_memberships_guard before update on public.memberships
for each row execute function app.memberships_guard();

create or replace function app.memberships_sync_assignments() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.start_date, new.expiry_date) is distinct from (old.start_date, old.expiry_date) then
    update public.seat_assignments
    set during = daterange(new.start_date, new.expiry_date, '[]')
    where tenant_id = new.tenant_id and membership_id = new.id and released_at is null;
  end if;
  if (new.status in ('cancelled', 'rejected') and old.status not in ('cancelled', 'rejected'))
     or (new.deleted_at is not null and old.deleted_at is null) then
    update public.seat_assignments
    set released_at = now()
    where tenant_id = new.tenant_id and membership_id = new.id and released_at is null;
  end if;
  return new;
end $$;

create trigger trg_memberships_sync after update on public.memberships
for each row execute function app.memberships_sync_assignments();
